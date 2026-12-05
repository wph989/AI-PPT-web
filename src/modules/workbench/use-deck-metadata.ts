import { translate } from './messages'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Deck, DeckPatch } from '@aippt/protocol/types'
import { api, ApiError, isOutcomeUnknown } from '../shared/api'
import { useSession } from '../identity/session'
import { readOwnedDeck } from './deck-command'

export type MetadataAction = 'rename' | 'favorite' | 'archive'
interface MetadataEvents {
  /** 结果已确定：把最新文稿和说明交给文稿库。 */
  changed(deck: Deck, notice: string): void
  /** 本次操作结束，释放文稿库对这份文稿的占用；只调用一次。 */
  close(): void
  /** 改名时已读到当前名称，可以开始输入。 */
  nameReady(): void
}

/**
 * 文稿改名、收藏与归档：先读当前修订，再带修订号保存。
 * PATCH 没有幂等回执，冲突或结果未知时只重新读取并让用户核对，绝不自动带新修订号重写。
 */
export function useDeckMetadata(
  props: Readonly<{ deck: Deck; action: MetadataAction }>,
  on: MetadataEvents
) {
  const session = useSession(),
    ownerId = session.me!.user.id
  const canManage = computed(
    () =>
      session.me?.user.id === ownerId &&
      props.deck.ownerId === ownerId &&
      session.me.personalActions.includes('deck.manage') &&
      session.me.personalActions.includes('deck.read')
  )
  const label = computed(() =>
    props.action === 'rename'
      ? translate('decks.rename')
      : props.action === 'favorite'
        ? props.deck.favorite
          ? translate('decks.unfavorite')
          : translate('decks.favorite')
        : props.deck.status === 'archived'
          ? translate('decks.unarchive')
          : translate('decks.archive')
  )
  const current = ref<Deck | null>(null),
    title = ref(props.deck.title),
    busy = ref(false),
    error = ref(''),
    /** 当前状态尚未读取或写入结果未确认：只能先核对，不能保存。 */
    unknown = ref(false),
    /** 重新读取后与要保存的状态不同，需要用户看过当前状态再确认。 */
    review = ref(false),
    /** 窗口是否显示。收藏与归档直接保存，读取失败、冲突或结果未知时才显示。 */
    shown = ref(false)
  let active = true,
    intent: DeckPatch | null = null
  const eligible = () => active && canManage.value
  function close() {
    if (busy.value || !active) return
    active = false
    shown.value = false
    on.close()
  }
  function finishRequest() {
    if (!active) return
    busy.value = false
    // 请求结束后释放失效操作；不能把没有可用关闭入口的隐藏组件留在父级菜单锁中。
    if (!canManage.value) close()
  }
  watch(canManage, (allowed) => {
    // 在途请求先完成原收尾；空闲或错误窗口失去权限后立即退出。
    if (!allowed && !busy.value) close()
  })
  function matches(data: Deck, patch: DeckPatch) {
    return (
      (patch.title === undefined || data.title === patch.title) &&
      (patch.favorite === undefined || data.favorite === patch.favorite) &&
      (patch.archived === undefined || (data.status === 'archived') === patch.archived)
    )
  }
  function completed(data: Deck, notice: string) {
    if (!eligible()) return
    on.changed(data, notice)
    busy.value = false
    close()
  }
  async function reconcile() {
    if (busy.value || !eligible()) return
    busy.value = true
    error.value = ''
    try {
      const data = await readOwnedDeck(props.deck.id, ownerId)
      if (!eligible()) return
      current.value = data
      if (intent && matches(data, intent)) {
        // GET只能证明当前目标状态，不能声称已经找回原PATCH的执行回执。
        completed(data, translate('decks.stateVerified'))
        return
      }
      unknown.value = false
      review.value = !!intent
    } catch (failure) {
      if (active)
        error.value = failure instanceof Error ? failure.message : translate('decks.reloadFailed')
    } finally {
      finishRequest()
    }
  }
  async function save() {
    if (busy.value || unknown.value || !current.value || !eligible()) return
    const patch: DeckPatch =
      props.action === 'rename'
        ? { title: title.value.trim() }
        : props.action === 'favorite'
          ? { favorite: !props.deck.favorite }
          : { archived: props.deck.status !== 'archived' }
    intent = patch
    if (patch.title !== undefined && !patch.title) {
      error.value = translate('decks.nameRequired')
      return
    }
    busy.value = true
    error.value = ''
    try {
      const { data } = await api.request<Deck>(`/decks/${props.deck.id}`, {
        method: 'PATCH',
        schema: 'Deck',
        body: patch,
        etag: `"${current.value.revision}"`,
      })
      if (data.id !== props.deck.id || data.ownerId !== ownerId || !matches(data, patch))
        throw new Error(translate('decks.saveMismatch'))
      completed(data, translate('decks.actionDone', { action: label.value }))
    } catch (failure) {
      if (!eligible()) return
      // 412与409说明另一处已改过这份文稿：同样先读当前状态，由用户确认后再保存。
      unknown.value =
        isOutcomeUnknown(failure) ||
        (failure instanceof ApiError && [409, 412].includes(failure.status))
      error.value = failure instanceof Error ? failure.message : translate('decks.saveUnknown')
    } finally {
      finishRequest()
    }
  }
  onMounted(async () => {
    await nextTick()
    if (!active) return
    if (!canManage.value) {
      close()
      return
    }
    if (props.action === 'rename') shown.value = true
    unknown.value = true
    await reconcile()
    if (current.value) title.value = current.value.title
    if (props.action === 'rename') {
      if (current.value && eligible()) on.nameReady()
      return
    }
    // 收藏与归档可逆，直接保存；只有读取失败、冲突或未知结果才需要用户核对。
    await save()
    if (eligible() && error.value) shown.value = true
  })
  onBeforeUnmount(() => {
    active = false
  })
  return {
    canManage,
    label,
    current,
    title,
    busy,
    error,
    unknown,
    review,
    shown,
    close,
    reconcile,
    save,
  }
}
