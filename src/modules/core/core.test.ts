import { describe, expect, it, vi } from 'vitest'
import { canLeaveRoute, registerBeforeLeave, restoreRouteScroll, saveRouteScroll } from './router'

describe('core/router', () => {
  it('拦截并按序执行离开前守卫，支持取消注册', async () => {
    const first = vi.fn().mockResolvedValue(true)
    const second = vi.fn().mockResolvedValue(false)
    const offFirst = registerBeforeLeave(first)
    const offSecond = registerBeforeLeave(second)

    const target = { view: 'library' as const, deckId: null }
    const origin = { view: 'authoring' as const, deckId: 'deck-1' }

    expect(await canLeaveRoute(target, origin)).toBe(false)
    expect(first).toHaveBeenCalledTimes(1)
    expect(second).toHaveBeenCalledTimes(1)

    offSecond()
    expect(await canLeaveRoute(target, origin)).toBe(true)
    offFirst()
  })

  it('首页跨文稿恢复原位置，创作页按文稿独立恢复', () => {
    const scrollTo = vi.fn()
    vi.stubGlobal('window', {
      scrollY: 320,
      scrollTo,
      requestAnimationFrame: (cb: FrameRequestCallback) => {
        cb(0)
        return 1
      },
    })

    saveRouteScroll({ view: 'home', deckId: 'deck-a' })
    saveRouteScroll({ view: 'authoring', deckId: 'deck-a' })
    restoreRouteScroll({ view: 'authoring', deckId: 'deck-b' })
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'auto' })
    restoreRouteScroll({ view: 'home', deckId: 'deck-b' })
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 320, behavior: 'auto' })

    vi.unstubAllGlobals()
  })
})
