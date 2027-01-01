import { onScopeDispose, shallowReactive, watch, type ShallowRef } from 'vue'
import type { AgentChat, Task } from '@aippt/protocol/types'
import { api, isAccessDenied } from '../shared/api'
import { isTaskFinished } from '../authoring/task-state'

export type BackgroundState = 'done' | 'failed' | 'confirm' | 'paused'
interface WatchEntry {
  taskId: string
  deckId: string | null
}

function backgroundState(task: Task): BackgroundState | undefined {
  if (task.state === 'waiting' && task.waitReason === 'user_decision') return 'confirm'
  if (task.state === 'paused') return 'paused'
  if (task.state === 'succeeded') return 'done'
  if (task.state === 'failed') return 'failed'
  return undefined
}

/** 前台会话自己消费事件流。后台只轮询任务身份，结束或转入文稿时再核对会话元数据。 */
export function useBackgroundChats(
  chats: ShallowRef<AgentChat[]>,
  current: () => string | null,
  owner: () => string | undefined,
  workspace: () => string | undefined
) {
  const states = shallowReactive(new Map<string, BackgroundState>())
  const pending = new Map<string, WatchEntry>()
  const inaccessible = new Map<string, string>()
  let timer: number | undefined
  let polling: AbortController | undefined
  let disposed = false
  let offset = 0
  function clear(id: string) {
    pending.delete(id)
    inaccessible.delete(id)
    states.delete(id)
  }
  function reset() {
    polling?.abort()
    polling = undefined
    window.clearTimeout(timer)
    timer = undefined
    states.clear()
    pending.clear()
    inaccessible.clear()
    offset = 0
  }
  function available() {
    return !disposed && !document.hidden && navigator.onLine && !!owner()
  }
  function schedule(immediate = false) {
    if (immediate || !available() || !pending.size) {
      window.clearTimeout(timer)
      timer = undefined
    }
    if (!available() || !pending.size || polling || timer !== undefined) return
    timer = window.setTimeout(() => void poll(), immediate ? 0 : 5500)
  }
  function observe() {
    const selected = current()
    if (selected) clear(selected)
    for (const row of chats.value) {
      const taskId = row.activeTaskIds.at(-1)
      if (!taskId || row.id === selected || pending.get(row.id)?.taskId === taskId) continue
      if (inaccessible.get(row.id) === taskId) continue
      inaccessible.delete(row.id)
      states.delete(row.id)
      pending.set(row.id, { taskId, deckId: row.deckId })
    }
    schedule()
  }

  async function inspect(id: string, entry: WatchEntry, signal: AbortSignal) {
    const user = owner()
    const workspaceId = workspace()
    const valid = () =>
      !signal.aborted &&
      pending.get(id) === entry &&
      user === owner() &&
      workspaceId === workspace() &&
      id !== current()
    let status: BackgroundState | undefined
    let ended = false
    try {
      const { data } = await api.request<Task>('/tasks/' + entry.taskId, {
        schema: 'Task',
        workspaceId,
        signal,
      })
      if (!valid()) return
      // 对话任务由本人持有，使用团队资源时任务本身仍归个人，空间由请求头和服务端核验。
      if (
        data.id !== entry.taskId ||
        data.ownerId !== user ||
        (data.workspaceId !== null && data.workspaceId !== workspaceId) ||
        data.capability !== 'agent.execute'
      ) {
        clear(id)
        inaccessible.set(id, entry.taskId)
        return
      }
      status = backgroundState(data)
      ended = isTaskFinished(data)
      if (!ended && data.deckId === entry.deckId) {
        if (status) states.set(id, status)
        else states.delete(id)
        return
      }
    } catch (error) {
      if (!valid() || !isAccessDenied(error)) return
      // 任务和会话权限各自判断。只核对一次会话，等出现新任务或再次主动打开再读任务。
      inaccessible.set(id, entry.taskId)
      states.delete(id)
    }
    try {
      const { data } = await api.request<AgentChat>('/agent/chats/' + id, {
        schema: 'AgentChat',
        workspaceId,
        signal,
      })
      if (!valid() || data.id !== id) return
      const row = chats.value.find((item) => item.id === id)
      if (row && row.revision > data.revision) return
      if (ended || !data.activeTaskIds.includes(entry.taskId)) pending.delete(id)
      else entry.deckId = data.deckId
      // 旧任务结束时另一窗口可能已经提交追问，不能让完成提示覆盖新任务。
      if (
        status &&
        (ended ? !data.activeTaskIds.length : data.activeTaskIds.at(-1) === entry.taskId)
      )
        states.set(id, status)
      else states.delete(id)
      if (row) chats.value = chats.value.map((item) => (item.id === id ? data : item))
    } catch (error) {
      if (valid() && isAccessDenied(error)) {
        clear(id)
        chats.value = chats.value.filter((item) => item.id !== id)
      }
    } finally {
      if (pending.get(id) === entry && inaccessible.get(id) === entry.taskId) pending.delete(id)
    }
  }
  async function poll() {
    timer = undefined
    if (!available() || polling || !pending.size) return
    const batchController = new AbortController()
    polling = batchController
    const signal = AbortSignal.any([batchController.signal, AbortSignal.timeout(15000)])
    // 轮转并限制并发，给前台的流式输出和用户操作留出请求通道。
    const list = [...pending]
    const batch = Array.from(
      { length: Math.min(2, list.length) },
      (_, i) => list[(offset + i) % list.length]!
    )
    offset += batch.length
    try {
      await Promise.all(batch.map(([id, entry]) => inspect(id, entry, signal)))
    } finally {
      if (polling === batchController) polling = undefined
      schedule()
    }
  }
  function resumed() {
    if (!available()) polling?.abort()
    schedule(true)
  }
  watch([chats, current], observe)
  document.addEventListener('visibilitychange', resumed)
  window.addEventListener('online', resumed)
  window.addEventListener('offline', resumed)
  onScopeDispose(() => {
    disposed = true
    reset()
    document.removeEventListener('visibilitychange', resumed)
    window.removeEventListener('online', resumed)
    window.removeEventListener('offline', resumed)
  })
  return { states, reset, clear }
}
