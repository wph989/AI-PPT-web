/**
 * 指针跟随光学镜面高光与组件级局部视图过渡工具。
 * - onSpotlightMove / onSpotlightLeave：仅更新容器自身 CSS 自定义属性，零 Vue 响应式重渲染。
 * - runStageTransition：优先采用 Element.prototype.startViewTransition（scoped-component-transitions），
 *   避免全屏 ::view-transition 遮蔽 sticky 顶栏与 popover 并阻塞页面其余区域交互；不支持或开启减少动效时立即同步更新。
 */
export function onSpotlightMove(event: PointerEvent) {
  const target = event.currentTarget
  if (!(target instanceof HTMLElement)) return
  const rect = target.getBoundingClientRect()
  target.style.setProperty('--spot-x', `${Math.round(event.clientX - rect.left)}px`)
  target.style.setProperty('--spot-y', `${Math.round(event.clientY - rect.top)}px`)
  target.style.setProperty('--spot-opacity', '1')
}

export function onSpotlightLeave(event: PointerEvent) {
  const target = event.currentTarget
  if (!(target instanceof HTMLElement)) return
  target.style.setProperty('--spot-opacity', '0')
}

type ScopedTransitionElement = HTMLElement & {
  startViewTransition?: (callback: () => void) => { ready: Promise<unknown> }
}

export function runStageTransition(apply: () => void, scopeEl?: HTMLElement | null) {
  if (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  ) {
    apply()
    return
  }

  // 遵循 scoped-component-transitions：传入组件根容器时，仅在支持 Element.prototype.startViewTransition 的引擎运行局部过渡，
  // 不回退到 document.startViewTransition()，以免打断并发组件交互或遮蔽顶层固定栏与弹层。
  if (scopeEl) {
    const scoped = scopeEl as ScopedTransitionElement
    if (
      typeof Element !== 'undefined' &&
      'startViewTransition' in Element.prototype &&
      typeof scoped.startViewTransition === 'function'
    ) {
      try {
        const transition = scoped.startViewTransition(() => {
          apply()
        })
        transition.ready.catch(() => {})
        return
      } catch {
        apply()
        return
      }
    }
    apply()
    return
  }

  if (typeof document === 'undefined' || typeof document.startViewTransition !== 'function') {
    apply()
    return
  }
  try {
    const transition = document.startViewTransition(() => {
      apply()
    })
    transition.ready?.catch(() => {})
  } catch {
    apply()
  }
}
