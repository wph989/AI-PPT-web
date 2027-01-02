import { expect, it } from 'vitest'
import { draftFixture } from '../../../tests/page-draft-fixture'
import { proposalSlides } from './proposal-slides'

function fixture() {
  const { workspace, envelope } = draftFixture()
  const a = envelope.draft.semanticPage
  const b = { ...a, slideId: crypto.randomUUID() }
  const source = { ...workspace.documentModel, pages: [a, b], slideOrder: [a.slideId, b.slideId] }
  const base = { candidateSha256: 'a'.repeat(64), environment: envelope.draft.environment }
  return { source, base, a, b }
}

it('纯删页用提案中的删除原页，标明原页码和删除后页数，不修改源数据', () => {
  const { source, base, b } = fixture()
  const page = { ...b, notes: '被删除页的备注' }
  const display = proposalSlides(
    source,
    {
      ...base,
      pages: [],
      structure: {
        beforeSlideOrder: source.slideOrder,
        afterSlideOrder: source.slideOrder.slice(0, 1),
        removedPages: [{ baselineSha256: 'b'.repeat(64), page }],
      },
    },
    false
  )
  expect(display.pages).toMatchObject([{ id: b.slideId, label: '将删除 · 第 2 页', removed: true }])
  expect(display.source.pages[1]).toBe(page)
  expect(source.pages[1]).toBe(b)
  expect(display.total).toBe(1)
})

it('重排按修改后页序逐页预览，注明新旧页码，候选环境独立', () => {
  const { source, base, a, b } = fixture()
  const order = [b.slideId, a.slideId]
  const preview = proposalSlides(
    source,
    {
      ...base,
      environment: { ...base.environment, pageSize: { width: 720, height: 540 } },
      pages: [b, a].map((page) => ({ baselineSha256: 'b'.repeat(64), page })),
      structure: { beforeSlideOrder: source.slideOrder, afterSlideOrder: order, removedPages: [] },
    },
    false
  )
  expect(preview.pages.map((p) => p.label)).toEqual(['第 2 页 → 第 1 页', '第 1 页 → 第 2 页'])
  expect(preview.candidate.slideOrder).toEqual(order)
  expect(preview.source.slideOrder).toEqual([a.slideId, b.slideId])
  expect(preview.candidate.pageSize.width).toBe(720)
  expect(preview.candidate).not.toHaveProperty('environmentHash')
})
