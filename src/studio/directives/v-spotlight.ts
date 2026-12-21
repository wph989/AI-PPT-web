import type { ObjectDirective } from 'vue'

interface SpotlightHost extends HTMLElement {
  __spotlightMove?: (e: PointerEvent) => void
  __spotlightEnter?: () => void
  __spotlightLeave?: () => void
}

/**
 * 鼠标跟随聚光灯指令（v-spotlight）：
 * 在卡片表面与 1px 边框实时投射径向微光（Linear / Raycast 级交互触感），零第三方依赖。
 */
export const vSpotlight: ObjectDirective<SpotlightHost> = {
  mounted(el) {
    el.classList.add('spotlight-surface')

    const onMove = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect()
      el.style.setProperty('--spot-x', `${Math.round(e.clientX - rect.left)}px`)
      el.style.setProperty('--spot-y', `${Math.round(e.clientY - rect.top)}px`)
    }
    const onEnter = () => {
      el.style.setProperty('--spot-opacity', '1')
    }
    const onLeave = () => {
      el.style.setProperty('--spot-opacity', '0')
    }

    el.__spotlightMove = onMove
    el.__spotlightEnter = onEnter
    el.__spotlightLeave = onLeave

    el.addEventListener('pointermove', onMove, { passive: true })
    el.addEventListener('pointerenter', onEnter, { passive: true })
    el.addEventListener('pointerleave', onLeave, { passive: true })
  },
  unmounted(el) {
    if (el.__spotlightMove) el.removeEventListener('pointermove', el.__spotlightMove)
    if (el.__spotlightEnter) el.removeEventListener('pointerenter', el.__spotlightEnter)
    if (el.__spotlightLeave) el.removeEventListener('pointerleave', el.__spotlightLeave)
  },
}
