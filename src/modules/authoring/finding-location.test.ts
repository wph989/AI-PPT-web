import { describe, expect, it } from 'vitest'
import type { Finding } from '@aippt/protocol/types'
import { draftFixture, draftIds } from '../../../tests/page-draft-fixture'
import { findingLocation, firstFindingTarget } from './finding-location'

describe('内容检查定位门禁', () => {
  const { workspace, envelope } = draftFixture()
  const model = workspace.documentModel
  model.pages = [envelope.draft.semanticPage]
  model.slideOrder = [envelope.draft.slideId]
  const finding = {
    inputVersionId: draftIds.task,
    basis: { contentRevision: model.contentRevision, elementRevisions: [] },
    target: { scope: 'object', pageIds: [draftIds.slide], objectIds: [draftIds.shape] },
  } as Finding
  it('有效页面和对象可定位，输入模型保持不变', () => {
    const before = JSON.stringify(model)
    expect(findingLocation(finding, model, draftIds.task)).toEqual({
      label: '第 1 页 · 1 个对象',
      available: true,
    })
    expect(JSON.stringify(model)).toBe(before)
  })
  it('多页检查只选择首个页面的对象', () => {
    const otherPage = structuredClone(model.pages[0])
    otherPage.slideId = draftIds.task
    otherPage.elements[0].elementId = draftIds.step
    otherPage.elementOrder = [draftIds.step]
    const multi = {
      ...model,
      pages: [...model.pages, otherPage],
      slideOrder: [...model.slideOrder, otherPage.slideId],
    }
    const result = {
      ...finding,
      target: {
        ...finding.target,
        pageIds: multi.slideOrder,
        objectIds: [draftIds.shape, draftIds.step],
      },
    }
    expect(firstFindingTarget(result, multi)).toEqual({
      pageId: draftIds.slide,
      objectIds: [draftIds.shape],
    })
  })
  it('旧版本、修订已变、整稿及丢失对象不能直接套用目标', () => {
    expect(findingLocation(finding, model, 'other').available).toBe(false)
    expect(
      findingLocation(
        finding,
        { ...model, contentRevision: model.contentRevision + 1 },
        draftIds.task
      ).available
    ).toBe(false)
    expect(
      findingLocation({ ...finding, target: { scope: 'deck' } }, model, draftIds.task).label
    ).toBe('整份文稿')
    expect(
      findingLocation(
        { ...finding, target: { ...finding.target, objectIds: ['missing'] } },
        model,
        draftIds.task
      ).label
    ).toContain('目标已变化')
    expect(findingLocation(finding, model, draftIds.task, true).available).toBe(false)
  })
})
