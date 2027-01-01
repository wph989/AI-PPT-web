import { onScopeDispose, ref, watch } from 'vue'

/** 同一账号、空间和对话共用通知。窗口之间只传失效信号，正文与任务始终按当前窗口的权限重新读取。 */
export function useConversationNotices(
  topic: () => string | undefined,
  busy: () => boolean,
  refresh: () => Promise<void>
) {
  const dirty = ref(false)
  const reading = ref(false)
  const online = ref(navigator.onLine)
  let channel: BroadcastChannel | undefined
  function connectivity() {
    online.value = navigator.onLine
  }
  window.addEventListener('online', connectivity)
  window.addEventListener('offline', connectivity)
  watch(
    topic,
    (name) => {
      dirty.value = false
      channel?.close()
      channel = undefined
      if (!name || typeof BroadcastChannel === 'undefined') return
      const current = new BroadcastChannel('pagecraft:conversation/' + name)
      channel = current
      current.onmessage = ({ data }) => {
        if (channel === current && data === 'changed') dirty.value = true
      }
    },
    { immediate: true, flush: 'sync' }
  )
  // 加载、发送及断网期间合并通知，先核对本窗口的回执，避免重复回显同一问题。
  watch([dirty, reading, online, busy], async () => {
    if (!dirty.value || reading.value || !online.value || busy()) return
    dirty.value = false
    reading.value = true
    try {
      await refresh()
    } finally {
      reading.value = false
    }
  })
  onScopeDispose(() => {
    channel?.close()
    channel = undefined
    window.removeEventListener('online', connectivity)
    window.removeEventListener('offline', connectivity)
  })
  return {
    publish() {
      channel?.postMessage('changed')
    },
    reconcile() {
      dirty.value = true
    },
  }
}
