// 路径、稳定身份和保护使用真实协议内核校验，避免仅验证视图字符串。
// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import tinycolor from 'tinycolor2'
import { SVGPathData } from 'svg-pathdata'
import { cloneJson } from '@aippt/protocol/json'
import { applyDocumentChanges } from '@aippt/protocol/operations'
import { diffDocumentModels } from '@aippt/protocol/diff'
import type { PPTLineElement } from '../../types/slides'
import { LINE_LIST } from '../../configs/lines'
import { getLineElementPath, getLineElementControls } from '../../utils/element'
import { draftFixture } from '../../../tests/page-draft-fixture'
import { createPptistIdentityMap, fromPptistDocument, toPptistDocument } from './pptist-adapter'

function fixture() {
  const f = draftFixture()
  const model = cloneJson(f.workspace.documentModel)
  const page = cloneJson(f.envelope.draft.semanticPage)
  page.elements = []
  page.elementOrder = []
  model.pages = [page]
  model.slideOrder = [page.slideId]
  return model
}
const path = (line: PPTLineElement) => new SVGPathData(getLineElementPath(line)).commands
function create(index = 0) {
  const baseline = fixture(),
    view = toPptistDocument(baseline)
  const item = LINE_LIST.flatMap((category) => category.children)[index]
  const line: PPTLineElement = {
    id: 'native-new-line',
    type: 'line',
    left: 100,
    top: 80,
    start: [0, 0],
    end: [240, 140],
    width: 2,
    color: '#4472C4',
    style: item.style,
    points: [...item.points],
    ...(item.isBroken ? { broken: [60, 120] as [number, number] } : {}),
    ...(item.isBroken2 ? { broken2: [80, 60] as [number, number] } : {}),
    ...(item.isCurve ? { curve: [80, 20] as [number, number] } : {}),
    ...(item.isCubic
      ? {
          cubic: [
            [50, 10],
            [180, 160],
          ] as [[number, number], [number, number]],
        }
      : {}),
  }
  view.slides[0].elements.push(line)
  const identities = createPptistIdentityMap()
  const draft = fromPptistDocument(baseline, view, identities)
  const delta = diffDocumentModels(baseline, draft, { completeSlideIds: baseline.slideOrder })
  const saved = applyDocumentChanges(baseline, delta.basis, delta.changes).model
  return { baseline, view, line, identities, draft, delta, saved }
}
describe('原生线条与受控连接线保存', () => {
  it('横向、竖向及斜向切换折线和曲线后保持弯折，描边与阴影经正式内核往返', () => {
    for (const end of [
      [240, 0],
      [0, 140],
      [240, 140],
      [-240, -140],
    ] as [number, number][]) {
      for (const option of [
        { isBroken: true },
        { isBroken2: true },
        { isCurve: true },
        { isCubic: true },
      ]) {
        const f = create(),
          view = toPptistDocument(f.saved)
        const line = view.slides[0].elements[0] as PPTLineElement
        line.end = end
        Object.assign(line, getLineElementControls(line.start, end, option), {
          width: 4,
          color: '#0f766e',
          style: 'dashed',
          points: ['dot', 'arrow'],
          shadow: { h: 3, v: -2, blur: 6, color: '#00000066' },
        })
        const updated = fromPptistDocument(f.saved, view)
        const delta = diffDocumentModels(f.saved, updated, { completeSlideIds: f.saved.slideOrder })
        const confirmed = applyDocumentChanges(f.saved, delta.basis, delta.changes).model
        const reopened = toPptistDocument(confirmed).slides[0].elements[0] as PPTLineElement
        expect(reopened.points).toEqual(['dot', 'arrow'])
        expect(reopened.width).toBe(4)
        expect(reopened.shadow).toMatchObject({ h: 3, v: -2, blur: 6 })
        const connection = confirmed.pages[0].elements[0]
        if (connection.kind !== 'connector') throw new Error('连接线类型丢失')
        const commands = connection.content.path.commands
        const first = commands[0]
        const last = commands.at(-1)!
        if (!('point' in first) || !('point' in last)) throw new Error('端点丢失')
        const a = first.point,
          b = last.point
        const controls = commands.flatMap((command) =>
          command.kind === 'quadratic'
            ? [command.control]
            : command.kind === 'cubic'
              ? [command.control1, command.control2]
              : 'point' in command
                ? [command.point]
                : []
        )
        // 至少一个控制点不共线；仅检查曲线命令存在无法发现视觉退化为直线的问题。
        expect(
          controls.some((p) => Math.abs((p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x)) > 1)
        ).toBe(true)
        expect(fromPptistDocument(confirmed, toPptistDocument(confirmed))).toEqual(confirmed)
      }
    }
  })
  it('九种线条保存复开保留命令、端点、描边、控制点与稳定身份', () => {
    for (let index = 0; index < 9; index++) {
      const f = create(index),
        reopened = toPptistDocument(f.saved).slides[0].elements[0]
      if (reopened.type !== 'line') throw new Error('原生线条类型丢失')
      // 页面point与原生像素换算允许浮点尾差，命令种类、数量和每个坐标分别核对。
      const actual = path(reopened),
        expected = path(f.line)
      expect(actual).toHaveLength(expected.length)
      actual.forEach((command, i) => {
        for (const [key, value] of Object.entries(command)) {
          const before = Object.entries(expected[i]).find(([name]) => name === key)?.[1]
          if (typeof value === 'number' && key !== 'type')
            expect(value).toBeCloseTo(before as number, 9)
          else expect(value).toBe(before)
        }
      })
      expect(reopened.points).toEqual(f.line.points)
      expect(reopened.width).toBeCloseTo(f.line.width, 9)
      expect(tinycolor(reopened.color).toHexString()).toBe(tinycolor(f.line.color).toHexString())
      expect(fromPptistDocument(f.saved, toPptistDocument(f.saved))).toEqual(f.saved)
      expect(fromPptistDocument(f.baseline, f.view, f.identities).pages[0].elementOrder).toEqual(
        f.draft.pages[0].elementOrder
      )
    }
  })
  it('移动和控制点调整保持原端点及内容，几何锁定拒绝改路径', () => {
    const f = create(7),
      view = toPptistDocument(f.saved)
    const line = view.slides[0].elements[0]
    if (line.type !== 'line') throw new Error('曲线类型错误')
    line.left += 20
    line.curve = [100, 80]
    const updated = fromPptistDocument(f.saved, view)
    const delta = diffDocumentModels(f.saved, updated, { completeSlideIds: f.saved.slideOrder })
    const confirmed = applyDocumentChanges(f.saved, delta.basis, delta.changes).model
    const reopened = toPptistDocument(confirmed).slides[0].elements[0]
    if (reopened.type !== 'line') throw new Error('曲线类型丢失')
    expect(reopened.left).toBeCloseTo(line.left, 9)
    expect(reopened.curve).toEqual(line.curve)
    const locked = cloneJson(f.saved)
    locked.pages[0].elements[0].protection.geometry = true
    expect(() => applyDocumentChanges(locked, delta.basis, delta.changes)).toThrow('锁定')
  })
  it('端点标记修改遵循样式保护，未知标记及带锚点移动不会静默解除语义', () => {
    const f = create(),
      view = toPptistDocument(f.saved)
    const line = view.slides[0].elements[0]
    if (line.type !== 'line') throw new Error('线条类型错误')
    line.points[1] = 'arrow'
    const updated = fromPptistDocument(f.saved, view)
    const delta = diffDocumentModels(f.saved, updated, { completeSlideIds: f.saved.slideOrder })
    const locked = cloneJson(f.saved)
    locked.pages[0].elements[0].protection.style = true
    expect(() => applyDocumentChanges(locked, delta.basis, delta.changes)).toThrow('锁定')
    const unsupported = cloneJson(f.saved).pages[0].elements[0]
    if (unsupported.kind !== 'connector') throw new Error('连接线类型错误')
    unsupported.content.endMarker = 'stealth'
    const model = cloneJson(f.saved)
    model.pages[0].elements[0] = unsupported
    expect(() => toPptistDocument(model)).toThrow('端点样式')
    const anchored = cloneJson(f.saved)
    const target = cloneJson(draftFixture().envelope.draft.semanticPage.elements[0])
    anchored.pages[0].elements.push(target)
    anchored.pages[0].elementOrder.push(target.elementId)
    const connection = anchored.pages[0].elements[0]
    if (connection.kind !== 'connector') throw new Error('连接线类型错误')
    connection.content.start = {
      kind: 'elementAnchor',
      elementId: target.elementId,
      anchor: { x: 0.5, y: 0.5 },
    }
    const moved = toPptistDocument(anchored)
    moved.slides[0].elements[0].left += 10
    expect(() => fromPptistDocument(anchored, moved)).toThrow('不能用自由拖动解除绑定')
  })
})
