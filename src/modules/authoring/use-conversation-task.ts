import { translate } from './messages'
import { ref, type Ref } from 'vue'
import type { AgentMissingDecision, AgentPlanSummary, Task } from '@aippt/protocol/types'
import { api, ApiError, isAccessDenied } from '../shared/api'
import { createScopedReader } from '../shared/resource-scope'
import { createConversationPolling } from './conversation-polling'
import { isTaskFinished } from './task-state'
import { useConversationEvents } from './use-conversation-events'

interface ConversationTaskOptions {
  deckId: string
  /** 工作区处于激活状态；被缓存停用或卸载后不再读取。 */
  active(): boolean
  canRead(): boolean
  canReadTasks(): boolean
  /** 工作区读取的代次；失效后迟到的任务快照不再写回。 */
  generation(): number
  /** 最近一次完整读完正文、消息和提案的时间。 */
  completedAt(): number
  refreshQuietly(): Promise<void>
  readFailure(value: unknown): void
  notice: Ref<string>
  /** 任务绑定随会话恢复记录一起保存。 */
  persist(): void
}

/**
 * 创作任务的跟进：定时核对与事件流共用一次快照读取，并带出计划里等待用户回答的问题。
 * 任务进度驱动后续的正文、消息和提案读取以及页面转换写入，标签页隐藏时也不能停表。
 */
