import { computed, nextTick, onBeforeUnmount, ref, type Ref, watch } from 'vue'
import type { MessageLocation, EarlierMessages } from './message-window'
import { occurrences, revealNested, textRange, type Occurrences } from './message-occurrences'

interface Options {
  location?: MessageLocation
  earlier?: EarlierMessages
}

interface Navigation {
  history: Ref<HTMLElement | undefined>
  pause: () => void
  consumed: () => void
  trackScroll: () => void
  scrollToLatest: () => void
  loadEarlier: () => Promise<void>
}

export function useMessageLocation(
  props: Options,
  { history, pause, consumed, trackScroll, scrollToLatest, loadEarlier }: Navigation
) {
  const opened = ref(false)
  const input = ref('')
  const query = computed(() => input.value.trim())
  const selected = ref('')
  const locating = ref(false)
  const index = ref(-1)
  const total = ref(0)
  let within = 0
  let groups: Occurrences[] = []
  let cache = new WeakMap<HTMLElement, Occurrences>()
  let changes: MutationObserver | undefined
  let request = 0
  let delayed: number | undefined
  let repaint: number | undefined
  let highlighted = false
  let restoreNested: (() => void) | undefined

  function unmark() {
    restoreNested?.()
    restoreNested = undefined
    if (!highlighted) return
    CSS.highlights.delete('chat-match')
    CSS.highlights.delete('chat-current')
    highlighted = false
  }
  function reset() {
    request++
    window.clearTimeout(delayed)
    window.clearTimeout(repaint)
    delayed = repaint = undefined
    changes?.disconnect()
    changes = undefined
    cache = new WeakMap()
    groups = []
    selected.value = ''
    locating.value = false
    total.value = within = 0
    index.value = -1
    unmark()
  }
  function clear() {
    reset()
    opened.value = false
    input.value = ''
  }
  function update(value: string) {
    reset()
    input.value = value
    if (!query.value) return
    locating.value = true
    delayed = window.setTimeout(() => void find(), 180)
  }
  function scan(view: HTMLElement) {
    // 追加较早消息时保持当前命中的消息和行内编号，不按会变化的全局序号定位。
    groups = []
    let count = 0
    let current = -1
    for (const element of view.querySelectorAll<HTMLElement>('[data-message-id]')) {
      let group = cache.get(element)
      if (!group) {
        group = occurrences(element, query.value)
        cache.set(element, group)
      }
      if (!group.starts.length) continue
      if (group.id === selected.value) current = count + Math.min(within, group.starts.length - 1)
      groups.push(group)
      count += group.starts.length
    }
    total.value = count
    index.value = current
  }
  function mark(view: HTMLElement, position: number, scroll: boolean) {
    let offset = position
    for (const group of groups) {
      if (offset >= group.starts.length) {
        offset -= group.starts.length
        continue
      }
      const active = textRange(group, group.starts[offset]!, query.value.length)
      const selection = new Highlight()
      // 只高亮当前位置附近的 200 处，包括相邻消息。高频单字也可逐处跳转。
      let start = Math.max(0, Math.min(position - 100, total.value - 200))
      for (const nearby of groups) {
        if (start < nearby.starts.length) {
          for (const hit of nearby.starts.slice(start, start + 200 - selection.size))
            selection.add(textRange(nearby, hit, query.value.length))
          if (selection.size >= 200) break
        }
        start = Math.max(0, start - nearby.starts.length)
      }
      const current = new Highlight(active)
      current.priority = 1
      CSS.highlights.set('chat-match', selection)
      CSS.highlights.set('chat-current', current)
      highlighted = true
      selected.value = group.id
      within = offset
      index.value = position
      if (scroll) {
        restoreNested?.()
        restoreNested = revealNested(active, view)
        view.scrollTop +=
          active.getBoundingClientRect().top -
          view.getBoundingClientRect().top -
          view.clientHeight * 0.3
      }
      return
    }
  }
  function observe(view: HTMLElement) {
    if (changes) return
    changes = new MutationObserver((records) => {
      // 流式增量和 Markdown 重新排版只让所属消息失效，重绘不改变用户的阅读位置。
      for (const record of records) {
        const node = record.target
        const parent = node instanceof HTMLElement ? node : node.parentElement
        const modified = parent?.closest<HTMLElement>('[data-message-id]')
        if (modified) cache.delete(modified)
      }
      if (locating.value || repaint !== undefined) return
      repaint = window.setTimeout(() => {
        repaint = undefined
        if (locating.value || !query.value || history.value !== view) return
        const previous = index.value
        scan(view)
        if (total.value > 0) {
          mark(
            view,
            index.value >= 0
              ? index.value
              : previous >= 0
                ? Math.min(previous, total.value - 1)
                : total.value - 1,
            false
          )
        } else {
          selected.value = ''
          unmark()
        }
      }, 100)
    })
    changes.observe(view, { childList: true, subtree: true, characterData: true })
  }
  async function find(target?: string, step = 0, offset?: number) {
    if (!target && !query.value) return
    window.clearTimeout(delayed)
    delayed = undefined
    const token = ++request
    locating.value = true
    pause()
    await nextTick()
    // 已知消息位置时跨页追到原文。逐字输入只多读三页，避免每个按键都触发全量加载。
    let remaining = target && offset === undefined ? Infinity : 3
    while (token === request && history.value) {
      const view = history.value
      if (target) {
        const element = view.querySelector<HTMLElement>(
          '[data-message-id="' + CSS.escape(target) + '"]'
        )
        if (element) {
          selected.value = target
          if (query.value) {
            observe(view)
            scan(view)
            if (total.value) {
              mark(view, index.value >= 0 ? index.value : total.value - 1, true)
              break
            }
          }
          const bounds = element.getBoundingClientRect()
          // 消息展开、重新排版后高度可能不同，至少保留一行可读内容。
          const position =
            offset === undefined
              ? 24
              : Math.max(24 - bounds.height, Math.min(offset, view.clientHeight - 24))
          view.scrollTop += bounds.top - view.getBoundingClientRect().top - position
          break
        }
      } else {
        observe(view)
        scan(view)
        if (total.value) {
          const position = index.value < 0 || !step ? total.value - 1 : index.value + step
          if (position >= 0 || !props.earlier) {
            mark(view, (position + total.value) % total.value, true)
            break
          }
        }
      }
      if (!props.earlier || remaining <= 0) break
      remaining--
      const previous = view.querySelector<HTMLElement>('[data-message-id]')?.dataset.messageId
      await loadEarlier()
      await nextTick()
      if (previous === view.querySelector<HTMLElement>('[data-message-id]')?.dataset.messageId)
        break
    }
    if (token === request) {
      // 搜索后消息可能已被重试替换。优先定位仍然可见的同词结果，原消息身份不能复用。
      if (target && !selected.value && query.value && history.value) {
        const view = history.value
        observe(view)
        scan(view)
        if (total.value) mark(view, total.value - 1, true)
      }
      // 首次挂载时历史组件也会在下一帧恢复滚动值，须先同步本次定位的实际坐标。
      if (offset !== undefined && selected.value !== target) scrollToLatest()
      else trackScroll()
      locating.value = false
      await nextTick()
      if (token === request) trackScroll()
    }
  }
  function navigate(step: number) {
    if (delayed !== undefined || index.value < 0) void find()
    else if (!locating.value) void find(undefined, step)
  }
  watch(
    () => props.location,
    (location) => {
      if (!location) return
      clear()
      consumed()
      if ('query' in location) {
        opened.value = true
        input.value = location.query
      }
      if ('messageId' in location) void find(location.messageId, 0, location.offset)
      else void find(location.matchId)
    },
    { immediate: true, flush: 'post' }
  )
  onBeforeUnmount(clear)
  return { opened, input, query, selected, locating, total, index, clear, update, find, navigate }
}
