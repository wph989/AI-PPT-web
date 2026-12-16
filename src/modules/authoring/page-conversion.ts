import { translate } from './messages'
import type {
  DocWriteColor,
  DocWriteFontReference,
  DocWritePathCommand,
  DocWriteRunStyle,
  DocWriteShapeContent,
  DocWriteTextElement,
  DocumentPage,
  DocumentModel,
  GeneratedPageDraft,
  PageConversionIssue,
} from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'
import { SVGPathData } from 'svg-pathdata'
import tinycolor from 'tinycolor2'
import { toPptistDocument } from '../editor/pptist-adapter'
import type { Slide } from '@/types/slides'

export const pageAdapterVersion = 'aippt.svg-browser.v1'
export const pageRendererVersion = 'pptist-82ecf100'

export class PageConversionError extends Error {
  constructor(readonly issues: PageConversionIssue[]) {
    super(issues[0]?.message ?? translate('页面转换失败'))
  }
}
function reject(
  code: PageConversionIssue['code'],
  field: string,
  message: string,
  key: string | null = null
): never {
  throw new PageConversionError([{ code, localKey: key, field, message }])
}
type Matrix = [number, number, number, number, number, number]
const identity: Matrix = [1, 0, 0, 1, 0, 0]
function multiply(a: Matrix, b: Matrix): Matrix {
  return [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ]
}
const close = (a: number, b: number) =>
  Math.abs(a - b) <= 1e-8 * Math.max(1, Math.abs(a), Math.abs(b))
function hasOriginRef(element: { originRef: unknown }): boolean {
  const source = element.originRef
  return (
    source !== null &&
    typeof source === 'object' &&
    Object.values(source).some((value) => value !== null && value !== undefined)
  )
}
function numbers(value: string, field: string, key: string | null): number[] {
  const parts = value
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean)
  if (
    !parts.length ||
    parts.some((part) => !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(part))
  )
    reject('INVALID_SVG', field, translate('坐标必须是有限数值，不能使用百分比或隐式单位。'), key)
  const result = parts.map(Number)
  if (result.some((n) => !Number.isFinite(n) || Math.abs(n) > 1e9))
    reject('INVALID_SVG', field, translate('坐标超出转换预算。'), key)
  return result
}
function transform(value: string, key: string | null): Matrix {
  let matrix = identity
  const pattern = /([A-Za-z]+)\s*\(([^()]*)\)/g
  let end = 0
  for (const match of value.matchAll(pattern)) {
    if (value.slice(end, match.index).trim().replace(/,/g, ''))
      reject('INVALID_SVG', 'transform', translate('变换语法不完整。'), key)
    const args = numbers(match[2], 'transform', key)
    let next: Matrix
    if (match[1] === 'translate' && [1, 2].includes(args.length))
      next = [1, 0, 0, 1, args[0], args[1] ?? 0]
    else if (match[1] === 'scale' && [1, 2].includes(args.length))
      next = [args[0], 0, 0, args[1] ?? args[0], 0, 0]
    else if (match[1] === 'matrix' && args.length === 6) next = args as Matrix
    else if (match[1] === 'rotate' && [1, 3].includes(args.length)) {
      const angle = (args[0] * Math.PI) / 180,
        cos = Math.cos(angle),
        sin = Math.sin(angle)
      next = [cos, sin, -sin, cos, 0, 0]
      if (args.length === 3)
        next = multiply(multiply([1, 0, 0, 1, args[1], args[2]], next), [
          1,
          0,
          0,
          1,
          -args[1],
          -args[2],
        ])
    } else reject('UNSUPPORTED_SYNTAX', 'transform', translate('当前原生映射不能表达该变换。'), key)
    matrix = multiply(matrix, next)
    end = match.index! + match[0].length
  }
  if (value.slice(end).trim())
    reject('INVALID_SVG', 'transform', translate('变换语法不完整。'), key)
  return matrix
}

