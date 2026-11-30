import { computed, onBeforeUnmount, ref } from 'vue'
import type { CreateDeck, Deck, DeckCreated } from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'
import { api } from '../shared/api'
import { useSession } from '../identity/session'
import { canDiscardRequest, useStoredRequest } from './deck-command'
import {
  clearDeckCreateRecovery,
  readDeckCreateRequest,
  saveDeckCreateRequest,
  type DeckCreateRequest,
} from './deck-create-recovery'

/**
 * 新建个人文稿：创建身份先落盘再发送；结果未知时只按原键和原正文核对，不会再建一份。
 * created 在服务器确认创建后调用一次。
 */
export function useDeckCreate(
  props: Readonly<{ templateVersionId?: string; templateWorkspaceId?: string }>,
  created: (deck: Deck) => void
) {
  const session = useSession(),
    ownerId = session.me!.user.id
  const canCreate = computed(
    () => session.me?.user.id === ownerId && session.me.personalActions.includes('deck.create')
  )
  const title = ref(''),
    busy = ref(false),
    error = ref('')
  const stored = useStoredRequest<DeckCreateRequest>({
    read: () => readDeckCreateRequest(ownerId),
    save: saveDeckCreateRequest,
    remove: () => clearDeckCreateRecovery(ownerId),
  })
  const { pending, unreadable } = stored
  // 有未决请求时只展示和核对原模板；另选版本不能悄悄替换已发送的正文。
  const selectedTemplate = computed(() =>
    pending.value ? pending.value.body.templateVersionId : props.templateVersionId
  )
  let active = true
  const eligible = () => active && canCreate.value

  const restored = stored.restore()
  if (restored) title.value = restored.body.title
  else if (unreadable.value)
    error.value = '无法读取上次创建请求，请先在文稿列表核对结果并检查浏览器存储。'

  /** 发送落盘的原请求；replayed 表示这是对未确认结果的核对。 */
  async function send(replayed: boolean) {
    const request = pending.value
    if (busy.value || !request || unreadable.value || !eligible()) return
    busy.value = true
    error.value = ''
    try {
      const { data } = await api.request<DeckCreated>('/decks', {
        method: 'POST',
        schema: 'DeckCreated',
        body: request.body,
        idempotencyKey: request.key,
        workspaceId: request.workspaceId,
      })
      if (!eligible()) return
      if (
        data.deck.ownerId !== ownerId ||
        data.deck.workspaceId !== null ||
        data.deck.templateVersionId !== (request.body.templateVersionId ?? null) ||
        data.initializationTaskId !== null
      )
        throw new Error('返回文稿与当前账号不一致，请核对原请求。')
      stored.discard()
      created(data.deck)
    } catch (failure) {
      if (!active || session.me?.user.id !== ownerId) return
      if (canDiscardRequest(failure, replayed)) stored.discard()
      error.value = failure instanceof Error ? failure.message : '创建失败，请重试。'
    } finally {
      if (active) busy.value = false
    }
  }
  async function create() {
    if (busy.value || pending.value || unreadable.value || !eligible()) return
    const name = title.value.trim()
    const body: CreateDeck = props.templateVersionId
      ? { title: name, origin: 'template', templateVersionId: props.templateVersionId }
      : { title: name, origin: 'blank' }
    if (publicValidator.check('CreateDeck', body).length) {
      error.value = '请输入有效的文稿名称（最多160字）。'
      return
    }
    // 团队只限定模板资源授权；创建出的文稿仍属于个人。未知结果恢复必须保留原范围头。
    const request: DeckCreateRequest = {
      ownerId,
      key: crypto.randomUUID(),
      body,
      workspaceId: props.templateVersionId ? props.templateWorkspaceId : undefined,
    }
    // 请求发出前保存身份，刷新或切换页面后的核对必须复用原键和正文。
    if (!stored.begin(request)) {
      error.value = '无法保存创建请求，请检查浏览器存储后重试。'
      return
    }
    await send(false)
  }
  onBeforeUnmount(() => {
    active = false
  })
  return {
    canCreate,
    title,
    busy,
    error,
    pending,
    unreadable,
    selectedTemplate,
    create,
    reconcile: () => send(true),
  }
}
