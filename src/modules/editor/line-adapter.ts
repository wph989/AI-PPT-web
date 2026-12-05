import { translate } from './messages'
import type {
  DocWriteColor,
  DocWriteConnectorElement,
  DocWritePathGeometry,
  DocWritePoint,
} from '@aippt/protocol/types'
import { canonicalJson, cloneJson } from '@aippt/protocol/json'
import tinycolor from 'tinycolor2'
import type { LinePoint, PPTLineElement } from '../../types/slides'

const fail = (message: string): never => {
  throw new Error(translate('线条适配失败：{value1}', { value1: message }))
}
const same = (a: unknown, b: unknown) => canonicalJson(a ?? null) === canonicalJson(b ?? null)
// 原生属性输入框直接展示数值，单位换算的浮点尾差（如 -1.9999999999999998）不应变成用户看到的长小数；
// 只整理视图值，未编辑字段仍由各适配器保留权威正文，避免刷新产生伪修改。
export const scalarToView = (value: number, scale: number) =>
  Number((value * scale).toPrecision(12))
const markerToView = (marker: DocWriteConnectorElement['content']['startMarker']): LinePoint => {
  if (marker === 'none') return ''
  if (marker === 'triangle') return 'arrow'
  if (marker === 'oval') return 'dot'
  return fail(translate('此端点样式尚无对应的原生线条标记。'))
}
const markerFromView = (marker: LinePoint): DocWriteConnectorElement['content']['startMarker'] => {
  if (marker === '') return 'none'
  if (marker === 'arrow') return 'triangle'
  if (marker === 'dot') return 'oval'
  return fail(translate('线条端点样式无效。'))
}

/** 新建线条沿用同一转换规则，避免新增与编辑生成不同的权威路径。 */
export function newLineElement(
  view: PPTLineElement,
  common: Omit<DocWriteConnectorElement, 'kind' | 'content'>,
  scale: number
): DocWriteConnectorElement {
  if (view.start[0] === view.end[0] && view.start[1] === view.end[1])
    return fail(translate('线条需要两个不同端点。'))
  const base: DocWriteConnectorElement = {
    ...common,
    kind: 'connector',
    content: {
      start: { kind: 'freePoint', point: { x: 0, y: 0 } },
      end: { kind: 'freePoint', point: { x: 1, y: 1 } },
      path: {
        kind: 'path',
        viewBox: { x: 0, y: 0, width: 1, height: 1 },
        commands: [
          { kind: 'move', point: { x: 0, y: 0 } },
          { kind: 'line', point: { x: 1, y: 1 } },
        ],
        fillRule: 'nonzero',
      },
      startMarker: 'none',
      endMarker: 'none',
    },
  }
  return lineFromView(
    base,
    view,
    {
      ...view,
      start: [0, 0],
      end: [-1, -1],
      color: 'transparent',
      width: 0,
      style: 'solid',
      shadow: undefined,
    },
    scale
  )
}

