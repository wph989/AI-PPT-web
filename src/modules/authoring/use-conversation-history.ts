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
  let readingFrom: HTMLElement | undefined
  let retainingPosition = false
  let questionTop = 0
  const observer = new ResizeObserver(() => {
    if (!active || !visible.value) return
    if (retainingPosition) {
      updateUnread()
      return
    }
    if (readingFrom && Math.abs((history.value?.scrollTop ?? 0) - scrollTop) > 1) trackScroll()
    if (readingFrom) keepQuestionInView()
    else if (atLatest.value) scrollToLatest()
  })
  // 发送后把本次提问放在视口起点。正文在下方预留空间中增长，超出首屏后交给读者翻页。
  function keepQuestionInView() {
    const view = history.value
    const body = content.value
    if (!view?.clientHeight || !body || !readingFrom || !body.contains(readingFrom)) {
      readingFrom = undefined
      return
    }
    const top = readingFrom.getBoundingClientRect().top - body.getBoundingClientRect().top
    questionTop = Math.max(0, Math.round(top - parseFloat(getComputedStyle(body).paddingTop)))
    const height = 'calc(100% + ' + questionTop + 'px)'
    if (body.style.minHeight !== height) body.style.minHeight = height
    view.scrollTop = questionTop
    scrollTop = view.scrollTop
    atLatest.value = view.scrollHeight - view.clientHeight - scrollTop <= 4
    hasNewMessages.value = false
  }
  function readFrom(question: HTMLElement) {
    if (!active || !visible.value) return
    retainingPosition = false
    readingFrom = question
    keepQuestionInView()
  }
  function trackScroll() {
    const element = history.value
    if (!active || !visible.value || !element?.clientHeight) return
    if (retainingPosition) {
      if (Math.abs(element.scrollTop - scrollTop) < 1) return
      retainingPosition = false
    }
    // 增量改变文档高度时不能把它当作滚动。读者主动滚动后，只有真正抵达末尾才重新跟随。
    if (readingFrom && Math.abs(element.scrollTop - questionTop) <= 1) return
    const leavingQuestion = !!readingFrom
    readingFrom = undefined
    const movedUp = element.scrollTop < scrollTop - 1
    scrollTop = element.scrollTop
    if (element.scrollHeight - element.clientHeight - scrollTop <= 4) atLatest.value = true
    else if (leavingQuestion || movedUp) atLatest.value = false
    if (atLatest.value) hasNewMessages.value = false
  }
  function scrollToLatest() {
    retainingPosition = false
    readingFrom = undefined
    content.value?.style.removeProperty('min-height')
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
  function prependOffset(offset: number) {
    const element = history.value
    if (!element || !active || !visible.value || Math.abs(offset) < 1) return
    // 翻页时提问下方可能还留着阅读空间，补偿新消息的高度也要带上这段空间。
    const body = content.value
    if (body?.style.minHeight) {
      questionTop = Math.max(0, questionTop + offset)
      body.style.minHeight = 'calc(100% + ' + questionTop + 'px)'
    }
    element.scrollTop += offset
    trackScroll()
  }
  function pauseFollowing() {
    retainingPosition = false
    readingFrom = undefined
    atLatest.value = false
  }
  function updateUnread() {
    const view = history.value
    if (!view?.clientHeight) return
    atLatest.value = view.scrollHeight - view.clientHeight - view.scrollTop <= 4
    hasNewMessages.value = !atLatest.value
  }
  // 用户还在读上一条时自动发出的追问不抢阅读位置。两轮能同时放下时也无需提示跳转。
  function retainPosition() {
    if (!history.value) return
    scrollTop = history.value.scrollTop
    readingFrom = undefined
    retainingPosition = true
    updateUnread()
  }
  async function restorePosition() {
    await nextTick()
    if (!active || !visible.value || !history.value) return
    if (retainingPosition) updateUnread()
    else if (readingFrom) keepQuestionInView()
    else if (atLatest.value) scrollToLatest()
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
    if (readingFrom) {
      void restorePosition()
      return
    }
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
  return {
    history,
    content,
    atLatest,
    hasNewMessages,
    trackScroll,
    prependOffset,
    readFrom,
    scrollToLatest,
    jumpToLatest,
    pauseFollowing,
    retainPosition,
  }
}
