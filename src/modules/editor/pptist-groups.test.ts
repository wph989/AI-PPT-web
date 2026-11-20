// 组合保存必须同时经过原生视图、稳定模型差异和公开操作内核，不能仅检验groupId赋值。
// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { cloneJson } from '@aippt/protocol/json'
import { applyDocumentChanges } from '@aippt/protocol/operations'
import { diffDocumentModels } from '@aippt/protocol/diff'
import { indexElements } from '@aippt/protocol/model'
import { draftFixture } from '../../../tests/page-draft-fixture'
import { createPptistIdentityMap, fromPptistDocument, toPptistDocument } from './pptist-adapter'

function fixture() {
  const { workspace, envelope } = draftFixture()
  const model = cloneJson(workspace.documentModel)
  model.pages = [cloneJson(envelope.draft.semanticPage)]
  model.slideOrder = [model.pages[0].slideId]
  const other = cloneJson(model.pages[0].elements[0])
  other.elementId = crypto.randomUUID()
  other.geometry.x += 240
  model.pages[0].elements.push(other)
  model.pages[0].elementOrder.push(other.elementId)
  return model
}
function save(
  model: ReturnType<typeof fixture>,
  view: ReturnType<typeof toPptistDocument>,
  identities = createPptistIdentityMap()
) {
  const edited = fromPptistDocument(model, view, identities)
  const delta = diffDocumentModels(model, edited, { completeSlideIds: model.slideOrder })
  return { ...delta, model: applyDocumentChanges(model, delta.basis, delta.changes).model }
}

it('原生普通组合保存复开保留成员身份、正文、几何和层级，取消组合恢复顶层', () => {
  const model = fixture(),
    view = toPptistDocument(model),
    members = view.slides[0].elements
  expect(members.length).toBeGreaterThanOrEqual(2)
  const original = cloneJson(members)
  for (const element of members) element.groupId = 'nativeGroup'
  const identities = createPptistIdentityMap(),
    grouped = save(model, view, identities)
  expect(grouped.changes.map((change) => change.kind)).toEqual(['groupElements'])
  const group = grouped.model.pages[0].elements[0]
  expect(group.kind).toBe('group')
  const reopened = toPptistDocument(grouped.model)
  expect(
    reopened.slides[0].elements.map((element) => {
      const plain = { ...element }
      delete plain.groupId
      return plain
    })
  ).toEqual(original)
  expect(fromPptistDocument(grouped.model, reopened, identities)).toEqual(grouped.model)
  for (const element of reopened.slides[0].elements) delete element.groupId
  const ungrouped = save(grouped.model, reopened, identities)
  expect(ungrouped.changes.map((change) => change.kind)).toEqual(['ungroupElement'])
  expect(toPptistDocument(ungrouped.model).slides[0].elements).toEqual(original)
})

it('组合内旋转、移动和锁定经过受控补丁，成员稳定映射不会重新分配', () => {
  const original = fixture(),
    identities = createPptistIdentityMap(),
    view = toPptistDocument(original)
  for (const element of view.slides[0].elements) element.groupId = 'nativeGroup'
  const grouped = save(original, view, identities).model,
    moved = toPptistDocument(grouped)
  for (const element of moved.slides[0].elements) {
    element.left += 24
    element.rotate += 15
  }
  const changed = save(grouped, moved, identities)
  expect(changed.changes.every((change) => change.kind === 'transformElements')).toBe(true)
  expect(toPptistDocument(changed.model).slides[0].elements).toEqual(moved.slides[0].elements)
  const lockedView = toPptistDocument(changed.model)
  for (const element of lockedView.slides[0].elements) element.lock = true
  const locked = save(changed.model, lockedView, identities).model
  for (const element of indexElements(locked).values())
    if (element.element.kind !== 'group') expect(element.element.protection.geometry).toBe(true)
  const ungroup = toPptistDocument(locked)
  for (const element of ungroup.slides[0].elements) delete element.groupId
  expect(() => save(locked, ungroup, identities)).toThrow('锁定')
})

it('新建对象和组合在同一批保存时先创建再组合，失败不改原稿', () => {
  const model = fixture(),
    view = toPptistDocument(model),
    original = cloneJson(model)
  const element = cloneJson(view.slides[0].elements[0])
  element.id = 'newMember'
  view.slides[0].elements.push(element)
  for (const member of view.slides[0].elements) member.groupId = 'newGroup'
  const result = save(model, view)
  expect(result.changes.slice(0, 2).map((change) => change.kind)).toEqual([
    'createElements',
    'groupElements',
  ])
  expect(toPptistDocument(result.model).slides[0].elements.map((element) => element.width)).toEqual(
    view.slides[0].elements.map((element) => element.width)
  )
  expect(indexElements(result.model).size).toBe(indexElements(model).size + 2)
  expect(model).toEqual(original)
})

it('解锁后立即取消组合、重新组合和合并已有组合无需等待中间保存', () => {
  const model = fixture(),
    identities = createPptistIdentityMap(),
    view = toPptistDocument(model)
  for (const member of view.slides[0].elements) member.groupId = 'firstGroup'
  const grouped = save(model, view, identities).model
  const lockView = toPptistDocument(grouped)
  for (const member of lockView.slides[0].elements) member.lock = true
  const locked = save(grouped, lockView, identities).model
  const unlocked = toPptistDocument(locked)
  for (const member of unlocked.slides[0].elements) {
    member.lock = false
    delete member.groupId
  }
  const ungrouped = save(locked, unlocked, identities)
  expect(ungrouped.changes[0].kind).toBe('setProtection')
  expect(ungrouped.changes.some((change) => change.kind === 'ungroupElement')).toBe(true)
  const mergedView = toPptistDocument(grouped)
  for (const member of mergedView.slides[0].elements) member.groupId = 'mergedGroup'
  const merged = save(grouped, mergedView, identities)
  expect(merged.changes.map((change) => change.kind)).toEqual(['ungroupElement', 'groupElements'])
  expect(merged.model.pages[0].elements[0].elementId).not.toBe(
    grouped.pages[0].elements[0].elementId
  )
})