const nodeAttributes: Record<string, string[]> = {
  svg: ['viewBox', 'width', 'height', 'version', 'xmlns'],
  g: [],
  rect: ['x', 'y', 'width', 'height', 'rx', 'ry'],
  circle: ['cx', 'cy', 'r'],
  ellipse: ['cx', 'cy', 'rx', 'ry'],
  path: ['d'],
  polygon: ['points'],
  polyline: ['points'],
  text: ['x', 'y', 'font-family', 'font-size', 'font-weight', 'text-anchor'],
  tspan: ['x', 'y'],
  line: ['x1', 'x2', 'y1', 'y2'],
  image: ['x', 'y', 'width', 'height'],
}
const paintAttributes = new Set([
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-linejoin',
  'stroke-linecap',
  'stroke-miterlimit',
  'opacity',
])
// 固定Skill的扁平页会携带这些导出/动画提示；它们不参与浏览器绘制，也不是原生对象
// 的可编辑字段。只忽略明确的渲染无关属性，不能用 data-* 通配掩盖拼写或未接通语义。
const renderingNeutralMetadata = new Set([
  'data-pptx-page-role',
  'data-pptx-role',
  'data-pptx-bounds',
])
// 字体属性既影响预览也用于核对SVG与逻辑文本；只允许文字或其继承组声明，避免普通形状被静默改字。
const textAttributes = new Set(['font-family', 'font-size', 'font-weight', 'text-anchor'])
const textStyleNodes = new Set(['svg', 'g', 'text', 'tspan'])
function paint(node: Element, inherited: Record<string, string>, key: string | null) {
  const result = { ...inherited }
  const allowed = new Set([
    'id',
    'transform',
    'style',
    ...paintAttributes,
    ...(nodeAttributes[node.localName] ?? []),
  ])
  if (textStyleNodes.has(node.localName)) for (const name of textAttributes) allowed.add(name)
  for (const attribute of Array.from(node.attributes)) {
    if (attribute.namespaceURI && attribute.name !== 'xmlns')
      reject('UNSUPPORTED_SYNTAX', attribute.name, translate('不允许外部命名空间或资源引用。'), key)
    if (!allowed.has(attribute.name) && !renderingNeutralMetadata.has(attribute.name))
      reject('UNSUPPORTED_SYNTAX', attribute.name, translate('该SVG属性尚未映射到原生对象。'), key)
    if (paintAttributes.has(attribute.name) || textAttributes.has(attribute.name))
      result[attribute.name] = attribute.value
  }
  for (const entry of (node.getAttribute('style') ?? '').split(';').filter((s) => s.trim())) {
    const pair = entry.split(':')
    const name = pair[0].trim()
    if (
      pair.length !== 2 ||
      (!paintAttributes.has(name) && !textAttributes.has(name)) ||
      (textAttributes.has(name) && !textStyleNodes.has(node.localName))
    )
      reject('UNSUPPORTED_SYNTAX', 'style', translate('仅允许已映射的局部绘制属性。'), key)
    result[name] = pair[1].trim()
  }
  // SVG组透明度作用于合成结果，不能分摊到子对象，否则重叠画面会改变。
  if (['g', 'svg'].includes(node.localName) && result.opacity && Number(result.opacity) !== 1)
    reject('UNSUPPORTED_SYNTAX', 'opacity', translate('组合透明度尚不能忠实映射。'), key)
  return result
}
function number(node: Element, name: string, key: string | null, fallback = 0) {
  const raw = node.getAttribute(name)
  if (raw === null) return fallback
  const result = numbers(raw, name, key)
  if (result.length !== 1) reject('INVALID_SVG', name, translate('该属性只接受一个数值。'), key)
  return result[0]
}
function singleNumber(raw: string, field: string, key: string) {
  const values = numbers(raw, field, key)
  if (values.length !== 1) reject('INVALID_SVG', field, translate('该属性只接受一个数值。'), key)
  return values[0]
}
function pathFor(node: Element, key: string): string {
  switch (node.localName) {
    case 'path':
      return node.getAttribute('d') ?? ''
    case 'rect': {
      const x = number(node, 'x', key),
        y = number(node, 'y', key),
        w = number(node, 'width', key),
        h = number(node, 'height', key)
      if (w <= 0 || h <= 0)
        reject('INVALID_SVG', 'geometry', translate('矩形宽高必须大于零。'), key)
      const rx = Math.min(number(node, 'rx', key, number(node, 'ry', key)), w / 2)
      const ry = Math.min(number(node, 'ry', key, rx), h / 2)
      if (rx < 0 || ry < 0)
        reject('INVALID_SVG', 'geometry', translate('圆角半径不能为负数。'), key)
      return rx && ry
        ? `M${x + rx} ${y}H${x + w - rx}A${rx} ${ry} 0 0 1 ${x + w} ${y + ry}V${y + h - ry}A${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h}H${x + rx}A${rx} ${ry} 0 0 1 ${x} ${y + h - ry}V${y + ry}A${rx} ${ry} 0 0 1 ${x + rx} ${y}Z`
        : `M${x} ${y}H${x + w}V${y + h}H${x}Z`
    }
    case 'circle':
    case 'ellipse': {
      const x = number(node, 'cx', key),
        y = number(node, 'cy', key)
      const rx = number(node, node.localName === 'circle' ? 'r' : 'rx', key)
      const ry = node.localName === 'circle' ? rx : number(node, 'ry', key)
      if (rx <= 0 || ry <= 0)
        reject('INVALID_SVG', 'geometry', translate('椭圆半径必须大于零。'), key)
      return `M${x - rx} ${y}A${rx} ${ry} 0 1 0 ${x + rx} ${y}A${rx} ${ry} 0 1 0 ${x - rx} ${y}Z`
    }
    case 'polygon':
    case 'polyline': {
      const coords = numbers(node.getAttribute('points') ?? '', 'points', key)
      if (coords.length < 4 || coords.length % 2)
        reject('INVALID_SVG', 'points', translate('顶点必须是完整坐标对。'), key)
      return `M${coords[0]} ${coords[1]}${coords.slice(2).reduce((s, n, i) => s + (i % 2 ? ` ${n}` : `L${n}`), '')}${node.localName === 'polygon' ? 'Z' : ''}`
    }
    default:
      return reject('UNSUPPORTED_OBJECT', 'kind', translate('该对象的原生映射尚未接通。'), key)
  }
}
function commands(path: SVGPathData, key: string): DocWritePathCommand[] {
  return path.commands.map((c): DocWritePathCommand => {
    switch (c.type) {
      case SVGPathData.CLOSE_PATH:
        return { kind: 'close' }
      case SVGPathData.MOVE_TO:
        return { kind: 'move', point: { x: c.x, y: c.y } }
      case SVGPathData.LINE_TO:
        return { kind: 'line', point: { x: c.x, y: c.y } }
      case SVGPathData.QUAD_TO:
        return { kind: 'quadratic', control: { x: c.x1, y: c.y1 }, point: { x: c.x, y: c.y } }
      case SVGPathData.CURVE_TO:
        return {
          kind: 'cubic',
          control1: { x: c.x1, y: c.y1 },
          control2: { x: c.x2, y: c.y2 },
          point: { x: c.x, y: c.y },
        }
      case SVGPathData.ARC:
        return {
          kind: 'arc',
          radiusX: c.rX,
          radiusY: c.rY,
          rotation: c.xRot,
          largeArc: !!c.lArcFlag,
          sweep: !!c.sweepFlag,
          point: { x: c.x, y: c.y },
        }
      default:
        return reject(
          'UNSUPPORTED_SYNTAX',
          'path',
          translate('路径没有规范化为完整有限命令。'),
          key
        )
    }
  })
}
function color(value: string, alpha: string | undefined, key: string | null): DocWriteColor {
  if (!/^#[a-f\d]{3,8}$/i.test(value) && !/^(?:rgba?\([\d\s.,%]+\)|[a-z]+)$/i.test(value))
    reject('UNSUPPORTED_SYNTAX', 'color', translate('颜色不能包含URL、变量或外部引用。'), key)
  const parsed = tinycolor(value)
  if (!parsed.isValid()) reject('INVALID_SVG', 'color', translate('颜色无效。'), key)
  const opacity = alpha === undefined ? 1 : Number(alpha)
  if (!Number.isFinite(opacity) || opacity < 0 || opacity > 1)
    reject('INVALID_SVG', 'opacity', translate('透明度必须位于0到1之间。'), key)
  return { kind: 'srgb', value: parsed.toHexString(), alpha: parsed.getAlpha() * opacity }
}
function cssColor(value: DocWriteColor): string {
  if (value.kind !== 'srgb') throw new Error(translate('转换绘制颜色必须已解析'))
  return tinycolor(value.value).setAlpha(value.alpha).toRgbString()
}
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((v, i) => same(v, b[i]))
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const left = Object.entries(a),
      right = Object.keys(b)
    return (
      left.length === right.length &&
      left.every(
        ([k, v]) =>
          Object.prototype.hasOwnProperty.call(b, k) && same(v, (b as Record<string, unknown>)[k])
      )
    )
  }
  return false
}
export interface ConvertedPage {
  page: DocumentPage
  slide: Slide
  width: number
  height: number
}

