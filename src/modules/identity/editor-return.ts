import { nextTick, watch } from 'vue'

/**
 * 编辑区关闭后把焦点交还给打开它的入口。
 * 入口带 data-editor-trigger（资源的稳定标识）：列表重读后按钮节点会被重建，要按标识找回同一个入口；
 * 入口已经不在（例如权限被收回）时落到页标题，键盘用户仍有明确的位置。
 */
export function useEditorReturn(busy: () => boolean) {
  let trigger: HTMLElement | null = null,
    /** 入口暂时不可用时焦点停在这里；页面空闲后若仍在原处，再交还给入口。 */
    waiting: Element | null = null

  /** 记住打开编辑区的入口。 */
  function remember(origin: Event | HTMLElement | null) {
    if (origin instanceof Event) {
      if (origin.currentTarget instanceof HTMLElement) trigger = origin.currentTarget
    } else {
      trigger = origin
    }
  }
  function restore() {
    const key = trigger?.dataset.editorTrigger
    const entry = trigger?.isConnected
      ? trigger
      : key
        ? document.querySelector<HTMLElement>(`[data-editor-trigger="${CSS.escape(key)}"]`)
        : null
    if (entry?.getClientRects().length && !entry.matches(':disabled')) entry.focus()
    else document.getElementById('identity-title')?.focus()
  }
  /** 编辑区已经关闭。 */
  async function closed() {
    await nextTick()
    restore()
    // 保存触发的刷新可能还没结束，被禁用的入口接不住焦点：等页面空闲后再找一次。
    waiting = busy() ? document.activeElement : null
  }
  watch(
    busy,
    (value) => {
      if (value) return
      const fallback = waiting
      waiting = null
      // 等待期间用户已经转去别的控件时，不再抢回焦点。
      if (fallback && document.activeElement === fallback) restore()
    },
    { flush: 'post' }
  )
  return { remember, closed }
}
