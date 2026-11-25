interface ConversationPollingOptions {
  eligible(): boolean
  read(): Promise<void>
  nextDelay(): number | null
}

/** SSE与定时器共用一次快照读取；取消仅管理读取生命周期，不持有消息或恢复记录。 */
export function createConversationPolling(options: ConversationPollingOptions) {
  let reading: Promise<void> | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let queued = false
  let cancelled = false

  function cancel() {
    cancelled = true
    queued = false
    clearTimeout(timer)
  }

  function refresh(): Promise<void> {
    if (!options.eligible()) return Promise.resolve()
    cancelled = false
    clearTimeout(timer)
    if (reading) {
      queued = true
      return reading
    }
    reading = Promise.resolve()
      .then(options.read)
      .finally(() => {
        reading = undefined
        if (cancelled || !options.eligible()) return
        // 多个SSE事件只追加一次核对，正在读取时不并发请求或丢掉末次状态。
        const delay = queued ? 0 : options.nextDelay()
        queued = false
        if (delay !== null) timer = setTimeout(() => void refresh(), delay)
      })
    return reading
  }

  return { refresh, cancel }
}
