// 形状内文字和受控适配依赖真实DOM解析，不能用纯字符串夹具代替浏览器语义。
// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { SVGPathData } from 'svg-pathdata'
import tinycolor from 'tinycolor2'
import { cloneJson } from '@aippt/protocol/json'
import { applyDocumentChanges } from '@aippt/protocol/operations'
import { diffDocumentModels } from '@aippt/protocol/diff'
import { SHAPE_LIST, SHAPE_PATH_FORMULAS, type ShapePoolItem } from '../../configs/shapes'
import type { PPTShapeElement } from '../../types/slides'
import { draftFixture } from '../../../tests/page-draft-fixture'
import { createPptistIdentityMap, fromPptistDocument, toPptistDocument } from './pptist-adapter'

function fixture() {
  const { workspace, envelope } = draftFixture()
  const model = workspace.documentModel
  const page = cloneJson(envelope.draft.semanticPage)
  page.elements = []
  page.elementOrder = []
  model.pages = [page]
  model.slideOrder = [page.slideId]
  return model
}

function nativeShape(item: ShapePoolItem): PPTShapeElement {
  const element: PPTShapeElement = {
    type: 'shape',
    id: 'native-library-shape',
    left: 100,
    top: 80,
    width: 240,
    height: 140,
    rotate: 0,
    fill: '#4472C4',
    fixedRatio: false,
    path: item.path,
    viewBox: [...item.viewBox],
    ...(item.special ? { special: true } : {}),
  }
  if (item.pathFormula) {
    const formula = SHAPE_PATH_FORMULAS[item.pathFormula]
    element.pathFormula = item.pathFormula
    element.viewBox = [element.width, element.height]
    element.path = formula.formula(element.width, element.height, formula.defaultValue)
    if (formula.editable) element.keypoints = [...formula.defaultValue!]
  }
  return element
}

function canonicalPath(path: string) {
  return new SVGPathData(path).toAbs().normalizeHVZ(false, true, true).normalizeST().encode()
}

