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
  }
  function connect(id: string) {
    if (!valid() || streamId === id) return
    disconnect()
    streamId = id
    const source = new EventSource(eventSourceUrl(`/api/v1/tasks/${id}/events`))
    stream = source
    const current = () => valid() && currentTask() === id && stream === source
    source.onopen = () => {
      if (current()) interrupted.value = false
    }
    source.addEventListener('snapshot', () => {
      if (current()) refresh()
    })
    source.onerror = () => {
      if (!current()) return
      interrupted.value = true
      refresh()
    }
  }
  return { interrupted, connect, disconnect }
}
