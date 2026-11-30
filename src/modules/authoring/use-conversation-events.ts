import { clientRuntime, eventSourceUrl } from '../shared/runtime-protocol'
import { ref, watch } from 'vue'

/** SSE只触发权威快照读取；缓存停用或任务结束时由工作区关闭同一条连接。 */
export function useConversationEvents(
  currentTask: () => string | null,
  valid: () => boolean,
  refresh: () => void
) {
  const interrupted = ref(false)
  let stream: EventSource | undefined, streamId: string | undefined
  // 连续连不上时拉长重新订阅的间隔；期间进度仍由任务轮询提供。
  let failures = 0,
    retryAt = 0
  watch(
    () => clientRuntime.state.blocked,
    (blocked) => {
      if (blocked) disconnect()
    }
  )
  function disconnect() {
    stream?.close()
    stream = undefined
    streamId = undefined
    interrupted.value = false
    failures = 0
    retryAt = 0
  }
  function connect(id: string) {
    if (!valid() || (stream && streamId === id)) return
    // 同一任务的连接被关闭后重新订阅时保留中断提示，连上后由 onopen 撤下。
    if (streamId !== id) disconnect()
    else if (Date.now() < retryAt) return
    streamId = id
    const source = new EventSource(eventSourceUrl(`/api/v1/tasks/${id}/events`))
    stream = source
    let opened = false
    const current = () => valid() && currentTask() === id && stream === source
    source.onopen = () => {
      opened = true
      if (!current()) return
      failures = 0
      interrupted.value = false
    }
    source.addEventListener('snapshot', () => {
      if (current()) refresh()
    })
    source.onerror = () => {
      if (!current()) return
      interrupted.value = true
      // 浏览器仍在自动重连时只补一次核对；连接已被关闭则不会再重连，释放后由后续的任务核对重新订阅。
      if (source.readyState !== EventSource.CLOSED) {
        refresh()
        return
      }
      source.close()
      stream = undefined
      // 连上过的连接立即核对并重新订阅；从未连上的按退避等待，否则事件端点持续不可用会与任务读取形成紧循环。
      if (opened) refresh()
      else {
        retryAt = Date.now() + Math.min(30_000, 1500 * 2 ** failures)
        failures += 1
      }
    }
  }
  return { interrupted, connect, disconnect }
}