/** 仅映射原生可表达的路径，保留服务器的端点引用和未修改字段。 */
export function lineView(
  element: DocWriteConnectorElement,
  scale: number,
  color: (value: DocWriteColor) => string
): PPTLineElement {
  const { geometry, content, style } = element
  const path = content.path
  if (geometry.rotation || geometry.flipX || geometry.flipY || path.fillRule !== 'nonzero')
    return fail(translate('旋转、翻转或填充规则尚无原生线条映射。'))
  if (style.fill && style.fill.kind !== 'none') return fail(translate('连接线填充尚无原生映射。'))
  if (style.opacity !== undefined && style.opacity !== null && style.opacity !== 1)
    return fail(translate('连接线整体透明度尚无原生映射。'))
  if (
    style.line &&
    (style.line.dash === 'dashDot' || style.line.join !== 'miter' || style.line.cap !== 'butt')
  )
    return fail(translate('连接线描边样式尚无原生映射。'))
  const point = (value: DocWritePoint): [number, number] => [
    (((value.x - path.viewBox.x) * geometry.width) / path.viewBox.width) * scale,
    (((value.y - path.viewBox.y) * geometry.height) / path.viewBox.height) * scale,
  ]
  const first = path.commands[0],
    last = path.commands[path.commands.length - 1]
  if (first?.kind !== 'move' || !last || !('point' in last) || path.commands.length < 2)
    return fail(translate('连接线需要一个起点和可编辑终点。'))
  const view: PPTLineElement = {
    type: 'line',
    id: element.elementId,
    left: geometry.x * scale,
    top: geometry.y * scale,
    start: point(first.point),
    end: point(last.point),
    width: scalarToView(style.line?.width ?? 0, scale),
    color: style.line ? color(style.line.color) : 'transparent',
    style: style.line?.dash === 'dash' ? 'dashed' : style.line?.dash === 'dot' ? 'dotted' : 'solid',
    points: [markerToView(content.startMarker), markerToView(content.endMarker)],
    lock:
      !!element.protection.brandPolicyRef ||
      Object.values(element.protection).some((value) => value === true),
    ...(style.shadow
      ? {
          shadow: {
            h: scalarToView(style.shadow.offset.x, scale),
            v: scalarToView(style.shadow.offset.y, scale),
            blur: scalarToView(style.shadow.blur, scale),
            color: color(style.shadow.color),
          },
        }
      : {}),
  }
  if (path.commands.length === 2) {
    if (last.kind === 'quadratic') view.curve = point(last.control)
    else if (last.kind === 'cubic') view.cubic = [point(last.control1), point(last.control2)]
    else if (last.kind !== 'line') return fail(translate('此连接线段尚无原生控制点映射。'))
  } else if (
    path.commands.length === 3 &&
    path.commands[1].kind === 'line' &&
    last.kind === 'line'
  ) {
    view.broken = point(path.commands[1].point)
  } else if (
    path.commands.length === 4 &&
    path.commands.slice(1).every((command) => command.kind === 'line')
  ) {
    const a = path.commands[1],
      b = path.commands[2]
    if (a.kind !== 'line' || b.kind !== 'line') return fail(translate('折线命令无效。'))
    const p = point(a.point),
      q = point(b.point)
    const near = (x: number, y: number) => Math.abs(x - y) < 1e-8
    if (near(p[0], q[0]) && near(p[1], view.start[1]) && near(q[1], view.end[1])) {
      view.broken2 = [p[0], (p[1] + q[1]) / 2]
      view.broken2Direction = 'horizontal'
    } else if (near(p[1], q[1]) && near(p[0], view.start[0]) && near(q[0], view.end[0])) {
      view.broken2 = [(p[0] + q[0]) / 2, p[1]]
      view.broken2Direction = 'vertical'
    } else return fail(translate('双折线控制点无法完整映射，未简化原路径。'))
  } else return fail(translate('此多段路径尚无完整原生线条映射。'))
  return view
}

