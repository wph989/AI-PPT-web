import { computed, onScopeDispose, ref, shallowReactive, shallowRef } from 'vue'
import type { TaskAction, Task, TaskCommand } from '@aippt/protocol/types'
import type { ConversationUpdate } from '../conversations/stream'
import { api, isAccessDenied, ApiError } from '../shared/api'
import { clientRuntime } from '../shared/runtime-protocol'
import { isConversationReply, isGenerationTask } from './agent-task-completion'
import { createConversationPolling } from './conversation-polling'
import { useConversationEvents } from './use-conversation-events'
import { isTaskFinished } from './task-state'
import type { AgentQuestion } from './decision-input'

interface Refresh {
  messages: boolean
  proposals: boolean
  workspace: boolean
}

interface Options {
  deckId: () => string | null | undefined
  chatId?: () => string | null | undefined
  openPresentation?: (deckId: string, taskId: string) => void
  stream: (update: ConversationUpdate) => boolean
  ownerId: () => string | undefined
  workspaceId: () => string | undefined
  hasGenerationLock: (taskId: string) => boolean
  refresh: (deckId: string, parts: Refresh) => Promise<boolean>
  error: (message: string) => void
  completed: (task: Task) => void
}

interface TrackedTask {
  snapshot?: Task
  synced?: Task
  accepted: boolean
  questionCursor?: string
  etag?: string
}

export interface FollowUp {
  taskId: string
  stage: 'replying' | 'checking' | 'ready'
}

