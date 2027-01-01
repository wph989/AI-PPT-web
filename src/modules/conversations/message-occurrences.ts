interface TextRun {
  start: number
  node: Text
}
export interface Occurrences {
  id: string
  element: HTMLElement
  runs: TextRun[]
  starts: number[]
}

// 以浏览器排版出的文字为准。加粗、链接和代码高亮都会把一个词拆成多个文本节点。
export function occurrences(element: HTMLElement, query: string): Occurrences {
  const root = element.querySelector('.assistant-reply') ?? element
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  let text = ''
  const runs: TextRun[] = []
  let block: Element | null = null
  while (walker.nextNode()) {
    const node = walker.currentNode as Text
    const parent = node.parentElement
    if (!parent || !node.length || parent.closest('button, [aria-hidden="true"]')) continue
    const next = parent.closest('p,pre,li,th,td,blockquote,h1,h2,h3,h4,h5,h6')
    if (
      runs.length &&
      (block !== next ||
        (parent.previousSibling?.nodeName === 'BR' && node === parent.firstChild) ||
        node.previousSibling?.nodeName === 'BR')
    )
      text += ' '
    block = next
    runs.push({ start: text.length, node })
    text += node.data
  }
  // 保持 UTF-16 偏移与 DOM 一致。大小写不敏感由引擎处理，避免转换后字符串长度改变。
  const pattern = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu')
  const starts: number[] = []
  for (const result of text.replace(/[\r\n\t\u00a0]/g, ' ').matchAll(pattern))
    starts.push(result.index)
  return { id: element.dataset.messageId!, element, runs, starts }
}

function runAt(runs: TextRun[], position: number) {
  let lo = 0
  let hi = runs.length
  while (lo + 1 < hi) {
    const mid = Math.floor((lo + hi) / 2)
    if (runs[mid]!.start <= position) lo = mid
    else hi = mid
  }
  return runs[lo]!
}

export function textRange(group: Occurrences, position: number, length: number) {
  const start = runAt(group.runs, position)
  const end = runAt(group.runs, position + length - 1)
  const range = new Range()
  range.setStart(start.node, Math.min(start.node.length, position - start.start))
  range.setEnd(end.node, Math.min(end.node.length, position + length - end.start))
  return range
}

export function revealNested(range: Range, view: HTMLElement) {
  // 代码和表格有各自的滚动区域。先定位到内层命中处，再按新坐标调整对话视口。
  const undo: (() => void)[] = []
  let parent = range.startContainer.parentElement
  while (parent && parent !== view) {
    if (parent.matches('pre, [role="region"]')) {
      const scroller = parent
      const { scrollLeft: left, scrollTop: top } = scroller
      const outer = parent.getBoundingClientRect()
      const inner = range.getBoundingClientRect()
      if (inner.top < outer.top || inner.bottom > outer.bottom)
        parent.scrollTop += inner.top - outer.top - parent.clientHeight / 3
      if (inner.left < outer.left || inner.right > outer.right)
        parent.scrollLeft += inner.left - outer.left - 20
      const { scrollLeft, scrollTop } = scroller
      if (scrollLeft !== left || scrollTop !== top) {
        // 只撤回查找造成的滚动，手动移动过的代码或表格应留在读者选择的位置。
        undo.push(() => {
          if (scroller.scrollLeft === scrollLeft && scroller.scrollTop === scrollTop)
            scroller.scrollTo(left, top)
        })
      }
    }
    parent = parent.parentElement
  }
  return () => undo.forEach((restore) => restore())
}
