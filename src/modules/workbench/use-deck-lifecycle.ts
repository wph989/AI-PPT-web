import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Accepted, Deck, DeckVersion, Task, TrashDeck } from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'
import { api } from '../shared/api'
import { useBackgroundPolling } from '../shared/background-polling'
import { useAppendList } from '../shared/cursor-list'
import { readDeckVersions } from '../shared/deck-versions'
import { useSession } from '../identity/session'
import { canDiscardRequest, readOwnedDeck, useStoredRequest } from './deck-command'
import {
  canRunLifecycle,
  lifecycleBodySchemas,
  lifecyclePaths,
  type LifecycleAction,
} from './deck-lifecycle'
import {
  readLifecycleRequest,
  removeLifecycleRequest,
  saveLifecycleRequest,
  type LifecycleRequest,
} from './deck-lifecycle-recovery'

interface LifecycleEvents {
  /** 结果已确定：把说明交给文稿库。 */
  changed(notice: string): void
  close(): void
}

/** 后台任务尚未结束时的进度说明。 */
const taskProgress: Partial<Record<Task['state'], string>> = {
  queued: '请求已受理，等待后台处理。',
  running: '后台正在处理。',
  waiting: '正在等待旧任务安全终结。',
  paused: '任务已暂停，可在任务中心继续。',
  pausing: '任务正在暂停。',
  cancelling: '任务正在取消。',
}
/** 后台任务成功后的说明；回收要先核对文稿当前状态，不在此列。 */
const taskDone: Partial<Record<LifecycleAction, string>> = {
  copy: '副本已创建，可在文稿列表中打开。',
  version: '历史已恢复为新版本，恢复前内容已保留。',
  purge: '文稿已永久删除。',
}
const failedStates: Task['state'][] = ['failed', 'cancelled', 'skipped']
const followInterval = 2000

/**
 * 文稿生命周期操作（复制、回收、恢复、历史恢复、永久删除）的一次执行：
 * 读当前修订 → 原请求落盘 → 发送 → 结果未知时按原请求核对 → 已受理的跟进后台任务直到结束。
 */
