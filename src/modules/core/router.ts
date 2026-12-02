import { readLocation, views, writeLocation, type View } from '../shared/page-location'

export { readLocation, views, writeLocation }
export type { View }

export interface RouteTarget {
  view: View
  deckId: string | null
}

export type BeforeLeaveGuard = (to: RouteTarget, from: RouteTarget) => boolean | Promise<boolean>

const guards = new Set<BeforeLeaveGuard>()
const scrollPositions = new Map<string, number>()

function locationKey(location: RouteTarget) {
  // 只有创作页的地址包含文稿 ID，其他页面共享各自的滚动位置。
  return location.view === 'authoring' && location.deckId
    ? `authoring:${location.deckId}`
    : location.view
}

/** 注册离开前拦截器（如编辑器/表单未保存确认），返回取消注册函数。 */
export function registerBeforeLeave(guard: BeforeLeaveGuard) {
  guards.add(guard)
  return () => {
    guards.delete(guard)
  }
}

/** 依次执行离开前守卫；任一守卫返回 false 则取消本次路由跳转。 */
export async function canLeaveRoute(to: RouteTarget, from: RouteTarget): Promise<boolean> {
  for (const guard of guards) {
    const allowed = await guard(to, from)
    if (!allowed) return false
  }
  return true
}

/** 记录并恢复按视图键索引的滚动位置，支持浏览历史回退时的位置还原。 */
export function saveRouteScroll(location: RouteTarget) {
  if (typeof window === 'undefined') return
  scrollPositions.set(locationKey(location), window.scrollY)
}

export function restoreRouteScroll(location: RouteTarget) {
  if (typeof window === 'undefined') return
  const y = scrollPositions.get(locationKey(location)) ?? 0
  window.requestAnimationFrame(() => {
    window.scrollTo({ top: y, behavior: 'auto' })
  })
}
