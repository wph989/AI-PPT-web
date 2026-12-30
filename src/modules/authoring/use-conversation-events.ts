import { ref, watch } from 'vue'
import { clientRuntime, eventSourceUrl } from '../shared/runtime-protocol'

interface Subscription {
  source?: EventSource
  failures: number
  retryAt: number
}

/** 每个活动任务独立订阅。事件只提示回读，断线时仍以权威快照推进。 */
export function useConversationEvents(valid: (id: string) => boolean, refresh: () => void) {
  const interrupted = ref(new Set<string>())
  const subscriptions = new Map<string, Subscription>()
  watch(
    () => clientRuntime.state.blocked,
    (blocked) => {
      if (blocked) disconnect()
    }
  )
  function disconnect(id?: string) {
    const ids = id === undefined ? subscriptions.keys() : [id]
    for (const key of ids) {
      subscriptions.get(key)?.source?.close()
      subscriptions.delete(key)
      interrupted.value.delete(key)
    }
  }
  function connect(id: string) {
    if (!valid(id) || clientRuntime.state.blocked) return
    const subscription = subscriptions.get(id) ?? { failures: 0, retryAt: 0 }
    if (subscription.source || Date.now() < subscription.retryAt) return
    const source = new EventSource(eventSourceUrl(`/api/v1/tasks/${id}/events`))
    subscription.source = source
    subscriptions.set(id, subscription)
    let opened = false
    const current = () => valid(id) && subscriptions.get(id)?.source === source
    source.onopen = () => {
      if (!current()) return
      opened = true
      subscription.failures = 0
      interrupted.value.delete(id)
    }
    source.addEventListener('snapshot', () => {
      if (current()) refresh()
    })
    source.onerror = () => {
      if (!current()) return
      const firstError = !interrupted.value.has(id)
      interrupted.value.add(id)
      // 自动重连时只补一次核对，后续失败交给定时读取。
      if (source.readyState !== EventSource.CLOSED) {
        if (firstError) refresh()
        return
      }
      source.close()
      subscription.source = undefined
      if (opened) refresh()
      else {
        subscription.retryAt = Date.now() + Math.min(30_000, 1500 * 2 ** subscription.failures)
        subscription.failures += 1
      }
    }
  }
  function subscribe(ids: string[]) {
    const wanted = new Set(ids)
    for (const id of subscriptions.keys()) {
      if (!wanted.has(id)) disconnect(id)
    }
    for (const id of wanted) connect(id)
  }
  return { interrupted, subscribe, connect, disconnect }
}