export function useDeckLifecycle(
  props: Readonly<{ deck: Deck; action: LifecycleAction }>,
  on: LifecycleEvents
) {
  const session = useSession(),
    ownerId = session.me!.user.id
  const permitted = computed(() => canRunLifecycle(session.me, ownerId, props.deck, props.action))
  /** 打开期间账号或权限变过：本窗口不再可用。重新打开时才从本地记录找回原请求，避免换新身份重复执行。 */
  const revoked = ref(false)
  const allowed = computed(() => permitted.value && !revoked.value)
  const canRestoreVersion = computed(() => {
    const actions = session.me?.personalActions ?? []
    return (
      actions.includes('deck.edit') &&
      actions.includes('deck.save') &&
      actions.includes('task.read')
    )
  })
  const current = ref<Deck | null>(null),
    confirmTitle = ref(''),
    title = ref(`${props.deck.title} 副本`),
    policy = ref<TrashDeck['runningTaskPolicy']>('reject_if_running'),
    selectedVersion = ref(''),
    confirmRestore = ref(false)
  const busy = ref(false),
    error = ref(''),
    taskMessage = ref(''),
    followFailed = ref(false)
  let active = true
  const eligible = () => active && allowed.value
  const stored = useStoredRequest<LifecycleRequest>({
    read: () => readLifecycleRequest(ownerId, props.deck.id, props.action),
    save: saveLifecycleRequest,
    remove: () => removeLifecycleRequest(ownerId, props.deck.id, props.action),
  })
  const { pending, unreadable } = stored

  const versions = useAppendList<DeckVersion>({
    canRead: eligible,
    read: (cursor) => readDeckVersions(props.deck.id, cursor),
    key: (version) => version.id,
    failureText: '历史版本读取失败。',
  })
  const selected = computed(() =>
    versions.items.value.find((version) => version.id === selectedVersion.value)
  )

  watch(permitted, (value) => {
    if (value) return
    revoked.value = true
    current.value = null
    versions.clear()
    // 只清内存，本地记录保留：重新打开后仍按原请求核对。
    pending.value = null
    error.value = '当前账号或权限已变化，请关闭后重新打开。'
  })

  /** 确认按钮可用的条件；提交时按同一条件再把一次关。 */
  const ready = computed(() => {
    const deck = current.value
    if (!deck || !allowed.value || unreadable.value) return false
    if (props.action === 'copy') return !!deck.currentVersionId
    if (props.action === 'purge') return confirmTitle.value === deck.title
    if (props.action === 'version')
      return canRestoreVersion.value && !!selectedVersion.value && confirmRestore.value
    return true
  })

  function complete(notice: string) {
    if (!eligible()) return
    stored.discard()
    on.changed(notice)
    on.close()
  }
  async function readCurrent() {
    const data = await readOwnedDeck(props.deck.id, ownerId)
    if (eligible()) current.value = data
    return data
  }
  async function reload() {
    if (busy.value || !eligible()) return
    busy.value = true
    error.value = ''
    try {
      await readCurrent()
    } catch (failure) {
      if (eligible()) error.value = failure instanceof Error ? failure.message : '文稿读取失败。'
    } finally {
      if (active) busy.value = false
    }
  }

  /** 读取受理任务的状态；不是这次请求的任务时不采用。读取期间权限已变化则返回null。 */
  async function readTask(receipt: Accepted) {
    const { data } = await api.request<Task>(`/tasks/${receipt.taskId}`, { schema: 'Task' })
    if (!eligible()) return null
    if (
      data.id !== receipt.taskId ||
      data.ownerId !== ownerId ||
      data.capability !== `deck.${props.action === 'version' ? 'restore_version' : props.action}` ||
      data.deckId !== (props.action === 'copy' ? props.deck.id : null)
    )
      throw new Error('任务身份与当前文稿请求不一致。')
    return data
  }
  const finished = (task: Task) => task.state === 'succeeded' || failedStates.includes(task.state)
  /** 按任务状态收尾：成功则交付结果，明确失败则解除原请求，其余只更新进度说明。 */
  async function applyTask(task: Task) {
    if (task.state === 'succeeded') {
      if (props.action !== 'trash') {
        complete(taskDone[props.action] ?? '文稿已移入回收站。')
        return
      }
      // 成功任务证明原回收已完成；另一窗口随后恢复时，旧回执不能冒充当前状态。
      const latest = await readCurrent()
      complete(
        latest.status === 'trashed'
          ? '文稿已移入回收站。'
          : latest.status === 'needs_attention'
            ? '原回收任务已完成；文稿当前正在回收或恢复，请刷新列表核对。'
            : '原回收任务已完成；文稿随后已恢复。'
      )
    } else if (failedStates.includes(task.state)) {
      // 仅明确终态才解除本地原请求；重新尝试由用户重新确认，不能把读取失败当未受理。
      stored.discard()
      taskMessage.value = ''
      error.value =
        task.state === 'cancelled'
          ? '处理已取消，请核对文稿后重新操作。'
          : '处理未完成，请核对文稿和任务错误后重试。'
      await readCurrent()
    } else taskMessage.value = taskProgress[task.state] ?? '请求已受理，请核对任务状态。'
  }
  async function inspectTask(receipt: Accepted) {
    const task = await readTask(receipt)
    if (task) await applyTask(task)
  }

  /** 发送落盘的原请求；replayed 表示这是对未确认结果的核对。 */
  async function send(replayed: boolean) {
    const request = pending.value
    if (!request || !eligible()) return
    if (props.action === 'version' && !canRestoreVersion.value) return
    // 重放、恢复已确认或已拿到受理回执，都说明原请求可能执行过：此后的失败不能丢弃它。
    let mayHaveRun = replayed
    try {
      const { data } = await api.request<Deck | Accepted>(
        `/decks/${props.deck.id}${lifecyclePaths[props.action]}`,
        {
          method: props.action === 'purge' ? 'DELETE' : 'POST',
          schema: props.action === 'restore' ? 'Deck' : 'Accepted',
          body: request.body,
          ...(props.action !== 'purge' ? { idempotencyKey: request.key } : {}),
          ...(props.action !== 'copy' ? { etag: request.etag } : {}),
        }
      )
      if (!eligible()) return
      if (props.action === 'restore') {
        const restored = data as Deck
        if (
          restored.id !== props.deck.id ||
          restored.ownerId !== ownerId ||
          restored.status === 'trashed'
        )
          throw new Error('恢复响应与原请求不一致。')
        // 后续读取失败不改变已成功的原恢复事实，保留原身份继续核对。
        mayHaveRun = true
        const latest = await readCurrent()
        complete(
          latest.status === 'trashed'
            ? '原恢复请求已完成；文稿随后已重新移入回收站。'
            : latest.status === 'needs_attention'
              ? '原恢复请求已完成；文稿当前正在回收或恢复，请刷新列表核对。'
              : latest.revision !== restored.revision
                ? '原恢复请求已完成；文稿随后已更新，当前状态以列表为准。'
                : '文稿已恢复，旧任务保持终结。'
        )
        return
      }
      const receipt = data as Accepted
      if (
        !receipt.resourceId ||
        (['trash', 'version', 'purge'].includes(props.action) &&
          receipt.resourceId !== props.deck.id)
      )
        throw new Error('受理回执与文稿不一致。')
      mayHaveRun = true
      stored.update({ ...request, accepted: receipt })
      await inspectTask(receipt)
    } catch (failure) {
      if (!eligible()) return
      // 超时和限流不能证明原命令未执行，保留原身份供刷新后核对，避免重复副本或回收。
      if (canDiscardRequest(failure, mayHaveRun)) {
        stored.discard()
        if (props.action === 'version') confirmRestore.value = false
        await readCurrent().catch(() => {
          current.value = null
        })
      }
      error.value = failure instanceof Error ? failure.message : '请求结果未确认。'
    }
  }
  async function reconcile() {
    if (busy.value || !eligible() || !pending.value || unreadable.value) return
    busy.value = true
    error.value = ''
    followFailed.value = false
    try {
      if (pending.value.accepted) await inspectTask(pending.value.accepted)
      else await send(true)
    } catch (failure) {
      if (eligible())
        error.value = failure instanceof Error ? failure.message : '核对失败，请重试。'
    } finally {
      if (active) busy.value = false
    }
  }
  async function submit() {
    const deck = current.value
    if (busy.value || pending.value || !deck || !ready.value || !eligible()) return
    const body: LifecycleRequest['body'] =
      props.action === 'purge'
        ? { confirmTitle: confirmTitle.value }
        : props.action === 'copy'
          ? { title: title.value.trim(), sourceVersionId: deck.currentVersionId! }
          : props.action === 'version'
            ? { sourceVersionId: selectedVersion.value, saveCurrentFirst: true }
            : props.action === 'trash'
              ? { runningTaskPolicy: policy.value }
              : {}
    if (
      publicValidator.check(lifecycleBodySchemas[props.action], body).length ||
      (props.action === 'copy' && !title.value.trim())
    ) {
      error.value = '请填写有效的文稿名称和保存版本。'
      return
    }
    // 发包前持久化原键、正文与修订；刷新后的核对不能换新身份造成重复复制或回收。
    if (
      !stored.begin({
        ownerId,
        deckId: props.deck.id,
        action: props.action,
        key: crypto.randomUUID(),
        etag: `"${deck.revision}"`,
        body,
        ...(props.action === 'purge' ? { deckSnapshot: deck } : {}),
      })
    ) {
      error.value = '无法保存原请求，请检查浏览器存储后重试。'
      return
    }
    busy.value = true
    error.value = ''
    followFailed.value = false
    try {
      await send(false)
    } finally {
      if (active) busy.value = false
    }
  }

  /** 已受理的请求由后台任务完成：窗口开着时自动跟进；读取失败后停下，等用户手动核对。 */
  const following = computed(
    () => allowed.value && !!pending.value?.accepted && !followFailed.value
  )
  /** 自动跟进一次。读取任务状态不占用窗口；任务已结束、需要收尾时才按处理中对待。 */
  async function follow() {
    const receipt = pending.value?.accepted
    if (!receipt || busy.value || !eligible()) return
    try {
      const task = await readTask(receipt)
      // 读取期间用户已手动核对或原请求已解除：这次结果作废。
      if (!task || busy.value || pending.value?.accepted !== receipt) return
      error.value = ''
      const closing = finished(task)
      if (closing) busy.value = true
      try {
        await applyTask(task)
      } finally {
        if (closing && active) busy.value = false
      }
    } catch (failure) {
      if (!eligible()) return
      // 读不到进度不等于任务失败：停下自动跟进并保留原请求，由用户决定何时再核对。
      followFailed.value = true
      error.value = failure instanceof Error ? failure.message : '核对失败，请重试。'
    }
  }
  const polling = useBackgroundPolling({
    nextDelay: () => (active && following.value && !busy.value ? followInterval : null),
    read: follow,
  })
  watch([following, busy], () => polling.schedule())
  /** 原请求待核对时的说明。 */
  const pendingNotice = computed(() => {
    if (!pending.value?.accepted) return '请求结果尚未确认。核对时将复用原请求，不重复执行。'
    if (!following.value) return taskMessage.value || '请求已受理，处理结果尚未确认。'
    return taskMessage.value
      ? `${taskMessage.value}进度会自动更新。`
      : '请求已受理，正在读取处理进度…'
  })

  // 本地记录同步可读：首帧就按“待核对”或“可提交”呈现。
  const restored = stored.restore()
  if (unreadable.value) error.value = '无法读取原请求，请先核对文稿列表和任务记录。'
  else if (restored) {
    const { body } = restored
    if ('confirmTitle' in body) confirmTitle.value = body.confirmTitle
    if ('sourceVersionId' in body) selectedVersion.value = body.sourceVersionId
    if ('title' in body && body.title) title.value = body.title
    if ('runningTaskPolicy' in body) policy.value = body.runningTaskPolicy
  }
  onMounted(() => {
    if (unreadable.value || !eligible()) return
    if (props.action === 'version') void versions.reload()
    if (!pending.value) void reload()
    else if (pending.value.accepted) polling.resume()
  })
  onBeforeUnmount(() => {
    active = false
  })
  return {
    allowed,
    canRestoreVersion,
    current,
    confirmTitle,
    title,
    policy,
    selectedVersion,
    confirmRestore,
    selected,
    busy,
    error,
    pending,
    pendingNotice,
    unreadable,
    ready,
    versions: versions.items,
    versionsBusy: versions.busy,
    versionsError: versions.error,
    versionsCursor: versions.nextCursor,
    reloadVersions: versions.reload,
    moreVersions: versions.more,
    reload,
    reconcile,
    submit,
  }
}
