import { ref, watch } from 'vue'
import type { ConversationUpdate } from '../conversations/stream'
import { clientRuntime } from '../shared/runtime-protocol'

interface Subscription {
  controller?: AbortController
  failures: number
  retryAt: number
  receivedAt?: number
}

/** 只中止当前窗口的读取。任务的停止、重试和消息提交都由独立的用户操作触发。 */
export function useConversationEvents(
  valid: (id: string) => boolean,
  refresh: () => void,
  apply: (update: ConversationUpdate) => boolean,
  workspaceId: () => string | undefined
) {
  const interrupted = ref(new Set<string>())
  const subscriptions = new Map<string, Subscription>()
  watch([() => clientRuntime.state.blocked, workspaceId], () => disconnect(), { flush: 'sync' })
  function disconnect(id?: string) {
    const ids = id === undefined ? subscriptions.keys() : [id]
    for (const key of ids) {
      subscriptions.get(key)?.controller?.abort()
      subscriptions.delete(key)
      interrupted.value.delete(key)
    }
  }
  async function connect(id: string) {
    if (!valid(id) || clientRuntime.state.blocked) return
    const sub: Subscription = subscriptions.get(id) ?? { failures: 0, retryAt: 0 }
    if (sub.controller || Date.now() < sub.retryAt) return
    const scope = workspaceId()
    const controller = new AbortController()
    sub.controller = controller
    subscriptions.set(id, sub)
    const current = () =>
      subscriptions.get(id)?.controller === controller &&
      valid(id) &&
      !clientRuntime.state.blocked &&
      workspaceId() === scope
    let finished = false
    try {
      const { watchConversation } = await import('../conversations/agent-stream')
      if (!current()) return
      finished = await watchConversation(id, scope, controller, (update, textOnly) => {
        if (!current() || !apply(update)) return false
        // 连续两个版本才说明正在交付内容，代理反复截断首帧时仍需退避。
        if (sub.receivedAt !== undefined) sub.failures = 0
        sub.receivedAt = performance.now()
        interrupted.value.delete(id)
        if (!textOnly) refresh()
        return true
      })
    } catch {
      // 加载失败、半截流和协议异常均由轮询接手，不重发原问题。
      controller.abort()
    }
    if (!current()) return
    sub.controller = undefined
    const received = sub.receivedAt !== undefined
    sub.receivedAt = undefined
    if (finished) {
      sub.retryAt = Date.now() + 1500
      sub.failures = 0
      refresh()
      return
    }
    controller.abort()
    interrupted.value.add(id)
    sub.retryAt = Date.now() + Math.min(30_000, 1500 * 2 ** sub.failures)
    sub.failures += 1
    if (received) refresh()
  }
  function subscribe(ids: string[]) {
    const wanted = new Set(ids)
    for (const id of subscriptions.keys()) {
      if (!wanted.has(id)) disconnect(id)
    }
    for (const id of wanted) void connect(id)
  }
  const receiving = (id: string) => subscriptions.get(id)?.receivedAt !== undefined
  // 只在轮询证实任务已有新进展时检查流是否停滞，长时间等待模型首字无需重连。
  function coversProgress(id: string) {
    const at = subscriptions.get(id)?.receivedAt
    if (at === undefined) return false
    if (performance.now() - at < 5000) return true
    disconnect(id)
    void connect(id)
    return false
  }
  return { interrupted, subscribe, connect, disconnect, receiving, coversProgress }
}
