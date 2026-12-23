import { ref, shallowRef } from 'vue'
import type { TaskAction, Task, TaskCommand } from '@aippt/protocol/types'
import { api, isAccessDenied } from '../shared/api'
import { createConversationPolling } from './conversation-polling'
import { useConversationEvents } from './use-conversation-events'
import { isTaskFinished } from './task-state'
import type { AgentQuestion } from './agent-decision-run'

interface Options {
  deckId: () => string | null | undefined
  workspaceId: () => string | undefined
  refresh: (deckId: string) => Promise<boolean>
  error: (message: string) => void
  completed: (task: Task) => void
}

/** 生成任务只绑定一次页面交接，短对话独立跟进，任何回复结束都不会替换生成任务。 */
export function useConversationTask(options: Options) {
  const task = shallowRef<Task | null>(null)
  const decisions = ref<AgentQuestion[]>([])
  const replies = ref(new Set<string>())
  const controlling = ref(false)
  const queued = new Set<string>()
  const cursors = new Map<string, string>()
  const active = () => !!task.value && !isTaskFinished(task.value)
  const events = useConversationEvents(
    () => task.value?.id ?? null,
    () => !!options.deckId() && active(),
    () => void polling.refresh()
  )
  let epoch = 0
  const polling = createConversationPolling({
    eligible: () => !!options.deckId() && !!(queued.size || replies.value.size || active()),
    read: poll,
    nextDelay: () => (events.interrupted.value || replies.value.size || queued.size ? 1200 : 3000),
  })

  function accept(id: string) {
    queued.add(id)
    cursors.delete(id)
    void polling.refresh()
  }
  function reset() {
    epoch++
    polling.cancel()
    events.disconnect()
    queued.clear()
    cursors.clear()
    replies.value.clear()
    task.value = null
    decisions.value = []
    controlling.value = false
  }
  async function poll() {
    const deckId = options.deckId()
    if (!deckId) return
    const cycle = epoch
    const workspaceId = options.workspaceId()
    const valid = () =>
      cycle === epoch && deckId === options.deckId() && workspaceId === options.workspaceId()
    const ids = new Set([...queued, ...replies.value])
    if (task.value && active()) ids.add(task.value.id)
    let changed = false
    let finished: Task | undefined
    const seen: Task[] = []
    try {
      for (const id of ids) {
        let current: Task
        try {
          current = (await api.request<Task>(`/tasks/${id}`, { schema: 'Task', workspaceId })).data
        } catch (error) {
          if (!valid()) return
          if (!isAccessDenied(error)) continue
          queued.delete(id)
          replies.value.delete(id)
          if (task.value?.id === id) {
            task.value = null
            decisions.value = []
            events.disconnect()
          }
          options.error(error.message)
          continue
        }
        if (!valid()) return
        if (current.capability !== 'agent.execute' || current.deckId !== deckId) {
          queued.delete(id)
          continue
        }
        const settled = isTaskFinished(current)
        if (cursors.get(id) !== current.eventCursor || settled) changed = true
        if (current.progress.phase === 'conversation') {
          if (!settled) replies.value.add(id)
        } else {
          if (current.waitReason === 'user_decision' && !settled) {
            if (cursors.get(id) !== current.eventCursor || decisions.value[0]?.threadId !== id) {
              const { readQuestions } = await import('./agent-decision-run')
              if (!valid()) return
              const questions = await readQuestions(deckId, id, workspaceId)
              if (!valid()) return
              decisions.value = questions
            }
          } else decisions.value = []
          if (settled) {
            events.disconnect()
            finished = current
          } else {
            task.value = current
            events.connect(current.id)
          }
        }
        seen.push(current)
      }
      if (changed && valid() && !(await options.refresh(deckId))) return
      if (!valid()) return
      // 先核对最后一轮正文和消息，再释放轮询，短暂断网不能丢掉最后一条回复。
      for (const current of seen) {
        queued.delete(current.id)
        if (isTaskFinished(current)) {
          replies.value.delete(current.id)
          cursors.delete(current.id)
          if (current.error) options.error(current.error.message)
        } else cursors.set(current.id, current.eventCursor)
      }
      if (finished && (!task.value || task.value.id === finished.id || !active())) {
        task.value = finished
        options.completed(finished)
      }
    } catch (error) {
      if (valid() && error instanceof Error) options.error(error.message)
    }
  }
  async function control(action: TaskAction) {
    const current = task.value
    if (!current?.allowedActions.includes(action) || controlling.value) return
    const cycle = epoch
    const workspaceId = options.workspaceId()
    controlling.value = true
    try {
      const fresh = await api.request<Task>(`/tasks/${current.id}`, { schema: 'Task', workspaceId })
      if (cycle !== epoch || !fresh.data.allowedActions.includes(action)) return
      const commandId = crypto.randomUUID()
      await api.request<TaskCommand>(`/tasks/${current.id}/controls`, {
        method: 'POST',
        schema: 'TaskCommand',
        etag: fresh.etag ?? undefined,
        workspaceId,
        idempotencyKey: commandId,
        body: { commandId, action },
      })
    } catch (error) {
      if (cycle === epoch && error instanceof Error) options.error(error.message)
    } finally {
      if (cycle === epoch) {
        controlling.value = false
        void polling.refresh()
      }
    }
  }
  return { task, decisions, replies, controlling, accept, reset, control }
}
