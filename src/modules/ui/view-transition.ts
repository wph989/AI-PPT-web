import { nextTick, ref, type Ref } from 'vue'

let activeTransition: ViewTransition | undefined
let clearActive: (() => void) | undefined
let commitActive: (() => void) | undefined
let transitionId = 0

/** 只追踪当前资源列表，其他控件在快照过渡期间仍可操作。 */
export function transitionLayout(update: () => void, root?: HTMLElement) {
  const id = ++transitionId
  activeTransition?.skipTransition()
  commitActive?.()
  clearActive?.()
  if (
    !root ||
    !document.startViewTransition ||
    matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    update()
    return
  }
  const prefix = `studio-list-${id}-`
  const tracked = new Map<HTMLElement, string>()
  const prepare = () => {
    root.querySelectorAll<HTMLElement>('[data-motion-id]').forEach((element) => {
      if (!element.getClientRects().length) return
      if (!tracked.has(element)) tracked.set(element, element.style.viewTransitionName)
      element.style.viewTransitionName =
        prefix + element.dataset.motionId!.replace(/[^a-zA-Z0-9_-]/g, '-')
      element.style.setProperty('view-transition-class', 'studio-item')
    })
  }
  prepare()
  let committed = false
  const commit = () => {
    if (committed) return
    committed = true
    update()
    if (commitActive === commit) commitActive = undefined
  }
  commitActive = commit
  const scopedRoot = root as HTMLElement & {
    startViewTransition?: (callback: () => Promise<void> | void) => ViewTransition
  }
  const runScopedTransition =
    typeof scopedRoot.startViewTransition === 'function'
      ? (callback: () => Promise<void> | void) => scopedRoot.startViewTransition!(callback)
      : (callback: () => Promise<void> | void) => document.startViewTransition!(callback)
  const transition = runScopedTransition(async () => {
    commit()
    await nextTick()
    if (id !== transitionId || !root.isConnected) return
    prepare()
  })
  activeTransition = transition
  const clear = () => {
    tracked.forEach((name, element) => {
      // 连续切换时旧过渡不能清除新过渡正在使用的身份。
      if (element.style.viewTransitionName.startsWith(prefix)) {
        element.style.viewTransitionName = name
        element.style.removeProperty('view-transition-class')
      }
    })
    if (activeTransition === transition) activeTransition = undefined
    if (clearActive === clear) clearActive = undefined
  }
  clearActive = clear
  void transition.finished.catch(() => {}).finally(clear)
}

/** 控件立即表达最后一次选择，资源布局等待快照后更新；跳过旧动画仍提交它的最终状态。 */
export function useResourceLayout(initial: 'cards' | 'list', root: Ref<HTMLElement | undefined>) {
  const layout = ref(initial)
  const renderedLayout = ref(initial)
  function changeLayout(value: string) {
    if (value === layout.value || (value !== 'cards' && value !== 'list')) return
    layout.value = value
    transitionLayout(() => {
      renderedLayout.value = layout.value
    }, root.value)
  }
  return { layout, renderedLayout, changeLayout }
}
