import { nextTick } from 'vue'

/**
 * 操作期间，发起它的控件会被置灰，焦点随之掉到页面上，键盘用户就丢了位置。
 * 操作开始前调用，记下眼前的焦点；操作结束后调用返回的函数：焦点确实掉了才交还，
 * 原控件已不可用（被移除或仍然置灰）时交给 fallback。期间用户自己移走了焦点则不动。
 */
export function holdFocus(fallback?: () => HTMLElement | null | undefined) {
  const origin = document.activeElement
  return async function release() {
    await nextTick()
    if (document.activeElement !== document.body) return
    const target =
      origin instanceof HTMLElement && origin.isConnected && !origin.matches(':disabled')
        ? origin
        : fallback?.()
    target?.focus({ preventScroll: true })
  }
}
