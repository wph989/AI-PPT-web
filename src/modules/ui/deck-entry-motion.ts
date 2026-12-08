let pending: { deckId: string; slideId: string; rect: DOMRect; capturedAt: number } | undefined

/** 仅记录真实封面的几何信息，导航和资源释放不持有额外正文副本。 */
export function rememberDeckCover(deckId: string) {
  pending = undefined
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const cover = [...document.querySelectorAll<HTMLElement>('.deck-card[data-deck-id]')]
    .find((element) => element.dataset.deckId === deckId)
    ?.querySelector<HTMLElement>('.deck-cover-preview[data-cover-slide-id]')
  const page = cover?.querySelector<HTMLElement>('.proposal-canvas')
  if (!cover?.dataset.coverSlideId || !page) return
  const rect = page.getBoundingClientRect()
  if (rect.width && rect.height && rect.bottom > 0 && rect.top < innerHeight)
    pending = { deckId, slideId: cover.dataset.coverSlideId, rect, capturedAt: performance.now() }
}

/** 同一页的真实画布就绪后连接封面位置，冷加载和不同页直接显示正常画布。 */
export function enterDeckCanvas(deckId: string, slideId: string, canvas?: HTMLElement | null) {
  const entry = pending
  pending = undefined
  if (
    !entry ||
    entry.deckId !== deckId ||
    entry.slideId !== slideId ||
    !canvas ||
    performance.now() - entry.capturedAt > 1500 ||
    matchMedia('(prefers-reduced-motion: reduce)').matches
  )
    return
  const target = canvas.getBoundingClientRect()
  if (!target.width || !target.height) return
  const scale = entry.rect.width / target.width
  // 比例不同表示封面和当前投影已变化，不能用缩放制造错误的画面衔接。
  if (Math.abs(entry.rect.width / entry.rect.height - target.width / target.height) > 0.02) return
  // 只移动短暂的视觉副本，真实画布保持最终坐标，入场期间点击和拖动也不会错位。
  const snapshot = canvas.cloneNode(true) as HTMLElement
  snapshot.className = 'studio-entry-snapshot'
  snapshot.inert = true
  snapshot.setAttribute('aria-hidden', 'true')
  for (const element of [snapshot, ...snapshot.querySelectorAll<HTMLElement>('[id]')])
    element.removeAttribute('id')
  snapshot
    .querySelectorAll('[contenteditable]')
    .forEach((element) => element.removeAttribute('contenteditable'))
  snapshot.style.cssText = `position:fixed;left:${target.left}px;top:${target.top}px;width:${target.width}px;height:${target.height}px;z-index:40;pointer-events:none;overflow:hidden;background:var(--card);box-shadow:var(--shadow-paper);`
  const originalCanvases = canvas.querySelectorAll('canvas')
  snapshot.querySelectorAll('canvas').forEach((copy, index) => {
    const source = originalCanvases[index]
    if (source?.width && source.height) copy.getContext('2d')?.drawImage(source, 0, 0)
  })
  document.body.append(snapshot)
  const animation = snapshot.animate(
    [
      {
        transform: `translate(${entry.rect.left - target.left}px, ${entry.rect.top - target.top}px) scale(${scale})`,
        opacity: 0.6,
        transformOrigin: '0 0',
      },
      { transform: 'none', opacity: 0, transformOrigin: '0 0' },
    ],
    { duration: 260, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' }
  )
  const interrupt = () => animation.cancel()
  window.addEventListener('pointerdown', interrupt, { once: true, capture: true })
  void animation.finished
    .catch(() => {})
    .finally(() => {
      snapshot.remove()
      window.removeEventListener('pointerdown', interrupt, { capture: true })
    })
  return animation
}