/** 固定环境用于PPTist只读视图，不创建第二份可保存的编辑器正文。 */
export function draftDocument(draft: GeneratedPageDraft): DocumentModel {
  const {
    pageSize,
    theme,
    templateRef,
    resourceManifest,
    fontManifest,
    masterBindings,
    layoutBindings,
  } = draft.environment
  return {
    schemaVersion: 1,
    deckId: draft.deckId,
    contentRevision: 0,
    structureRevision: 0,
    environmentRevision: 0,
    pageSize,
    theme,
    templateRef,
    resourceManifest,
    fontManifest,
    masterBindings,
    layoutBindings,
    pages: [draft.semanticPage],
    slideOrder: [draft.slideId],
  }
}

/** 已有页使用服务端同字体完整SVG证明；语义身份/逻辑框仍逐对象核对，不从软换行重建段落。 */
function nativeEditPage(draft: GeneratedPageDraft, root: Element): ConvertedPage {
  if (draft.mode !== 'edit')
    reject('SEMANTIC_MISMATCH', 'mode', translate('原生修改SVG不能作为未经核验的新页输入。'))
  const page = draft.semanticPage
  const children = [...root.children].filter(
    (node) => node.getAttribute('data-background') !== 'true'
  )
  if (children.length !== page.elementOrder.length)
    reject('IDENTITY_MISMATCH', 'elements', translate('完整SVG与原生对象数量不符。'))
  for (const [index, id] of page.elementOrder.entries()) {
    const element = page.elements.find((e) => e.elementId === id)!,
      node = children[index]
    if (
      !['shape', 'text'].includes(element.kind) ||
      node.localName !== 'g' ||
      node.id !== `n_${id}`
    )
      reject('IDENTITY_MISMATCH', 'id', translate('SVG必须逐对象绑定原始身份。'))
    const box = numbers(node.getAttribute('data-box') ?? '', 'data-box', id),
      g = element.geometry
    if (!same(box, [0, 0, g.width, g.height]))
      reject('SEMANTIC_MISMATCH', 'geometry', translate('SVG逻辑框与候选语义不一致。'), id)
    const expected = transform(
      `translate(${g.x + g.width / 2} ${g.y + g.height / 2}) rotate(${g.rotation}) scale(${g.flipX ? -1 : 1} ${g.flipY ? -1 : 1}) translate(${-g.width / 2} ${-g.height / 2})`,
      id
    )
    const actual = transform(node.getAttribute('transform') ?? '', id)
    if (!actual.every((value, i) => close(value, expected[i])))
      reject('SEMANTIC_MISMATCH', 'transform', translate('SVG变换与候选语义不一致。'), id)
    const content =
      element.kind === 'text'
        ? element.content
        : element.kind === 'shape'
          ? element.content.text
          : null
    const text =
      content?.paragraphs
        .flatMap((p) => p.runs.flatMap((r) => (r.kind === 'text' ? [r.text] : [])))
        .join('') ?? ''
    if ([...node.querySelectorAll('tspan')].map((n) => n.textContent ?? '').join('') !== text)
      reject('SEMANTIC_MISMATCH', 'text', translate('SVG全文与原生逻辑文字不一致。'), id)
  }
  const view = toPptistDocument(draftDocument(draft), new Map(), draft.environment.pageSize.width)
  return {
    page: JSON.parse(JSON.stringify(page)),
    slide: view.slides[0],
    width: view.width,
    height: view.height,
  }
}

interface ResolvedTextStyle {
  fontSize: number
  fontFamily: string
  bold: boolean
  color: DocWriteColor
  alignment: 'left' | 'center' | 'right'
  lineHeight: number
}

interface SvgTextLine {
  text: string
  x: number
  y: number
  style: Record<string, string>
}

