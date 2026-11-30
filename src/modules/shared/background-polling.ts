import { onActivated, onBeforeUnmount, onDeactivated } from 'vue'

interface BackgroundPollingOptions {
  /** 仍需跟进时返回距下一次读取的毫秒数；返回null表示不必再读。 */
  nextDelay(): number | null
  /** 读取一次进度；失败如何呈现由调用方决定。 */
  read(): unknown
}

/**
 * 跟进后台进度的定时读取：标签页隐藏或所在视图被缓存停用时停表，回到前台时立即补读一次。
 * 这里只管节奏，不持有数据；须在组件setup中调用。
 */
export function useBackgroundPolling(options: BackgroundPollingOptions) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let shown = true,
    mounted = true,
    reading = false
  const watching = () => mounted && shown && !document.hidden
  function stop() {
    clearTimeout(timer)
    timer = undefined
  }
  async function read() {
    timer = undefined
    if (reading) return
    reading = true
    try {
      await options.read()
    } catch {
      // 失败由调用方呈现；下一次是否再读仍按nextDelay决定。
    } finally {
      reading = false
      schedule()
    }
  }
  /** 按当前状态重排下一次读取；调用方自己读完一次后调用。 */
  function schedule() {
    stop()
    const delay = options.nextDelay()
    if (delay !== null && watching()) timer = setTimeout(() => void read(), delay)
  }
  /** 停表期间可能已有进展，恢复时不等满一个间隔。 */
  function resume() {
    if (!watching() || reading || options.nextDelay() === null) return
    stop()
    void read()
  }
  const visibilityChanged = () => (document.hidden ? stop() : resume())
  document.addEventListener('visibilitychange', visibilityChanged)
  onActivated(() => {
    // 随缓存根首次挂载时也会触发激活：第一次读取由调用方发起，只有停用后再回来才补读。
    if (shown) return
    shown = true
    resume()
  })
  onDeactivated(() => {
    shown = false
    stop()
  })
  onBeforeUnmount(() => {
    mounted = false
    stop()
    document.removeEventListener('visibilitychange', visibilityChanged)
  })
  return { schedule, resume, stop }
}
