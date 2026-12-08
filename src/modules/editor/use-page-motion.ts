import { nextTick, onBeforeUnmount, watch } from 'vue'
import type { Slide } from '@/types/slides'
import type { EditorDocument } from './use-editor-document'
import { enterDeckCanvas } from '../ui/deck-entry-motion'

/** 只消费已换入的权威页面，动画不参与采用、保存或当前页选择。 */
export function usePageMotion(doc: EditorDocument, deckId: string) {
  let previous = new Map<string, { rect?: DOMRect; content: string }>()
  let pending = false
  let active = true
  const animations = new Set<Animation>()
  const track = (animation?: Animation) => {
    if (!animation) return
    animations.add(animation)
    void animation.finished.catch(() => {}).finally(() => animations.delete(animation))
  }
  const remember = (slides: Slide[]) =>
    new Map(
      slides.map((slide) => [
        slide.id,
        {
          rect: document
            .querySelector<HTMLElement>(
              `.thumbnail-container[data-slide-id="${CSS.escape(slide.id)}"]`
            )
            ?.getBoundingClientRect(),
          content: JSON.stringify(slide),
        },
      ])
    )

  watch(
    () => doc.viewEpoch,
    () => {
      pending = true
    },
    { flush: 'sync' }
  )

  async function ready() {
    await nextTick()
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    if (!active || !doc.eligible() || !doc.view) return
    const slides = doc.view.slides
    const current = remember(slides)
    const canvas = document.querySelector<HTMLElement>('.editor-workspace .viewport-wrapper')
    const currentId = document.querySelector<HTMLElement>(
      '.thumbnail-container:has(.thumbnail-item.active)'
    )?.dataset.slideId
    track(enterDeckCanvas(deckId, currentId ?? '', canvas))
    const allowMovement = !matchMedia('(prefers-reduced-motion: reduce)').matches
    if (pending && previous.size) {
      for (const [id, page] of current) {
        const node = document.querySelector<HTMLElement>(
          `.thumbnail-container[data-slide-id="${CSS.escape(id)}"]`
        )
        if (!node || !page.rect || page.rect.bottom < 0 || page.rect.top > innerHeight) continue
        const old = previous.get(id)
        if (!old && allowMovement) {
          track(
            node.animate(
              [
                { opacity: 0, translate: '0 6px' },
                { opacity: 1, translate: '0 0' },
              ],
              { duration: 180, easing: 'ease-out' }
            )
          )
        } else if (old?.rect && old.rect.top !== page.rect.top && allowMovement) {
          track(
            node.animate(
              [{ translate: `0 ${old.rect.top - page.rect.top}px` }, { translate: '0 0' }],
              { duration: 220, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' }
            )
          )
        }
        if (old && old.content !== page.content) {
          track(
            node.animate(
              [{ backgroundColor: 'var(--status-brand-bg)' }, { backgroundColor: 'transparent' }],
              { duration: 600 }
            )
          )
          if (id === currentId && canvas)
            track(
              canvas.animate(
                [{ outline: '2px solid var(--primary)' }, { outline: '2px solid transparent' }],
                { duration: 600 }
              )
            )
        }
      }
    }
    previous = current
    pending = false
  }
  // 页面重建前读取一次旧布局；平时拖动和逐字输入不执行几何测量。
  watch(
    () => doc.view,
    (_, old) => {
      if (old) previous = remember(old.slides)
    },
    { flush: 'pre' }
  )
  onBeforeUnmount(() => {
    active = false
    animations.forEach((animation) => animation.cancel())
  })
  return { ready }
}