export function lineFromView(
  original: DocWriteConnectorElement,
  current: PPTLineElement,
  expected: PPTLineElement,
  scale: number
): DocWriteConnectorElement {
  const known = new Set([
    'id',
    'type',
    'left',
    'top',
    'start',
    'end',
    'width',
    'color',
    'style',
    'points',
    'lock',
    'shadow',
    'broken',
    'broken2',
    'broken2Direction',
    'curve',
    'cubic',
  ])
  if (Object.keys(current).some((key) => !known.has(key)))
    return fail(translate('含尚未映射的线条字段。'))
  if (
    ![
      current.left,
      current.top,
      current.width,
      ...current.start,
      ...current.end,
      ...(current.broken ?? []),
      ...(current.broken2 ?? []),
      ...(current.curve ?? []),
      ...(current.cubic?.flat() ?? []),
    ].every(Number.isFinite) ||
    current.width < 0
  )
    return fail(translate('线条坐标或宽度无效。'))
  if ([current.broken, current.broken2, current.curve, current.cubic].filter(Boolean).length > 1)
    return fail(translate('线条不能同时包含多种控制点。'))
  const result = cloneJson(original)
  const pathState = (value: PPTLineElement) => [
    value.start,
    value.end,
    value.broken ?? null,
    value.broken2 ?? null,
    value.broken2Direction ?? null,
    value.curve ?? null,
    value.cubic ?? null,
  ]
  const changedPath = !same(pathState(current), pathState(expected))
  const moved = current.left !== expected.left || current.top !== expected.top
  if (
    (changedPath || moved) &&
    [original.content.start, original.content.end].some(
      (endpoint) => endpoint.kind === 'elementAnchor'
    )
  )
    return fail(translate('绑定对象的连接线端点必须保留，不能用自由拖动解除绑定。'))
  if (moved) {
    result.geometry.x = current.left / scale
    result.geometry.y = current.top / scale
  }
  if (changedPath) {
    const point = (value: [number, number]): DocWritePoint => ({
      x: value[0] / scale,
      y: value[1] / scale,
    })
    const commands: DocWritePathGeometry['commands'] = [
      { kind: 'move', point: point(current.start) },
    ]
    if (current.broken)
      commands.push(
        { kind: 'line', point: point(current.broken) },
        { kind: 'line', point: point(current.end) }
      )
    else if (current.broken2) {
      const horizontal = current.broken2Direction
        ? current.broken2Direction === 'horizontal'
        : Math.abs(current.end[0] - current.start[0]) >= Math.abs(current.end[1] - current.start[1])
      commands.push(
        {
          kind: 'line',
          point: point(
            horizontal
              ? [current.broken2[0], current.start[1]]
              : [current.start[0], current.broken2[1]]
          ),
        },
        {
          kind: 'line',
          point: point(
            horizontal ? [current.broken2[0], current.end[1]] : [current.end[0], current.broken2[1]]
          ),
        },
        { kind: 'line', point: point(current.end) }
      )
    } else if (current.curve)
      commands.push({ kind: 'quadratic', control: point(current.curve), point: point(current.end) })
    else if (current.cubic)
      commands.push({
        kind: 'cubic',
        control1: point(current.cubic[0]),
        control2: point(current.cubic[1]),
        point: point(current.end),
      })
    else commands.push({ kind: 'line', point: point(current.end) })
    // 原生width是描边粗细，几何尺寸必须由端点计算，水平／竖直线仍保留有效坐标范围。
    result.geometry.width = Math.max(1, Math.abs(current.end[0] - current.start[0])) / scale
    result.geometry.height = Math.max(1, Math.abs(current.end[1] - current.start[1])) / scale
    result.content.path = {
      kind: 'path',
      viewBox: { x: 0, y: 0, width: result.geometry.width, height: result.geometry.height },
      fillRule: 'nonzero',
      commands,
    }
  }
  if (changedPath || moved) {
    result.content.start = {
      kind: 'freePoint',
      point: {
        x: result.geometry.x + current.start[0] / scale,
        y: result.geometry.y + current.start[1] / scale,
      },
    }
    result.content.end = {
      kind: 'freePoint',
      point: {
        x: result.geometry.x + current.end[0] / scale,
        y: result.geometry.y + current.end[1] / scale,
      },
    }
  }
  result.content.startMarker = markerFromView(current.points[0])
  result.content.endMarker = markerFromView(current.points[1])
  if (
    current.color !== expected.color ||
    current.width !== expected.width ||
    current.style !== expected.style
  ) {
    const parsed = tinycolor(current.color)
    if (!parsed.isValid() || !['solid', 'dashed', 'dotted'].includes(current.style))
      return fail(translate('线条颜色或样式无效。'))
    result.style.line = {
      color: { kind: 'srgb', value: parsed.toHexString(), alpha: parsed.getAlpha() },
      width: current.width / scale,
      dash: current.style === 'dashed' ? 'dash' : current.style === 'dotted' ? 'dot' : 'solid',
      cap: 'butt',
      join: 'miter',
    }
  }
  if (!same(current.shadow, expected.shadow)) {
    const shadow = current.shadow
    if (shadow) {
      const parsed = tinycolor(shadow.color)
      if (
        !parsed.isValid() ||
        ![shadow.h, shadow.v, shadow.blur].every(Number.isFinite) ||
        shadow.blur < 0
      )
        return fail(translate('线条阴影无效。'))
      result.style.shadow = {
        color: { kind: 'srgb', value: parsed.toHexString(), alpha: parsed.getAlpha() },
        offset: { x: shadow.h / scale, y: shadow.v / scale },
        blur: shadow.blur / scale,
      }
    } else result.style.shadow = null
  }
  return result
}
