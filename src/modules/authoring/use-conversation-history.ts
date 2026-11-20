import {
  nextTick,
  onActivated,
  onBeforeUnmount,
  onDeactivated,
  ref,
  watch,
  type ComputedRef,
} from 'vue'
import type { Message } from '@aippt/protocol/types'

export function hasMessageContent(message: Message): boolean {
  // 工具调用先产生空助手记录；进度已有独立展示，正文或提案状态出现后再显示消息。
  return message.role !== 'assistant' || message.text.trim().length > 0 || !!message.proposal
}

export function useConversationHistory(
  latestMessageId: ComputedRef<string | undefined>,
  visible: ComputedRef<boolean>
) {
  const history = ref<HTMLElement>(),
    content = ref<HTMLElement>()
  const atLatest = ref(true),
    hasNewMessages = ref(false)
  let scrollTop = 0,
    active = true
  const observer = new ResizeObserver(() => {
    // 异步预览和附件展开都会改变可读区域；只跟随正在阅读末尾的用户。
    if (active && visible.value && atLatest.value) scrollToLatest()
  })
  function trackScroll() {
    const element = history.value
    if (!active || !visible.value || !element?.clientHeight) return
    scrollTop = element.scrollTop
    atLatest.value = element.scrollHeight - element.clientHeight - scrollTop <= 48
    if (atLatest.value) hasNewMessages.value = false
  }
  function scrollToLatest() {
    atLatest.value = true
    hasNewMessages.value = false
    if (!active || !visible.value || !history.value?.clientHeight) return
    history.value.scrollTop = history.value.scrollHeight
    scrollTop = history.value.scrollTop
  }
  function jumpToLatest() {
    scrollToLatest()
    // 提醒按钮会随状态消失，主动交还焦点才能继续用键盘阅读消息。
    history.value?.focus({ preventScroll: true })
  }
  async function restorePosition() {
    await nextTick()
    if (!active || !visible.value || !history.value) return
    if (atLatest.value) scrollToLatest()
    else history.value.scrollTop = scrollTop
  }
  function observe() {
    observer.disconnect()
    if (history.value) observer.observe(history.value)
    if (content.value) observer.observe(content.value)
    void restorePosition()
  }
  watch([history, content], observe, { flush: 'post' })
  watch(latestMessageId, (id, previous) => {
    if (id === undefined || id === previous) return
    // 轮询返回同一消息快照时不打断阅读；只有新消息才显示提醒。
    if (previous && !atLatest.value) hasNewMessages.value = true
    if (atLatest.value) void restorePosition()
  })
  watch(visible, (shown) => {
    if (shown) void restorePosition()
  })
  onActivated(() => {
    active = true
    observe()
  })
  onDeactivated(() => {
    active = false
    observer.disconnect()
  })
  onBeforeUnmount(() => observer.disconnect())
  return { history, content, atLatest, hasNewMessages, trackScroll, scrollToLatest, jumpToLatest }
}