function normalizeFamily(value: string, key: string | null): string {
  const family = value.trim().replace(/^['"]|['"]$/g, '')
  if (!family || /[,"]/u.test(family))
    reject(
      'UNSUPPORTED_SYNTAX',
      'font-family',
      translate('字体名称必须唯一且不能包含回退列表。'),
      key
    )
  return family
}

function fontFamily(
  value: DocWriteFontReference | null | undefined,
  theme: GeneratedPageDraft['environment']['theme'],
  key: string | null
): string {
  if (value?.kind === 'explicit') return normalizeFamily(value.fontFamily, key)
  const token = value?.kind === 'theme' ? value.token : 'minorEastAsian'
  const entry = theme.fonts.find((candidate) => candidate.token === token)
  if (!entry) reject('SEMANTIC_MISMATCH', 'font', translate('主题缺少可用的文字字体。'), key)
  return normalizeFamily(entry.font.fontFamily, key)
}

function textValue(element: DocWriteTextElement): string {
  return element.content.paragraphs
    .flatMap((paragraph) => paragraph.runs.map((run) => (run.kind === 'text' ? run.text : '\n')))
    .join('')
}

/** 段落和硬换行构成不可合并的逻辑行；软换行仍可由多个tspan表达。 */
function semanticLineCount(element: DocWriteTextElement): number {
  return element.content.paragraphs.reduce((count, paragraph) => {
    const text = paragraph.runs.map((run) => (run.kind === 'text' ? run.text : '\n')).join('')
    return count + text.split(/\r\n|\r|\n/).length
  }, 0)
}

/**
 * 文本几何必须由同一套样式推导；混合run会让Canvas测量、PPTist行框和SVG锚点无法一致，
 * 因此先返回局部修复诊断，不能按首个run静默转换。
 */
function textStyle(
  element: DocWriteTextElement,
  theme: GeneratedPageDraft['environment']['theme'],
  key: string | null,
  resolveColor: (value: DocWriteColor, key: string | null) => DocWriteColor
): ResolvedTextStyle | null {
  const paragraphs = element.content.paragraphs
  const runs = paragraphs.flatMap((paragraph) =>
    paragraph.runs.flatMap((run) => (run.kind === 'text' ? [run] : []))
  )
  if (!runs.length) return null
  const fallbackColor = theme.colors.find((entry) => entry.token === 'dk1')?.color
  if (!fallbackColor) reject('SEMANTIC_MISMATCH', 'color', translate('主题缺少正文默认颜色。'), key)
  const resolve = (value: DocWriteColor) => {
    const resolved = resolveColor(value, key)
    if (resolved.kind !== 'srgb')
      reject('UNSUPPORTED_OBJECT', 'color', translate('文字颜色尚未解析为SRGB。'), key)
    return color(resolved.value, String(resolved.alpha), key)
  }
  let result: ResolvedTextStyle | null = null
  for (const run of runs) {
    const style: DocWriteRunStyle = run.runStyle
    if (
      style.italic ||
      (style.underline && style.underline !== 'none') ||
      style.strike ||
      style.baselineOffset ||
      style.characterSpacing ||
      style.fontAxes?.length ||
      (style.fontWeight !== undefined &&
        style.fontWeight !== null &&
        ![400, 700].includes(style.fontWeight))
    )
      reject(
        'UNSUPPORTED_OBJECT',
        'text',
        translate('斜体、装饰、字距及基线和可变字体尚未接通。'),
        key
      )
    const fontSize = style.fontSize ?? 16
    if (!(fontSize > 0)) reject('INVALID_SVG', 'font-size', translate('文字字号必须大于零。'), key)
    const candidate = {
      fontSize,
      fontFamily: fontFamily(style.font, theme, key),
      bold: style.bold === true || style.fontWeight === 700,
      color: resolve(style.color ?? fallbackColor),
      alignment: 'left' as const,
      lineHeight: 1,
    }
    if (
      result &&
      (!close(result.fontSize, candidate.fontSize) ||
        result.fontFamily !== candidate.fontFamily ||
        result.bold !== candidate.bold ||
        !same(result.color, candidate.color))
    )
      reject(
        'UNSUPPORTED_OBJECT',
        'text',
        translate('同一文本对象暂只支持统一的字体、字号、字重和颜色。'),
        key
      )
    result = candidate
  }
  const alignments = paragraphs.map((paragraph) => paragraph.paragraphStyle.alignment ?? 'left')
  if (
    alignments.some(
      (alignment) => !['left', 'center', 'right'].includes(alignment) || alignment !== alignments[0]
    )
  )
    reject(
      'UNSUPPORTED_OBJECT',
      'alignment',
      translate('同一文本对象暂只支持统一且有限的段落对齐。'),
      key
    )
  const lineHeights = paragraphs.map((paragraph) => {
    const spacing = paragraph.paragraphStyle.lineSpacing
    if (spacing && spacing.kind !== 'multiple')
      reject('UNSUPPORTED_OBJECT', 'lineSpacing', translate('固定行距尚未接通文本几何转换。'), key)
    const value = spacing?.kind === 'multiple' ? spacing.value : 1
    if (!(value > 0)) reject('INVALID_SVG', 'lineSpacing', translate('行距必须大于零。'), key)
    return value
  })
  const lineHeight = lineHeights[0] ?? 1
  if (lineHeights.some((value) => !close(value, lineHeight)))
    reject('UNSUPPORTED_OBJECT', 'lineSpacing', translate('同一文本对象的行距必须一致。'), key)
  return {
    ...result!,
    alignment: alignments[0] as ResolvedTextStyle['alignment'],
    lineHeight,
  }
}

/**
 * 浏览器已加载固定字体时用Canvas取得字宽和升降部；测试环境的无Canvas回退只验证结构，
 * 不能替代生产预览，因此该回退不写入任何伪造的字体资源。
 */
function measureText(text: string, fontSize: number, family: string, bold: boolean) {
  // jsdom没有Canvas实现，直接探测构造器可避免调用未实现的getContext并输出噪声错误。
  if (typeof document !== 'undefined' && typeof CanvasRenderingContext2D !== 'undefined') {
    try {
      const context = document.createElement('canvas').getContext('2d')
      if (context) {
        context.font = `${bold ? 700 : 400} ${fontSize}px ${JSON.stringify(family)}`
        const metrics = context.measureText(text)
        return {
          width: metrics.width,
          ascent:
            metrics.fontBoundingBoxAscent || metrics.actualBoundingBoxAscent || fontSize * 0.8,
          descent:
            metrics.fontBoundingBoxDescent || metrics.actualBoundingBoxDescent || fontSize * 0.2,
        }
      }
    } catch {
      // 无Canvas的测试环境继续走保守估算；生产环境字体已在转换前加载。
    }
  }
  return {
    width: Array.from(text).reduce(
      (width, character) =>
        width + (/[\u2E80-\u9FFF\uF900-\uFAFF]/u.test(character) ? fontSize : fontSize * 0.58),
      0
    ),
    ascent: fontSize * 0.8,
    descent: fontSize * 0.2,
  }
}

function svgTextLines(
  node: Element,
  key: string,
  inherited: Record<string, string>
): SvgTextLine[] {
  const children = Array.from(node.children)
  if (children.some((child) => child.localName !== 'tspan' || child.children.length))
    reject('UNSUPPORTED_OBJECT', 'text', translate('文字只能包含纯文本或单层tspan。'), key)
  const directText = Array.from(node.childNodes).some(
    (child) => child.nodeType === Node.TEXT_NODE && !!child.textContent?.trim()
  )
  if (children.length && directText)
    reject('UNSUPPORTED_OBJECT', 'text', translate('文字不能同时使用直接文本和tspan。'), key)
  if (!children.length) {
    if (node.getAttribute('x') === null || node.getAttribute('y') === null)
      reject('INVALID_SVG', 'text', translate('文字必须提供明确的x和y锚点。'), key)
    return [
      {
        text: node.textContent ?? '',
        x: number(node, 'x', key),
        y: number(node, 'y', key),
        style: paint(node, inherited, key),
      },
    ]
  }
  return children.map((child) => {
    if (child.getAttribute('transform') !== null)
      reject('UNSUPPORTED_SYNTAX', 'transform', translate('暂不支持tspan局部变换。'), key)
    const x = child.getAttribute('x') === null ? null : number(child, 'x', key)
    const y = child.getAttribute('y') === null ? null : number(child, 'y', key)
    if (x === null || y === null)
      reject('INVALID_SVG', 'text', translate('每个tspan都必须明确x和y锚点。'), key)
    return { text: child.textContent ?? '', x, y, style: paint(child, inherited, key) }
  })
}

/** SVG始终在惰性XML树中读取；只生成已验证的原生对象，绝不把原SVG插入页面或作为整页图片。 */
export function convertPageDraft(draft: GeneratedPageDraft): ConvertedPage {
  if (publicValidator.check('GeneratedPageDraft', draft).length)
    reject('SEMANTIC_MISMATCH', 'draft', translate('页面草稿不符合协议。'))
  if (draft.capabilityVersion !== 'aippt-svg-v1')
    reject('UNSUPPORTED_SYNTAX', 'capabilityVersion', translate('当前浏览器不支持该草稿能力版本。'))
  const resolveColor = (value: DocWriteColor, key: string | null): DocWriteColor => {
    if (value.kind === 'srgb') return value
    const resolved = draft.environment.theme.colors.find(
      (entry) => entry.token === value.token
    )?.color
    if (!resolved || value.transforms.length)
      reject('UNSUPPORTED_OBJECT', 'color', translate('主题颜色的变换尚未完成原生映射。'), key)
    return resolved
  }
  const previewColor = (value: DocWriteColor, key: string | null = null) =>
    cssColor(resolveColor(value, key))
  if (/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(draft.svgMarkup))
    reject('INVALID_SVG', 'svgMarkup', translate('SVG不能声明DTD、实体或外部样式表。'))
  if (new TextEncoder().encode(draft.svgMarkup).byteLength > 8000000)
    reject('INVALID_SVG', 'svgMarkup', translate('SVG超出当前字节预算。'))
  let starts = 0
  const nodes = draft.svgMarkup.matchAll(/<[A-Za-z_]/g)
  while (!nodes.next().done) {
    if (++starts > 20001) reject('INVALID_SVG', 'svgMarkup', translate('SVG超出解析节点预算。'))
  }
  const xml = new DOMParser().parseFromString(draft.svgMarkup, 'image/svg+xml')
  const root = xml.documentElement
  if (
    xml.querySelector('parsererror') ||
    root.localName !== 'svg' ||
    root.namespaceURI !== 'http://www.w3.org/2000/svg'
  )
    reject('INVALID_SVG', 'svgMarkup', translate('SVG文档不完整或命名空间错误。'))
  if (root.querySelectorAll('*').length > 20000)
    reject('INVALID_SVG', 'svgMarkup', translate('SVG超出当前节点或字节预算。'))
  if (root.getAttribute('data-native-model') === 'page-svg-v1') {
    // 惰性XML也须完整拒绝活动内容，不能因为来自服务器就直接插入SVG。
    for (const node of [root, ...root.querySelectorAll('*')]) {
      if (
        !['svg', 'g', 'rect', 'ellipse', 'path', 'text', 'tspan'].includes(node.localName) ||
        [...node.attributes].some(
          (a) =>
            /^on/i.test(a.name) ||
            /^(?:href|xlink:href|src|style)$/i.test(a.name) ||
            (/(?:https?:|javascript:|data:|file:|url\()/i.test(a.value) && a.name !== 'xmlns')
        )
      )
        reject('INVALID_SVG', 'svgMarkup', translate('修改SVG包含活动内容或未映射节点。'))
    }
    const vb = numbers(root.getAttribute('viewBox') ?? '', 'viewBox', null)
    if (!same(vb, [0, 0, draft.environment.pageSize.width, draft.environment.pageSize.height]))
      reject('SEMANTIC_MISMATCH', 'viewBox', translate('修改SVG尺寸与固定环境不符。'))
    return nativeEditPage(draft, root)
  }
  // 没有 viewBox 时，SVG 使用根元素的显式宽高作为坐标空间。缺少尺寸时不能猜测缩放比例。
  const viewBox = root.getAttribute('viewBox')
  const vb =
    viewBox === null
      ? [0, 0, number(root, 'width', null), number(root, 'height', null)]
      : numbers(viewBox, 'viewBox', null)
  const { width, height } = draft.environment.pageSize
  // 先限制实际2倍PNG画布，避免渲染库缩小大画布后仍绑定原尺寸，或在DOM阶段分配无界内存。
  if (
    ![width, height].every((n) => Number.isFinite(n) && n > 0 && n * 2 <= 16384) ||
    width * height * 4 > 40000000
  )
    reject('INVALID_PREVIEW', 'pageSize', translate('页面超出当前浏览器预览画布或4000万像素预算。'))
  if (vb.length !== 4 || vb[2] <= 0 || vb[3] <= 0 || !close(vb[2] / vb[3], width / height))
    reject('INVALID_SVG', 'viewBox', translate('SVG页面比例与固定文稿尺寸不一致。'))
  const ratio = width / vb[2],
    base: Matrix = [ratio, 0, 0, ratio, -vb[0] * ratio, -vb[1] * ratio]
  const page: DocumentPage = JSON.parse(JSON.stringify(draft.semanticPage))
  if (page.slideId !== draft.slideId)
    reject('IDENTITY_MISMATCH', 'slideId', translate('草稿页身份不一致。'))
  // 母版/布局尚未完成合并时，不能把页面正文假称为包含完整继承外观的预览。
  if (
    page.layoutRef ||
    draft.environment.masterBindings.length ||
    draft.environment.layoutBindings.length
  )
    reject('UNSUPPORTED_OBJECT', 'layoutRef', translate('模板继承的原生视图尚未接通。'))
  if (page.background && page.background.kind !== 'solid' && page.background.kind !== 'none')
    reject('UNSUPPORTED_OBJECT', 'background', translate('该背景尚未映射到原生视图。'))
  const bindings = new Map<string, { id: string; key: string }>(),
    keys = new Set<string>(),
    businessIds = new Set<string>()
  for (const entry of draft.identityMap) {
    if (keys.has(entry.localKey) || businessIds.has(entry.businessId))
      reject('IDENTITY_MISMATCH', 'identityMap', translate('草稿身份映射重复。'), entry.localKey)
    keys.add(entry.localKey)
    businessIds.add(entry.businessId)
    if (entry.svgNodeId && entry.role === 'element') {
      if (bindings.has(entry.svgNodeId))
        reject('IDENTITY_MISMATCH', 'svgNodeId', translate('SVG可视节点重复绑定。'), entry.localKey)
      bindings.set(entry.svgNodeId, { id: entry.businessId, key: entry.localKey })
    }
  }
  const elements = new Map(page.elements.map((el) => [el.elementId, el]))
  if (
    elements.size !== page.elements.length ||
    page.elementOrder.length !== elements.size ||
    new Set(page.elementOrder).size !== elements.size ||
    page.elementOrder.some((id) => !elements.has(id))
  )
    reject('IDENTITY_MISMATCH', 'elementOrder', translate('页面顺序与对象身份不一致。'))
  const seenNodes = new Set<string>(),
    consumed = new Set<string>(),
    visualOrder: string[] = []
  const visit = (
    node: Element,
    parent: Matrix,
    inherited: Record<string, string>,
    depth: number
  ) => {
    const binding = bindings.get(node.id),
      key = binding?.key ?? node.id ?? null
    if (depth > 64) reject('INVALID_SVG', 'nodes', translate('SVG嵌套超过转换预算。'), key)
    if (node.namespaceURI !== 'http://www.w3.org/2000/svg' || (depth && node.localName === 'svg'))
      reject(
        'UNSUPPORTED_SYNTAX',
        'node',
        translate('不能嵌入其他命名空间或第二个页面坐标空间。'),
        key
      )
    if (node.id) {
      if (seenNodes.has(node.id))
        reject('IDENTITY_MISMATCH', 'id', translate('SVG节点ID重复。'), key)
      seenNodes.add(node.id)
    }
    if (
      ![
        'svg',
        'g',
        'rect',
        'circle',
        'ellipse',
        'path',
        'polygon',
        'polyline',
        'text',
        'tspan',
        'line',
        'image',
      ].includes(node.localName)
    )
      reject('UNSUPPORTED_SYNTAX', 'node', translate('SVG包含未映射节点。'), key)
    const styles = paint(node, inherited, key),
      matrix = multiply(parent, transform(node.getAttribute('transform') ?? '', key))
    if (node.localName === 'svg' || node.localName === 'g') {
      if (binding)
        reject(
          'UNSUPPORTED_OBJECT',
          'group',
          translate('原生组合、表格或图表语义组尚未接通。'),
          key
        )
      for (const child of Array.from(node.childNodes)) {
        if (child.nodeType === Node.ELEMENT_NODE) visit(child as Element, matrix, styles, depth + 1)
        else if (child.nodeType !== Node.COMMENT_NODE && child.textContent?.trim())
          reject('INVALID_SVG', 'nodes', translate('几何组不能包含游离文字。'), key)
      }
      return
    }
    if (!binding || !elements.has(binding.id) || consumed.has(binding.id))
      reject(
        'IDENTITY_MISMATCH',
        'identityMap',
        translate('可视对象必须唯一绑定本页已登记对象。'),
        key
      )
    const element = elements.get(binding.id)!
    if (element.kind === 'shape' && element.content.text)
      reject(
        'UNSUPPORTED_OBJECT',
        'shape.text',
        translate(
          '形状内文字尚未接通原生转换；请把文字拆成独立kind=text元素，并各自绑定SVG文字节点。'
        ),
        key
      )
    if (element.kind === 'text') {
      if (node.localName !== 'text' || element.parentId || hasOriginRef(element))
        reject('SEMANTIC_MISMATCH', 'kind', translate('文本对象必须唯一绑定SVG文字叶子节点。'), key)
      // 纯色文本框背景已有PPTist投影、保存及导出字段，沿原语义保留即可，
      // 不能因其他文字特效尚未映射而一并拒绝原生已支持的fill。
      if (
        (element.style.fill && !['none', 'solid'].includes(element.style.fill.kind)) ||
        element.style.line ||
        element.style.shadow ||
        (element.style.opacity ?? 1) !== 1
      )
        reject(
          'UNSUPPORTED_OBJECT',
          'style',
          translate('文本对象渐变背景、描边、阴影和透明度尚未接通。'),
          key
        )
      if (element.content.textFrame.direction !== 'horizontal')
        reject('UNSUPPORTED_OBJECT', 'direction', translate('竖排文字尚未接通原生转换。'), key)
      const style = textStyle(element, draft.environment.theme, key, resolveColor)
      if (!style) reject('INVALID_SVG', 'text', translate('文本对象缺少可转换的文字run。'), key)
      const lines = svgTextLines(node, key, styles)
      if (lines.length < semanticLineCount(element))
        reject(
          'SEMANTIC_MISMATCH',
          'text',
          translate('SVG文字行数少于语义段落或硬换行数，不能把多段文字压成一行。'),
          key
        )
      if (
        lines
          .map((line) => line.text)
          .join('')
          .trim() !== textValue(element).replace(/\r?\n/g, '').trim()
      )
        reject('SEMANTIC_MISMATCH', 'text', translate('SVG全文与语义文字不一致。'), key)
      const sx = Math.hypot(matrix[0], matrix[1]),
        sy = Math.hypot(matrix[2], matrix[3])
      if (
        !close(matrix[1], 0) ||
        !close(matrix[2], 0) ||
        !close(matrix[0], matrix[3]) ||
        matrix[0] <= 0 ||
        !close(sx, sy)
      )
        reject('UNSUPPORTED_SYNTAX', 'transform', translate('文本只支持等比缩放和平移。'), key)
      const anchors = new Set(lines.map((line) => line.style['text-anchor'] ?? 'start'))
      if (anchors.size !== 1)
        reject('UNSUPPORTED_OBJECT', 'text-anchor', translate('多行文字必须使用同一锚点。'), key)
      const anchor = [...anchors][0]
      if (!['start', 'middle', 'end'].includes(anchor))
        reject('UNSUPPORTED_SYNTAX', 'text-anchor', translate('文字锚点尚未完成映射。'), key)
      const alignment = anchor === 'middle' ? 'center' : anchor === 'end' ? 'right' : 'left'
      if (style.alignment !== alignment)
        reject(
          'SEMANTIC_MISMATCH',
          'alignment',
          translate('SVG文字锚点与语义段落对齐不一致。'),
          key
        )
      if (new Set(lines.map((line) => line.x)).size > 1)
        reject('UNSUPPORTED_OBJECT', 'text', translate('多行文字暂不支持不同x锚点。'), key)
      if (lines.some((line, index) => index && line.y <= lines[index - 1].y))
        reject('UNSUPPORTED_OBJECT', 'text', translate('多行文字基线必须按阅读顺序递增。'), key)
      for (const line of lines) {
        const rawSize = line.style['font-size']
        if (rawSize === undefined)
          reject('INVALID_SVG', 'font-size', translate('SVG文字必须显式声明字号。'), key)
        const svgSize = singleNumber(rawSize, 'font-size', key)
        if (!(svgSize > 0) || !close(svgSize * sx, style.fontSize))
          reject('SEMANTIC_MISMATCH', 'font-size', translate('SVG字号与语义run字号不一致。'), key)
        const rawFamily = line.style['font-family']
        if (rawFamily === undefined)
          reject('INVALID_SVG', 'font-family', translate('SVG文字必须显式声明字体。'), key)
        if (normalizeFamily(rawFamily, key) !== style.fontFamily)
          reject('SEMANTIC_MISMATCH', 'font-family', translate('SVG字体与语义run字体不一致。'), key)
        const rawWeight = line.style['font-weight']
        const weight =
          rawWeight === undefined || rawWeight === 'normal'
            ? 400
            : rawWeight === 'bold'
              ? 700
              : Number(rawWeight)
        if (![400, 700].includes(weight) || (weight === 700) !== style.bold)
          reject('SEMANTIC_MISMATCH', 'font-weight', translate('SVG字重与语义run字重不一致。'), key)
        const opacity = line.style.opacity === undefined ? 1 : Number(line.style.opacity)
        if (!Number.isFinite(opacity) || opacity !== 1)
          reject('UNSUPPORTED_OBJECT', 'opacity', translate('文字局部透明度尚未接通。'), key)
        if (line.style.stroke && line.style.stroke !== 'none')
          reject('UNSUPPORTED_OBJECT', 'stroke', translate('文字描边尚未接通原生转换。'), key)
        const fill = color(line.style.fill ?? '#000000', line.style['fill-opacity'], key)
        if (!same(fill, style.color))
          reject('SEMANTIC_MISMATCH', 'fill', translate('SVG文字颜色与语义run颜色不一致。'), key)
      }
      const width = Math.max(
        ...lines.map(
          (line) => measureText(line.text, style.fontSize, style.fontFamily, style.bold).width
        )
      )
      if (!(width > 0)) reject('INVALID_SVG', 'text', translate('文字必须包含可测量内容。'), key)
      const firstBaseline = matrix[3] * lines[0].y + matrix[5]
      const lastBaseline = matrix[3] * lines[lines.length - 1].y + matrix[5]
      const metrics = measureText(lines[0].text, style.fontSize, style.fontFamily, style.bold)
      const lineBox = style.fontSize * style.lineHeight
      const baselineFromTop = (lineBox - metrics.ascent - metrics.descent) / 2 + metrics.ascent
      const anchorX = matrix[0] * lines[0].x + matrix[4]
      const geometry = {
        x: anchorX - (anchor === 'middle' ? width / 2 : anchor === 'end' ? width : 0),
        y: firstBaseline - baselineFromTop,
        width,
        height: lastBaseline - firstBaseline + lineBox,
        rotation: 0,
        flipX: false,
        flipY: false,
      }
      if (element.protection.geometry && !same(element.geometry, geometry))
        reject('OUT_OF_SCOPE', 'geometry', translate('转换会改变受保护的文本几何。'), key)
      const nextFrame = {
        ...element.content.textFrame,
        margins: { left: 0, top: 0, right: 0, bottom: 0 },
        verticalAlign: 'top' as const,
        direction: 'horizontal' as const,
      }
      if (element.protection.content && !same(element.content.textFrame, nextFrame))
        reject('OUT_OF_SCOPE', 'content', translate('转换会改变受保护的文本排版。'), key)
      element.geometry = geometry
      element.content = { ...element.content, textFrame: nextFrame }
      consumed.add(element.elementId)
      visualOrder.push(element.elementId)
      return
    }
    if (element.kind !== 'shape' || element.parentId || hasOriginRef(element))
      reject('UNSUPPORTED_OBJECT', 'kind', translate('该对象或继承关系尚未完成原生映射。'), key)
    if (node.children.length || node.textContent?.trim())
      reject('SEMANTIC_MISMATCH', 'nodes', translate('普通几何对象不能隐藏额外可视内容。'), key)
    const sx = Math.hypot(matrix[0], matrix[1]),
      sy = Math.hypot(matrix[2], matrix[3])
    if (!sx || !sy || !close(matrix[0] * matrix[2] + matrix[1] * matrix[3], 0) || !close(sx, sy))
      reject(
        'UNSUPPORTED_SYNTAX',
        'transform',
        translate('倾斜或非等比变换尚不能忠实映射描边。'),
        key
      )
    let path: SVGPathData
    try {
      const rawPath = pathFor(node, binding.key)
      if (
        rawPath.length > 400000 ||
        (rawPath.match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi)?.length ?? 0) > 70000
      )
        reject('INVALID_SVG', 'path', translate('单对象路径超出解析预算。'), key)
      path = new SVGPathData(rawPath).toAbs().normalizeHVZ(false, true, true).normalizeST()
    } catch (error) {
      if (error instanceof PageConversionError) throw error
      return reject('INVALID_SVG', 'path', translate('SVG路径无效。'), key)
    }
    if (path.commands.length > 10000)
      reject('INVALID_SVG', 'path', translate('单对象路径超出命令预算。'), key)
    if (
      path.commands.some((command) =>
        Object.values(command).some(
          (value) => typeof value === 'number' && (!Number.isFinite(value) || Math.abs(value) > 1e9)
        )
      )
    )
      reject('INVALID_SVG', 'path', translate('路径坐标超出有限数值预算。'), key)
    const bounds = path.getBounds(),
      w = bounds.maxX - bounds.minX,
      h = bounds.maxY - bounds.minY
    if (![bounds.minX, bounds.minY, w, h].every(Number.isFinite) || w <= 0 || h <= 0)
      reject('UNSUPPORTED_OBJECT', 'geometry', translate('零尺寸路径需要专用线对象映射。'), key)
    const cx = bounds.minX + w / 2,
      cy = bounds.minY + h / 2
    const centerX = matrix[0] * cx + matrix[2] * cy + matrix[4],
      centerY = matrix[1] * cx + matrix[3] * cy + matrix[5]
    const flipY = matrix[0] * matrix[3] - matrix[1] * matrix[2] < 0
    const geometry = {
      x: centerX - (w * sx) / 2,
      y: centerY - (h * sy) / 2,
      width: w * sx,
      height: h * sy,
      rotation: (Math.atan2(matrix[1], matrix[0]) * 180) / Math.PI,
      flipX: false,
      flipY,
    }
    path.translate(-bounds.minX, -bounds.minY)
    const fillRule = styles['fill-rule'] ?? 'nonzero'
    if (fillRule !== 'nonzero')
      reject(
        'UNSUPPORTED_SYNTAX',
        'fill-rule',
        translate('evenodd尚未完成原生编辑与导出映射。'),
        key
      )
    let source: DocWriteShapeContent['geometrySource'] = {
      kind: 'path' as const,
      viewBox: { x: 0, y: 0, width: w, height: h },
      fillRule: 'nonzero' as const,
      commands: commands(path, binding.key),
    }
    const originalSource = element.content.geometrySource
    if (
      originalSource.kind === 'preset' &&
      !originalSource.adjustments.length &&
      ((node.localName === 'rect' &&
        originalSource.name === 'rect' &&
        !number(node, 'rx', key) &&
        !number(node, 'ry', key)) ||
        (['circle', 'ellipse'].includes(node.localName) && originalSource.name === 'ellipse'))
    )
      source = originalSource
    if (
      element.protection.geometry &&
      (!same(element.geometry, geometry) || !same(element.content.geometrySource, source))
    )
      reject('OUT_OF_SCOPE', 'geometry', translate('转换会改变受保护的几何。'), key)
    const fill =
      styles.fill === 'none'
        ? { kind: 'none' as const }
        : {
            kind: 'solid' as const,
            color: color(styles.fill ?? '#000000', styles['fill-opacity'], binding.key),
          }
    const strokeWidth =
      styles['stroke-width'] === undefined
        ? 1
        : singleNumber(styles['stroke-width'], 'stroke-width', binding.key)
    if (strokeWidth < 0) reject('INVALID_SVG', 'stroke-width', translate('描边宽度不能为负。'), key)
    const line =
      !styles.stroke || styles.stroke === 'none' || !strokeWidth
        ? null
        : {
            color: color(styles.stroke, styles['stroke-opacity'], binding.key),
            width: strokeWidth * sx,
            dash: 'solid' as const,
            join: 'miter' as const,
            cap: 'butt' as const,
          }
    if (
      line &&
      ((styles['stroke-linejoin'] ?? 'miter') !== 'miter' ||
        (styles['stroke-linecap'] ?? 'butt') !== 'butt' ||
        (styles['stroke-miterlimit'] ?? '4') !== '8')
    )
      reject(
        'UNSUPPORTED_SYNTAX',
        'stroke',
        translate('该描边端点、连接或斜接限制尚未完成原生映射。'),
        key
      )
    const opacity = styles.opacity === undefined ? 1 : Number(styles.opacity)
    if (!Number.isFinite(opacity) || opacity < 0 || opacity > 1)
      reject('INVALID_SVG', 'opacity', translate('对象透明度无效。'), key)
    const style = { fill, line, opacity, shadow: null }
    // 视觉色值相同仍保留原主题引用，不能把未修改的继承关系摊平成局部RGB覆盖。
    const expectedFill = element.style.fill
    if (
      fill.kind === 'solid' &&
      expectedFill?.kind === 'solid' &&
      previewColor(expectedFill.color, key) === previewColor(fill.color, key)
    )
      fill.color = expectedFill.color
    if (
      line &&
      element.style.line &&
      previewColor(element.style.line.color, key) === previewColor(line.color, key)
    )
      line.color = element.style.line.color
    if (
      element.protection.style &&
      (!same(element.style, style) || !same(element.content.geometrySource, source))
    )
      reject('OUT_OF_SCOPE', 'style', translate('转换会改变受保护的样式。'), key)
    // 永久对象只变更允许的视觉字段，所有来源/保护/子身份仍来自服务器语义。
    if (!same(element.geometry, geometry)) element.geometry = geometry
    if (!same(element.content.geometrySource, source)) element.content.geometrySource = source
    if (!same(element.style, style)) element.style = style
    consumed.add(element.elementId)
    visualOrder.push(element.elementId)
  }
  visit(root, base, {}, 0)
  if (
    consumed.size !== elements.size ||
    visualOrder.length !== page.elementOrder.length ||
    visualOrder.some((id, index) => id !== page.elementOrder[index])
  )
    reject(
      'SEMANTIC_MISMATCH',
      'elementOrder',
      translate('SVG可视内容、对象范围或堆叠顺序与语义不一致。')
    )
  if (publicValidator.check('DocumentPage', page).length)
    reject('SEMANTIC_MISMATCH', 'page', translate('转换后的页面不符合权威模型协议。'))
  try {
    // 形状和文本统一走既有PPTist投影，避免转换器另维护一份不完整的Slide字段。
    const view = toPptistDocument(draftDocument({ ...draft, semanticPage: page }), new Map(), width)
    return { page, slide: view.slides[0], width: view.width, height: view.height }
  } catch (error) {
    return reject(
      'UNSUPPORTED_OBJECT',
      'page',
      error instanceof Error ? error.message : translate('转换为原生页面失败。')
    )
  }
}