/** 主任务负责问题与页面交接。独立回复按各自任务更新和停止，可以与生成并行。 */
export function useConversationTask(options: Options) {
  const tracked = shallowReactive(new Map<string, TrackedTask>())
  const offline = ref(!navigator.onLine)
  const unreadable = ref(new Set<string>())
  const controlling = ref(new Set<string>())
  const decisions = ref<AgentQuestion[]>([])
  const lastTask = shallowRef<Task | null>(null)
  const lastStoppedReply = shallowRef<Task | null>(null)
  const completedReplyId = ref('')
  // 终态快照先于消息列表到达。只有最终正文也读回后，才能放行下一问。
  const followUp = computed<FollowUp | undefined>(() => {
    if (offline.value || controlling.value.size || unreadable.value.size || decisions.value.length)
      return
    if (!tracked.size && completedReplyId.value)
      return { taskId: completedReplyId.value, stage: 'ready' }
    if (tracked.size !== 1) return
    const reply = tracked.values().next().value?.snapshot
    if (!reply || !isConversationReply(reply)) return
    if (reply.state === 'succeeded') return { taskId: reply.id, stage: 'checking' }
    if (
      reply.state === 'running' ||
      reply.state === 'queued' ||
      (reply.state === 'waiting' && reply.waitReason === 'external_reconciliation')
    )
      return { taskId: reply.id, stage: 'replying' }
    return undefined
  })
  const active = computed(() =>
    [...tracked.values()].flatMap(({ snapshot }) =>
      snapshot && !isTaskFinished(snapshot) ? [snapshot] : []
    )
  )
  const replies = computed(() =>
    active.value.filter((item) => item.progress.phase === 'conversation')
  )
  const task = computed(() => {
    const primary = active.value.filter((item) => item.progress.phase !== 'conversation')
    return primary.find(isGenerationTask) ?? primary.at(-1) ?? lastTask.value
  })
  const awaitingSnapshot = computed(() =>
    [...tracked.values()].some((item) => item.accepted && !item.snapshot)
  )
  const eligible = () =>
    !!(options.deckId() || options.chatId?.()) &&
    !!options.ownerId() &&
    !clientRuntime.state.blocked
  const events = useConversationEvents(
    (id) => !offline.value && eligible() && tracked.has(id),
    () => void polling.refresh(),
    options.stream,
    options.workspaceId
  )
  let epoch = 0
  const interrupted = computed(() => new Set([...unreadable.value, ...events.interrupted.value]))
  const polling = createConversationPolling({
    eligible: () => !offline.value && eligible() && tracked.size > 0,
    read: poll,
    nextDelay: () =>
      interrupted.value.size ||
      [...tracked.values()].some(({ snapshot, synced }) => !snapshot || snapshot !== synced)
        ? 1200
        : [...tracked.keys()].every(events.receiving)
          ? 5000
          : 1600,
  })

  function connectivity() {
    offline.value = !navigator.onLine
    if (offline.value) {
      // Chrome 离线后已打开的 SSE 可能继续存在。恢复时从原任务快照重新接手，不重复提交消息。
      polling.cancel()
      events.disconnect()
      for (const [id, item] of tracked) tracked.set(id, { ...item, synced: undefined })
    } else void polling.refresh()
  }
  window.addEventListener('offline', connectivity)
  window.addEventListener('online', connectivity)
  onScopeDispose(() => {
    reset()
    window.removeEventListener('offline', connectivity)
    window.removeEventListener('online', connectivity)
  })

  function accept(id: string) {
    // 普通追问可能仍由同一任务受理。以本次受理对象区分延迟到达的上一轮终态。
    tracked.set(id, { ...tracked.get(id), accepted: true })
    lastStoppedReply.value = null
    completedReplyId.value = ''
    void polling.refresh()
  }
  function discover(ids: string[]) {
    for (const id of ids) if (!tracked.has(id)) tracked.set(id, { accepted: false })
    void polling.refresh()
  }
  function reset() {
    epoch++
    polling.cancel()
    events.disconnect()
    tracked.clear()
    unreadable.value.clear()
    controlling.value.clear()
    lastTask.value = null
    lastStoppedReply.value = null
    completedReplyId.value = ''
    decisions.value = []
  }
  function context() {
    const cycle = epoch
    const deckId = options.deckId()
    const chatId = options.chatId?.()
    const ownerId = options.ownerId()
    const workspaceId = options.workspaceId()
    return {
      deckId,
      chatId,
      ownerId,
      workspaceId,
      valid: () =>
        cycle === epoch &&
        eligible() &&
        deckId === options.deckId() &&
        chatId === options.chatId?.() &&
        ownerId === options.ownerId() &&
        workspaceId === options.workspaceId(),
    }
  }
  function remove(id: string) {
    tracked.delete(id)
    unreadable.value.delete(id)
    events.disconnect(id)
    if (decisions.value[0]?.threadId === id) decisions.value = []
  }

  async function poll() {
    const { deckId, chatId, ownerId, workspaceId, valid } = context()
    const conversationId = deckId || chatId
    if (!conversationId) return
    const seen = await Promise.all(
      [...tracked].map(async ([id, previous]) => {
        try {
          const { data: current, etag } = await api.request<Task>(`/tasks/${id}`, {
            schema: 'Task',
            workspaceId,
          })
          if (!valid() || tracked.get(id) !== previous) return
          unreadable.value.delete(id)
          if (
            current.id !== id ||
            current.ownerId !== ownerId ||
            (!chatId && current.deckId !== deckId) ||
            current.capability !== 'agent.execute'
          ) {
            remove(id)
            return
          }
          if (chatId && current.deckId) {
            options.openPresentation?.(current.deckId, current.id)
            return
          }
          const item = { ...previous, snapshot: current, etag: etag ?? undefined }
          tracked.set(id, item)
          return { id, item, current }
        } catch (error) {
          if (!valid() || tracked.get(id) !== previous) return
          if (isAccessDenied(error)) {
            remove(id)
            if (previous.accepted || previous.snapshot) options.error(error.message)
          } else unreadable.value.add(id)
        }
      })
    )
    if (!valid() || offline.value) return
    // 保留连接给任务快照和发送请求。其余任务也会通过定时读取跟进。
    events.subscribe(active.value.map((item) => item.id).slice(0, 3))
    const main = task.value
    if (deckId && main && !isTaskFinished(main) && main.waitReason === 'user_decision') {
      const item = tracked.get(main.id)
      if (item && item.questionCursor !== main.eventCursor) {
        try {
          const { readQuestions } = await import('./agent-decision-run')
          if (!valid() || tracked.get(main.id) !== item) return
          const questions = await readQuestions(deckId, main.id, workspaceId)
          if (!valid()) return
          if (tracked.get(main.id) === item) {
            decisions.value = questions
            item.questionCursor = main.eventCursor
          }
        } catch (error) {
          if (valid() && isAccessDenied(error) && tracked.get(main.id) === item) {
            decisions.value = []
            options.error(error.message)
          }
        }
      }
    } else decisions.value = []

    if (!valid()) return
    const updates = seen.filter((entry) => entry && tracked.get(entry.id) === entry.item)
    const parts: Refresh = { messages: false, workspace: false, proposals: false }
    for (const entry of updates) {
      if (!entry) continue
      const { item, current } = entry
      const previous = item.synced
      const settled = isTaskFinished(current)
      const generating = isGenerationTask(current)
      // 用户确认时已进入生成阶段，服务端到首次生成工具调用才加锁。两者之间可能没有页面进度。
      if (generating && !settled && !options.hasGenerationLock(current.id)) parts.workspace = true
      if (!item.accepted && previous?.eventCursor === current.eventCursor && !settled) continue
      // 增量收信时无需为每段文字重读历史。结束、停流或新接手时用服务端记录对齐。
      const needsHistory =
        !previous || item.accepted || settled || !events.coversProgress(current.id)
      parts.messages ||= needsHistory
      // 受理时可能撤销旧提案。普通流式正文只读消息，涉及生成锁或正式写入时才读画布。
      parts.proposals ||= item.accepted || settled
      const wasGenerating = previous && isGenerationTask(previous)
      parts.workspace ||=
        (settled &&
          (generating ||
            wasGenerating ||
            (current.state === 'succeeded' && current.progress.phase !== 'conversation'))) ||
        (generating &&
          (!wasGenerating ||
            previous?.progress.pageProgress?.adoptedPages !==
              current.progress.pageProgress?.adoptedPages))
    }
    if (
      (parts.messages || parts.workspace || parts.proposals) &&
      !(await options.refresh(conversationId, parts))
    )
      return
    if (!valid()) return

    for (const entry of updates) {
      if (!entry || tracked.get(entry.id) !== entry.item) continue
      const { id, item, current } = entry
      if (!isTaskFinished(current)) {
        item.synced = current
        item.accepted = false
        continue
      }
      // 先核对最终正文；短暂断网时继续跟进终态，不丢掉最后一条消息。
      remove(id)
      if (current.progress.phase !== 'conversation') lastTask.value = current
      else if (current.state === 'cancelled') lastStoppedReply.value = current
      if (current.state === 'succeeded' && isConversationReply(current)) completedReplyId.value = id
      if (current.error) options.error(current.error.message)
      options.completed(current)
    }
  }

  async function control(action: TaskAction, id = task.value?.id) {
    if (!id || offline.value || controlling.value.has(id)) return
    const original = tracked.get(id)
    const current = original?.snapshot
    if (!original || !current?.allowedActions.includes(action)) return
    const { workspaceId, valid } = context()
    controlling.value.add(id)
    const commandId = crypto.randomUUID()
    const send = (etag: string | undefined) =>
      api.request<TaskCommand>(`/tasks/${id}/controls`, {
        method: 'POST',
        schema: 'TaskCommand',
        etag,
        workspaceId,
        idempotencyKey: commandId,
        body: { commandId, action },
      })
    try {
      let receipt: TaskCommand
      try {
        receipt = (await send(original.etag ?? `"${current.revision}"`)).data
      } catch (error) {
        if (!valid() || !(error instanceof ApiError) || error.status !== 412) throw error
        // 流式快照期间允许执行推进。只用最新版本重试一次同一任务、同一命令。
        const fresh = await api.request<Task>(`/tasks/${id}`, { schema: 'Task', workspaceId })
        if (!valid() || !fresh.data.allowedActions.includes(action)) return
        receipt = (await send(fresh.etag ?? `"${fresh.data.revision}"`)).data
      }
      const item = tracked.get(id)
      const snapshot = item?.snapshot
      if (valid() && item && snapshot && snapshot.revision < receipt.taskRevision) {
        tracked.set(id, {
          ...item,
          snapshot: {
            ...snapshot,
            state: receipt.taskState,
            revision: receipt.taskRevision,
            allowedActions: action === 'pause' ? ['cancel'] : [],
          },
          etag: undefined,
        })
      }
    } catch (error) {
      if (valid() && error instanceof Error) options.error(error.message)
    } finally {
      if (valid()) {
        controlling.value.delete(id)
        void polling.refresh()
      }
    }
  }

  return {
    task,
    decisions,
    replies,
    awaitingSnapshot,
    interrupted,
    offline,
    lastStoppedReply,
    followUp,
    controlling,
    accept,
    discover,
    reset,
    control,
  }
}