describe('原生形状库的受控保存', () => {
  it('手绘和自定义路径的各类命令、开闭状态及透明描边保存复开保持', () => {
    for (const path of [
      'm 0 0 h 120 v 80 l 40 -30 q 20 10 40 30 c 10 20 30 40 60 50 a 30 20 15 1 0 80 60',
      'M 0 0 L 180 0',
      'M 0 0 L 0 180',
      'M 0 0 L 120 20 L 180 160 Z',
    ]) {
      const baseline = fixture(),
        view = toPptistDocument(baseline)
      const closed = /z$/i.test(path)
      const shape: PPTShapeElement = {
        type: 'shape',
        id: 'native-drawn-path',
        left: 100,
        top: 80,
        width: 200,
        height: 180,
        rotate: 0,
        fixedRatio: false,
        path,
        viewBox: [400, 400],
        fill: closed ? '#4472C4' : 'rgba(0, 0, 0, 0)',
        ...(closed ? {} : { outline: { width: 2, color: '#4472C4', style: 'solid' as const } }),
      }
      view.slides[0].elements.push(shape)
      const identities = createPptistIdentityMap()
      const draft = fromPptistDocument(baseline, view, identities)
      const delta = diffDocumentModels(baseline, draft, { completeSlideIds: baseline.slideOrder })
      const saved = applyDocumentChanges(baseline, delta.basis, delta.changes).model
      const reopened = toPptistDocument(saved).slides[0].elements[0]
      if (reopened.type !== 'shape') throw new Error('手绘对象类型丢失')
      expect(canonicalPath(reopened.path)).toBe(canonicalPath(path))
      if (shape.outline) {
        expect(reopened.outline?.width).toBeCloseTo(shape.outline.width, 9)
        expect(tinycolor(reopened.outline?.color).toHexString()).toBe(
          tinycolor(shape.outline.color).toHexString()
        )
        expect(reopened.outline?.style).toBe(shape.outline.style)
      } else expect(reopened.outline?.width ?? 0).toBe(0)
      expect(reopened.pathFormula).toBeUndefined()
      expect(fromPptistDocument(saved, toPptistDocument(saved))).toEqual(saved)
      expect(fromPptistDocument(baseline, view, identities).pages[0].elementOrder).toEqual(
        draft.pages[0].elementOrder
      )
    }
  })

  it('全库形状可以创建保存复开，路径和原生参数调节能力保持', () => {
    const failures: string[] = []
    for (const category of SHAPE_LIST)
      for (const [index, item] of category.children.entries()) {
        try {
          const baseline = fixture(),
            view = toPptistDocument(baseline)
          const original = nativeShape(item)
          view.slides[0].elements.push(original)
          const normalized = fromPptistDocument(baseline, view, createPptistIdentityMap())
          const delta = diffDocumentModels(baseline, normalized, {
            completeSlideIds: baseline.slideOrder,
          })
          const saved = applyDocumentChanges(baseline, delta.basis, delta.changes).model
          const reopened = toPptistDocument(saved).slides[0].elements[0]
          expect(reopened.type).toBe('shape')
          if (reopened.type !== 'shape') throw new Error('原生形状身份丢失')
          expect(canonicalPath(reopened.path)).toBe(canonicalPath(original.path))
          expect(reopened.viewBox).toEqual(original.viewBox)
          expect(reopened.pathFormula).toBe(original.pathFormula)
          expect(reopened.keypoints).toEqual(original.keypoints)
          expect(fromPptistDocument(saved, toPptistDocument(saved))).toEqual(saved)
        } catch (error) {
          failures.push(
            `${category.type}[${index}]: ${error instanceof Error ? error.message : String(error)}`
          )
        }
      }
    expect(failures).toEqual([])
  })

  it('圆角调整保存后仍可继续调节，几何锁定拒绝修改参数及路径', () => {
    const item = SHAPE_LIST[0].children[1]
    const baseline = fixture(),
      view = toPptistDocument(baseline)
    view.slides[0].elements.push(nativeShape(item))
    const created = fromPptistDocument(baseline, view, createPptistIdentityMap())
    const creation = diffDocumentModels(baseline, created, {
      completeSlideIds: baseline.slideOrder,
    })
    const saved = applyDocumentChanges(baseline, creation.basis, creation.changes).model
    const edited = toPptistDocument(saved),
      shape = edited.slides[0].elements[0]
    if (shape.type !== 'shape' || !shape.pathFormula) throw new Error('圆角调节能力未恢复')
    shape.keypoints = [0.35]
    shape.path = SHAPE_PATH_FORMULAS[shape.pathFormula].formula(
      shape.width,
      shape.height,
      shape.keypoints
    )
    const changed = fromPptistDocument(saved, edited)
    const delta = diffDocumentModels(saved, changed, { completeSlideIds: saved.slideOrder })
    const confirmed = applyDocumentChanges(saved, delta.basis, delta.changes).model
    const reopened = toPptistDocument(confirmed).slides[0].elements[0]
    expect(reopened.type === 'shape' && reopened.keypoints).toEqual([0.35])
    const locked = cloneJson(saved)
    locked.pages[0].elements[0].protection.geometry = true
    const lockedEdit = cloneJson(changed)
    lockedEdit.pages[0].elements[0].protection.geometry = true
    // diff预演和服务端执行都要拒绝，避免在送出补丁前误解锁或修改原文稿。
    expect(() =>
      diffDocumentModels(locked, lockedEdit, {
        completeSlideIds: locked.slideOrder,
      })
    ).toThrow('锁定')
    expect(() => applyDocumentChanges(locked, delta.basis, delta.changes)).toThrow('锁定')
  })

  it('过期或篡改的预设名称、参数、路径拒绝打开和保存', () => {
    const baseline = fixture(),
      view = toPptistDocument(baseline)
    view.slides[0].elements.push(nativeShape(SHAPE_LIST[0].children[1]))
    const created = fromPptistDocument(baseline, view, createPptistIdentityMap())
    for (const mutate of [
      (preset: { name: string }) => {
        preset.name = '__proto__'
      },
      (preset: { name: string }) => {
        preset.name = 'toString'
      },
      (preset: { adjustments: { name: string; value: number }[] }) => {
        preset.adjustments[0].name = 'adj1'
      },
      (preset: { adjustments: { name: string; value: number }[] }) => {
        preset.adjustments[0].value = 0.7
      },
      (preset: { adjustments: { name: string; value: number }[] }) => {
        preset.adjustments = []
      },
      (preset: { adjustments: { name: string; value: number }[] }) => {
        preset.adjustments[0].value = 0.3
      },
    ]) {
      const corrupted = cloneJson(created),
        shape = corrupted.pages[0].elements[0]
      if (
        shape.kind !== 'shape' ||
        shape.content.geometrySource.kind !== 'path' ||
        !shape.content.geometrySource.preset
      )
        throw new Error('缺少参数化形状夹具')
      mutate(shape.content.geometrySource.preset)
      expect(() => toPptistDocument(corrupted)).toThrow()
      expect(corrupted.pages[0].elements[0].elementId).toBe(created.pages[0].elements[0].elementId)
    }
    const edit = toPptistDocument(created),
      shape = edit.slides[0].elements[0]
    if (shape.type !== 'shape') throw new Error('缺少形状夹具')
    shape.keypoints = [Number.NaN]
    expect(() => fromPptistDocument(created, edit)).toThrow('有效范围')
    shape.keypoints = [0.3]
    expect(() => fromPptistDocument(created, edit)).toThrow('路径不一致')
  })
})
