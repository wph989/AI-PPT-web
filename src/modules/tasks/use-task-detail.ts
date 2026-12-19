import { translate } from './messages'
import { onActivated, onBeforeUnmount, onDeactivated, reactive, ref, shallowRef, watch } from 'vue'
import type { Task, TaskStep, TaskStepList } from '@aippt/protocol/types'
import { api, isAccessDenied, isForbidden } from '../shared/api'
import { useBackgroundPolling } from '../shared/background-polling'
import { useAppendList } from '../shared/cursor-list'
import { clientRuntime, eventSourceUrl } from '../shared/runtime-protocol'
import { settledTaskStates } from './task-labels'

interface TaskDetailOptions {
  taskId: string
  /** 打开时手里已有的快照，先显示它。 */
  initial?: Task
  /** initial 是调用方刚按同一身份读到的：直接采用，不为同一份快照再读一次。 */
  fresh?: boolean
  canRead(): boolean
  /** 暂时不能做后台跟进（正在确认或发送控制）：此时换快照会让用户确认的内容在手里变掉。 */
  held(): boolean
  /** 读到了新快照。 */
  onSnapshot(task: Task): void
  /** 任务对当前账号已不可读。gone 为 true 表示任务不存在或无权访问，false 表示会话失效。 */
  onUnavailable(message: string, gone: boolean): void
}

/**
 * 一项任务的详情：任务快照、执行记录，以及对它的持续跟进。
 * 实时通知只说明“有变化”，不是状态权威；收到通知、通知断开和定期核对都重新读取服务端快照。
 * 每打开一项任务用一个新的实例，须在组件 setup 中调用。
 */
export function useTaskDetail(options: TaskDetailOptions) {
  const id = options.taskId
  const task = shallowRef<Task | null>(options.initial ?? null)
  const loading = ref(false),
    error = ref(''),
    connectionLost = ref(false)
  let alive = true,
    turn = 0,
    stream: EventSource | undefined,
    following = false,
    again = false
  const valid = () => alive && options.canRead()

  const steps = useAppendList<TaskStep>({
    canRead: valid,
    key: (step) => step.id,
    get failureText() {
      return translate('task.message.stepsReadFailed')
    },
    dropOnFailure: isAccessDenied,
    async read(cursor) {
      const merged: TaskStep[] = []
      let next: string | null = cursor ?? null
      for (let pageIndex = 0; pageIndex < 10; pageIndex += 1) {
        const path = `/tasks/${id}/steps${next ? `?cursor=${encodeURIComponent(next)}` : ''}`
        const page = (await api.request<TaskStepList>(path, { schema: 'TaskStepList' })).data
        if (page.items.some((step) => step.taskId !== id))
          throw new Error(translate('task.message.stepTaskMismatch'))
        merged.push(...page.items)
        next = page.nextCursor ?? null
        if (!next) break
      }
      return { items: merged, nextCursor: next }
    },
  })

  // 通知可能丢失，未结束的任务仍定期核对；已结束的任务只在实时通知断开时才继续核对。
  const polling = useBackgroundPolling({
    nextDelay: () =>
      task.value && (connectionLost.value || !settledTaskStates.includes(task.value.state))
        ? 5000
        : null,
    read: follow,
  })

  function closeStream() {
    stream?.close()
    stream = undefined
  }
  function openStream() {
    if (stream || !task.value || !valid() || clientRuntime.state.blocked) return
    stream = new EventSource(eventSourceUrl(`/api/v1/tasks/${id}/events`), {
      withCredentials: true,
    })
    stream.addEventListener('snapshot', (event) => {
      // 连接每次建立都会先收到一条通知，重连期间漏掉的变化由它补上。通知带着任务当前的事件游标，
      // 与手头快照一致时没有新内容，不必重读。
      const cursor = (event as MessageEvent).lastEventId
      if (cursor && cursor === task.value?.eventCursor) return
      void follow()
    })
    stream.onopen = () => {
      connectionLost.value = false
    }
    stream.onerror = () => {
      // 重连期间会反复报错，只在刚断开时重排一次，否则定期核对永远等不到触发。
      if (connectionLost.value) return
      connectionLost.value = true
      polling.schedule()
    }
  }

  /**
   * 读取任务快照和执行记录的第一页；较晚的读取淘汰较早的一次。返回是否读到了快照。
   * quiet：后台跟进，不锁住操作，也不先撤下已有的失败说明。known：调用方刚读到的快照，直接采用。
   */
  async function read(quiet: boolean, known?: Task, withSteps = true) {
    if (!valid() || loading.value || (quiet && options.held())) return false
    const current = ++turn,
      latest = () => valid() && current === turn
    if (!quiet) {
      loading.value = true
      error.value = ''
    }
    try {
      const result = known ?? (await api.request<Task>(`/tasks/${id}`, { schema: 'Task' })).data
      if (!latest()) return false
      if (result.id !== id) throw new Error(translate('task.message.taskReceiptMismatch'))
      // 迟到的旧快照不覆盖已经显示的新状态。
      if (task.value && result.revision < task.value.revision) return false
      task.value = result
      error.value = ''
      options.onSnapshot(result)
      if (withSteps) await steps.refresh(quiet)
      return true
    } catch (failure) {
      if (!latest()) return false
      error.value =
        failure instanceof Error ? failure.message : translate('task.message.taskReadFailed')
      if (isAccessDenied(failure)) {
        // 已经读不到的任务不留在屏幕上，也不再跟进。
        stop()
        task.value = null
        steps.clear()
        options.onUnavailable(error.value, isForbidden(failure))
      }
      return false
    } finally {
      if (latest()) {
        if (!quiet) loading.value = false
        // 任务可能刚结束或刚被重新执行：按最新状态决定是否继续定期核对。
        openStream()
        polling.schedule()
      }
    }
  }
  // 通知可能连续到达：跟进在途时只记一次“结束后再读”，不用新请求淘汰还没返回的那一次。
  async function follow() {
    if (following) {
      again = true
      return
    }
    following = true
    try {
      do {
        again = false
        await read(true)
      } while (again && alive)
    } finally {
      following = false
    }
  }
  function stop() {
    alive = false
    turn++
    closeStream()
    polling.stop()
  }

  watch(
    () => clientRuntime.state.blocked,
    (blocked) => {
      if (blocked) closeStream()
    }
  )
  // 所在页面被缓存隐藏时不留着连接；回来后重连，服务端会先补发一条当前状态的通知。
  onDeactivated(closeStream)
  onActivated(openStream)
  onBeforeUnmount(stop)

  return reactive({
    task,
    /** 用户发起的读取在途：期间锁住详情里的操作。 */
    loading,
    error,
    connectionLost,
    steps: steps.items,
    stepsBusy: steps.busy,
    stepsError: steps.error,
    stepsCursor: steps.nextCursor,
    /** 打开详情时的第一次读取。 */
    open: () => read(false, options.fresh ? options.initial : undefined),
    refresh: (withSteps = true) => read(false, undefined, withSteps),
    moreSteps: steps.more,
  })
}
export type TaskDetail = ReturnType<typeof useTaskDetail>