export function useConversationTask(options: ConversationTaskOptions) {
  const { deckId, active, canRead } = options
  const acceptedTaskId = ref<string | null>(null)
  // undefined表示旧会话或其他标签页发现的任务尚未核对范围；null才表示已确认的个人范围。
  const taskWorkspaceId = ref<string | null | undefined>(undefined)
  const task = ref<Task | null>(null),
    decisions = ref<AgentMissingDecision[]>([]),
    decisionError = ref('')
  // 已连同计划、消息、提案和正文核对过的任务快照；下一轮快照相同时只更新任务本身。
  let syncedTask = ''
  // 新消息受理后推进：此前发出的任务读取带回的是上一轮的进度和待确认问题，不能再写回。
  let taskRound = 0
  const polling = createConversationPolling({
    eligible: () => active() && !!acceptedTaskId.value && options.canReadTasks(),
    read: readTaskSnapshot,
    nextDelay: () =>
      task.value && isTaskFinished(task.value) ? null : streamInterrupted.value ? 1500 : 5000,
  })
  const poll = polling.refresh
  const {
    interrupted: streamInterrupted,
    connect: watchTask,
    disconnect: closeTaskStream,
  } = useConversationEvents(
    () => acceptedTaskId.value,
    () => active() && canRead(),
    () => void poll()
  )

  /** 解除任务绑定，保留原消息身份与草稿。 */
  function release() {
    acceptedTaskId.value = null
    taskWorkspaceId.value = undefined
    task.value = null
    syncedTask = ''
    decisions.value = []
    decisionError.value = ''
    closeTaskStream()
    options.persist()
  }
  async function readTaskSnapshot() {
    const current = options.generation(),
      round = taskRound,
      id = acceptedTaskId.value
    if (!id) return
    const stale = () =>
      !active() ||
      current !== options.generation() ||
      round !== taskRound ||
      acceptedTaskId.value !== id
    try {
      let result: Task
      try {
        result = (await api.request<Task>(`/tasks/${id}`, { schema: 'Task' })).data
      } catch (value) {
        if (stale() || !(value instanceof ApiError && [403, 404].includes(value.status)))
          throw value
        // 任务读不到时只解除绑定并核对文稿本身：继续占着绑定会让输入区一直不可用，也不该因此清空对话。
        release()
        options.notice.value = translate('创作任务已无法读取，进度不再更新；可以直接发送新的要求。')
        await options.refreshQuietly()
        return
      }
      if (stale()) return
      if (result.capability !== 'agent.execute' || result.deckId !== deckId) {
        // 本地绑定必须与当前文稿和任务能力一致；解除错误绑定时保留原消息身份与草稿。
        release()
        await options.refreshQuietly()
        return
      }
      const signature = JSON.stringify(result),
        changed = signature !== syncedTask
      // 快照没变时保留原对象，进度区和页面草稿面板不必跟着每一轮核对重算。
      if (changed || !task.value) task.value = result
      if (isTaskFinished(result)) closeTaskStream()
      else watchTask(id)
      // 任务没有新进展时不重读计划、正文、消息和提案；隔一段时间仍核对一次，覆盖其他窗口的修改。
      if (!changed && Date.now() - options.completedAt() < 30_000) return
      if (changed) {
        syncedTask = signature
        if (
          (!isTaskFinished(result) || taskWorkspaceId.value === undefined) &&
          result.capability === 'agent.execute' &&
          result.planVersion !== null
        ) {
          try {
            const path = `/decks/${deckId}/plans/${result.planVersion}`
            const planResult =
              taskWorkspaceId.value === undefined
                ? await createScopedReader(
                    () => active() && current === options.generation() && canRead()
                  )<AgentPlanSummary>(
                    path,
                    'AgentPlanSummary',
                    'ai.use',
                    (plan) => plan.taskId === id
                  )
                : {
                    ...(await api.request<AgentPlanSummary>(path, {
                      schema: 'AgentPlanSummary',
                      workspaceId: taskWorkspaceId.value ?? undefined,
                    })),
                    workspaceId: taskWorkspaceId.value,
                  }
            if (stale()) return
            const plan = planResult.data
            if (plan.taskId !== id) throw new Error(translate('会话目标已变化，请刷新会话。'))
            taskWorkspaceId.value = planResult.workspaceId
            decisions.value = isTaskFinished(result)
              ? []
              : plan.pendingDecisions.filter((decision) => decision.status === 'waiting')
            decisionError.value = ''
          } catch (value) {
            if (stale()) return
            // 计划没读到时这份任务快照不算核对完，下一轮继续读。
            syncedTask = ''
            if (isAccessDenied(value)) decisions.value = []
            decisionError.value =
              value instanceof Error ? value.message : translate('待确认问题读取失败，请刷新会话。')
          }
        } else {
          decisions.value = []
          decisionError.value = ''
        }
        options.persist()
      }
      // 后台运行时也核对消息和提案快照，不能等终态才呈现连续对话的结果。
      await options.refreshQuietly()
    } catch (value) {
      if (!stale()) options.readFailure(value)
    }
  }
  return {
    acceptedTaskId,
    taskWorkspaceId,
    task,
    decisions,
    decisionError,
    streamInterrupted,
    poll,
    release,
    /** 工作区列出了属于本文稿的进行中任务：绑定后立即核对，资源范围待计划读取时确认。 */
    bind(id: string) {
      acceptedTaskId.value = id
      taskWorkspaceId.value = undefined
      options.persist()
      void poll()
    },
    /** 新消息已受理：换成新一轮任务，上一轮的进度和待确认问题作废。 */
    accept(taskId: string, workspaceId: string | null | undefined) {
      acceptedTaskId.value = taskId
      taskWorkspaceId.value = workspaceId
      taskRound++
      syncedTask = ''
      task.value = null
      decisions.value = []
    },
    /** 丢开已排定的核对，立即按新一轮任务重新读取。 */
    restart() {
      polling.cancel()
      void poll()
    },
    /** 这份任务快照不能再算核对完，下一轮重新读全。 */
    forget() {
      syncedTask = ''
    },
    /** 读取资格被收回：撤下进度与待确认问题并断开事件流，绑定留待恢复后重新核对。 */
    suspend() {
      task.value = null
      decisions.value = []
      decisionError.value = ''
      closeTaskStream()
    },
    /** 停止核对并断开事件流；工作区被停用或失去读取资格时调用。 */
    stop() {
      polling.cancel()
      closeTaskStream()
    },
  }
}
