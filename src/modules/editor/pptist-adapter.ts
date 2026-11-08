import type {
  DocWriteColor,
  DocWriteElement,
  DocWriteFill,
  DocWriteObjectStyle,
  DocWriteSrgbColor,
  DocWriteTextContent,
  DocumentModel,
  DocumentPage,
  DocumentThemeBinding,
  DocWritePathGeometry,
  DocWriteFontReference,
} from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'
import { canonicalJson, cloneJson } from '@aippt/protocol/json'
import { documentIssues } from '@aippt/protocol/model'
import type {
  PPTElement,
  PPTShapeElement,
  PPTTextElement,
  ShapeText,
  Slide,
  SlideTheme,
} from '../../types/slides'
import tinycolor from 'tinycolor2'
import { SVGPathData } from 'svg-pathdata'
import {
  escapeHtml,
  textFromHtml,
  textToHtml,
  textLayout,
  preserveTextReferences,
} from './text-adapter'
import { PPTIST_IMPORT_PARSER } from './pptist-import-contract'
import {
  categoryChartView,
  categoryChartFromView,
  tableDataView,
  tableDataFromView,
} from './data-adapter'

export interface PptistDocument {
  width: number
  height: number
  slides: Slide[]
  theme: SlideTheme
}
export interface PptistIdentityMap {
  slides: Map<string, string>
  elements: Map<string, string>
}
export const createPptistIdentityMap = (): PptistIdentityMap => ({
  slides: new Map(),
  elements: new Map(),
})
export { PPTIST_IMPORT_PARSER }
export class PptistAdapterError extends Error {
  constructor(
    message: string,
    readonly targetId?: string
  ) {
    super(message)
    this.name = 'PptistAdapterError'
  }
}
const fail = (message: string, id?: string): never => {
  throw new PptistAdapterError(message, id)
}
const equal = (a: unknown, b: unknown) => {
  if (a === undefined || b === undefined) return a === b
  // PPTist可选视图属性可能含undefined；仅视图比较按JSON交换规则省略，永久模型仍严格校验。
  return (
    canonicalJson(JSON.parse(JSON.stringify(a))) === canonicalJson(JSON.parse(JSON.stringify(b)))
  )
}
export const notesToHtml = (text: string) => `<p>${escapeHtml(text).replace(/\n/g, '<br>')}</p>`

/** 在惰性HTML树上读取纯文本，不能把编辑器备注HTML保存为可执行文稿内容。 */
export function notesFromHtml(html: string): string {
  if (/<\/?\s*(?:script|style|iframe|object|embed|img|svg|math|link|meta)\b/i.test(html))
    fail('备注包含不支持的内容。')
  const document = new DOMParser().parseFromString(html, 'text/html')
  if (document.querySelector('script,style,iframe,object,embed,img,svg,math'))
    fail('备注包含不支持的内容。')
  const walk = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? ''
    if (node.nodeType !== Node.ELEMENT_NODE && node.nodeType !== Node.DOCUMENT_FRAGMENT_NODE)
      return ''
    if (node instanceof Element && node.tagName === 'BR') return '\n'
    return Array.from(node.childNodes).map(walk).join('')
  }
  return Array.from(document.body.childNodes).map(walk).join('\n')
}

function color(value: DocWriteColor, model: DocumentModel): string {
  if (value.kind === 'theme') {
    const binding = model.theme.colors.find((entry) => entry.token === value.token)
    if (!binding || value.transforms.length) return fail('主题颜色变换尚未完成可逆映射。')
    return color(binding.color, model)
  }
  return tinycolor(value.value).setAlpha(value.alpha).toRgbString()
}
function storedColor(value: string): DocWriteSrgbColor {
  const parsed = tinycolor(value)
  if (!parsed.isValid()) return fail('编辑器颜色无效，未保存。')
  return { kind: 'srgb', value: parsed.toHexString(), alpha: parsed.getAlpha() }
}
function fill(value: DocWriteFill | null | undefined, model: DocumentModel): string {
  if (!value || value.kind === 'none') return 'transparent'
  if (value.kind !== 'solid') return fail('此填充需要专用资产或渐变适配，未打开编辑器。')
  return color(value.color, model)
}
function outline(value: DocWriteObjectStyle['line'], model: DocumentModel, scale: number) {
  if (!value) return { width: 0, color: 'transparent', style: 'solid' as const }
  if (value.dash === 'dashDot' || value.join !== 'miter' || value.cap !== 'butt')
    return fail('此描边尚未完成可逆映射。')
  return {
    width: value.width * scale,
    color: color(value.color, model),
    style:
      value.dash === 'dash'
        ? ('dashed' as const)
        : value.dash === 'dot'
          ? ('dotted' as const)
          : ('solid' as const),
  }
}
function pathText(path: DocWritePathGeometry): string {
  return path.commands
    .map((command) => {
      switch (command.kind) {
        case 'move':
          return `M${command.point.x} ${command.point.y}`
        case 'line':
          return `L${command.point.x} ${command.point.y}`
        case 'quadratic':
          return `Q${command.control.x} ${command.control.y} ${command.point.x} ${command.point.y}`
        case 'cubic':
          return `C${command.control1.x} ${command.control1.y} ${command.control2.x} ${command.control2.y} ${command.point.x} ${command.point.y}`
        case 'arc':
          return `A${command.radiusX} ${command.radiusY} ${command.rotation} ${Number(command.largeArc)} ${Number(command.sweep)} ${command.point.x} ${command.point.y}`
        case 'close':
          return 'Z'
        default:
          return fail('路径命令无效。')
      }
    })
    .join('')
}
function sourcePath(element: Extract<DocWriteElement, { kind: 'shape' }>): {
  viewBox: [number, number]
  path: string
} {
  const source = element.content.geometrySource
  if (source.kind === 'path') {
    if (source.viewBox.x || source.viewBox.y || source.fillRule !== 'nonzero')
      return fail('此路径坐标原点或填充规则尚未接通。', element.elementId)
    return { viewBox: [source.viewBox.width, source.viewBox.height], path: pathText(source) }
  }
  if (source.adjustments.length)
    return fail('带调节参数的预设形状尚未完成往返映射。', element.elementId)
  if (source.name === 'rect') return { viewBox: [100, 100], path: 'M0 0L100 0L100 100L0 100Z' }
  if (source.name === 'ellipse')
    return { viewBox: [100, 100], path: 'M0 50A50 50 0 1 0 100 50A50 50 0 1 0 0 50Z' }
  return fail('此预设形状尚未完成往返映射。', element.elementId)
}
function background(page: DocumentPage, model: DocumentModel) {
  if (!page.background) return undefined
  if (page.background.kind !== 'solid') return fail('页面背景尚未完成可逆映射。', page.slideId)
  return { type: 'solid' as const, color: color(page.background.color, model) }
}
function projectElement(
  element: DocWriteElement,
  model: DocumentModel,
  scale: number,
  images: ReadonlyMap<string, string>
): PPTElement {
  const geometry = element.geometry
  const common = {
    id: element.elementId,
    left: geometry.x * scale,
    top: geometry.y * scale,
    width: geometry.width * scale,
    height: geometry.height * scale,
    rotate: geometry.rotation,
    lock: Object.values(element.protection).some((value) => value === true),
  }
  if (element.parentId || element.kind === 'group' || element.kind === 'preserved')
    return fail('此文稿含尚未完成可逆映射的分组或保留对象。', element.elementId)
  if (element.kind === 'image') {
    const src = images.get(element.content.assetId)
    if (!src) return fail('图片需要先按当前授权读取并核对摘要。', element.elementId)
    if (element.style.fill && element.style.fill.kind !== 'none')
      return fail('图片填充尚未接通。', element.elementId)
    const { sourceWidth, sourceHeight, crop, fit } = element.content
    const visibleWidth = sourceWidth * (1 - crop.left - crop.right)
    const visibleHeight = sourceHeight * (1 - crop.top - crop.bottom)
    const sourceRatio = visibleWidth / visibleHeight
    const frameRatio = geometry.width / geometry.height
    let left = crop.left,
      right = crop.right,
      top = crop.top,
      bottom = crop.bottom
    if (Math.abs(sourceRatio - frameRatio) > 1e-8) {
      if (fit === 'contain')
        return fail('留白式图片适配尚未接通，不能拉伸原图。', element.elementId)
      if (sourceRatio > frameRatio) {
        const trim = (visibleWidth - visibleHeight * frameRatio) / sourceWidth / 2
        left += trim
        right += trim
      } else {
        const trim = (visibleHeight - visibleWidth / frameRatio) / sourceHeight / 2
        top += trim
        bottom += trim
      }
    }
    return {
      ...common,
      type: 'image',
      src,
      name: element.content.altText,
      fixedRatio: true,
      clip: {
        shape: 'rect',
        range: [
          [left * 100, top * 100],
          [(1 - right) * 100, (1 - bottom) * 100],
        ],
      },
      flipH: geometry.flipX,
      flipV: geometry.flipY,
      outline: outline(element.style.line, model, scale),
      filters: { opacity: `${(element.style.opacity ?? 1) * 100}%` },
      ...(element.style.shadow
        ? {
            shadow: {
              h: element.style.shadow.offset.x * scale,
              v: element.style.shadow.offset.y * scale,
              blur: element.style.shadow.blur * scale,
              color: color(element.style.shadow.color, model),
            },
          }
        : {}),
    }
  }
  if (element.kind === 'chart') {
    const chart = categoryChartView(element.content)
    if (
      geometry.flipX ||
      geometry.flipY ||
      element.style.shadow ||
      (element.style.opacity !== undefined &&
        element.style.opacity !== null &&
        element.style.opacity !== 1)
    )
      return fail('此图表变换或透明效果尚未完成映射。', element.elementId)
    return {
      ...common,
      type: 'chart',
      ...chart,
      fill: fill(element.style.fill, model),
      outline: outline(element.style.line, model, scale),
      themeColors: element.content.series.map((series, index) =>
        series.color
          ? color(series.color, model)
          : color(
              model.theme.colors.find((entry) => entry.token === `accent${(index % 6) + 1}`)!.color,
              model
            )
      ),
    }
  }
  if (element.kind === 'table') {
    const content = element.content,
      rowHeight = content.rows[0]?.height
    if (
      !rowHeight ||
      content.rows.some((row) => row.height !== rowHeight) ||
      geometry.flipX ||
      geometry.flipY
    )
      return fail('此表格的行高、单元格样式或翻转尚未完成映射。', element.elementId)
    const total = content.columns.reduce((sum, column) => sum + column.width, 0)
    return {
      ...common,
      type: 'table',
      outline: outline(element.style.line, model, scale),
      cellMinHeight: rowHeight * scale,
      colWidths: content.columns.map((column) => column.width / total),
      data: tableDataView(content, textEnvironment(model, scale)),
    }
  }
  if (element.kind === 'text') {
    const frame = element.content.textFrame
    if (geometry.flipX || geometry.flipY)
      return fail('文本翻转尚未完成原生映射。', element.elementId)
    if (frame.direction === 'vertical270')
      return fail('此文字方向尚未完成可逆映射。', element.elementId)
    return {
      ...common,
      type: 'text',
      content: textToHtml(element.content, textEnvironment(model, scale)),
      defaultFontName: model.theme.fonts.find((entry) => entry.token === 'minorEastAsian')!.font
        .fontFamily,
      defaultColor: color(model.theme.colors.find((entry) => entry.token === 'dk1')!.color, model),
      inset: [
        frame.margins.top * scale,
        frame.margins.right * scale,
        frame.margins.bottom * scale,
        frame.margins.left * scale,
      ],
      fixedHeight: true,
      vAlign: frame.verticalAlign,
      vertical: frame.direction === 'vertical',
      fill: fill(element.style.fill, model),
      outline: outline(element.style.line, model, scale),
      opacity: element.style.opacity ?? 1,
      ...(element.style.shadow
        ? {
            shadow: {
              h: element.style.shadow.offset.x * scale,
              v: element.style.shadow.offset.y * scale,
              blur: element.style.shadow.blur * scale,
              color: color(element.style.shadow.color, model),
            },
          }
        : {}),
      ...textLayout(element.content, scale),
    }
  }
  if (element.kind !== 'shape')
    return fail('此对象的完整编辑往返尚未接通，已保留服务器原稿。', element.elementId)
  const shape: PPTShapeElement = {
    ...common,
    type: 'shape',
    ...sourcePath(element),
    fixedRatio: false,
    fill: fill(element.style.fill, model),
    outline: outline(element.style.line, model, scale),
    flipH: geometry.flipX,
    flipV: geometry.flipY,
    opacity: element.style.opacity ?? 1,
  }
  if (element.style.shadow)
    shape.shadow = {
      h: element.style.shadow.offset.x * scale,
      v: element.style.shadow.offset.y * scale,
      blur: element.style.shadow.blur * scale,
      color: color(element.style.shadow.color, model),
    }
  if (element.content.text) {
    const text = element.content.text,
      frame = text.textFrame
    // 上游形状文字是横排独立文本层；不能把竖排或翻转内容误映射为普通横排。
    if (frame.direction !== 'horizontal' || geometry.flipX || geometry.flipY)
      return fail('此形状内文字方向或翻转尚未完成可逆映射。', element.elementId)
    shape.text = {
      content: textToHtml(text, textEnvironment(model, scale)),
      defaultFontName: model.theme.fonts.find((entry) => entry.token === 'minorEastAsian')!.font
        .fontFamily,
      defaultColor: color(model.theme.colors.find((entry) => entry.token === 'dk1')!.color, model),
      align: frame.verticalAlign,
      inset: [
        frame.margins.top * scale,
        frame.margins.right * scale,
        frame.margins.bottom * scale,
        frame.margins.left * scale,
      ],
      ...textLayout(text, scale),
    }
  }
  return shape
}

function textEnvironment(model: DocumentModel, scale: number) {
  return {
    scale,
    color: (value: DocWriteColor) => color(value, model),
    font: (value: DocWriteFontReference) =>
      value.kind === 'explicit'
        ? value.fontFamily
        : model.theme.fonts.find((entry) => entry.token === value.token)!.font.fontFamily,
  }
}

/** 视图统一使用1000宽；物理point尺寸只存在权威模型中，不能把视口像素写回页面尺寸。 */
export function toPptistDocument(
  model: DocumentModel,
  images: ReadonlyMap<string, string> = new Map(),
  viewportWidth = 1000
): PptistDocument {
  if (publicValidator.check('DocumentModel', model).length || documentIssues(model).length)
    return fail('权威文稿模型无效，未打开编辑器。')
  // 权威页面已包含实例化后的可见对象，预览不再按母版重复绘制。
  // 绑定与originRef留在业务基线，保存差异仍禁止客户端自行改写模板环境。
  const scale = viewportWidth / model.pageSize.width
  const font = model.theme.fonts.find((entry) => entry.token === 'minorEastAsian')!.font
  const theme: SlideTheme = {
    backgroundColor: color(model.theme.colors.find((entry) => entry.token === 'lt1')!.color, model),
    fontColor: color(model.theme.colors.find((entry) => entry.token === 'dk1')!.color, model),
    fontName: font.fontFamily,
    themeColors: model.theme.colors
      .filter((entry) => entry.token.startsWith('accent'))
      .map((entry) => color(entry.color, model)),
    outline: { width: 1, style: 'solid', color: '#000000' },
    shadow: { h: 0, v: 0, blur: 0, color: 'transparent' },
  }
  const pages = new Map(model.pages.map((page) => [page.slideId, page]))
  return {
    width: viewportWidth,
    height: model.pageSize.height * scale,
    theme,
    slides: model.slideOrder.map((id) => {
      const page = pages.get(id)!,
        byId = new Map(page.elements.map((element) => [element.elementId, element]))
      const slide: Slide = {
        id,
        elements: page.elementOrder.map((elementId) =>
          projectElement(byId.get(elementId)!, model, scale, images)
        ),
        remark: notesToHtml(page.notes),
      }
      const value = background(page, model)
      if (value) slide.background = value
      return slide
    }),
  }
}

function changedStyle(
  original: DocWriteElement,
  current: PPTShapeElement,
  expected: PPTShapeElement,
  scale: number
): DocWriteObjectStyle {
  const style = cloneJson(original.style)
  // PPTist用空字符串、透明色或缺省透明度表达同一视觉状态，比较前须归一化，否则新增对象会丢样式或产生伪差异。
  const currentFill = fillStyleKey(current.fill),
    expectedFill = fillStyleKey(expected.fill)
  if (currentFill !== expectedFill)
    style.fill =
      currentFill === 'transparent'
        ? { kind: 'none' }
        : { kind: 'solid', color: storedColor(current.fill) }
  if (!equal(outlineStyleKey(current.outline), outlineStyleKey(expected.outline))) {
    const value = current.outline
    style.line =
      value?.width && !transparentColor(value.color)
        ? {
            width: value.width / scale,
            color: storedColor(value.color ?? '#000000'),
            dash: value.style === 'dashed' ? 'dash' : value.style === 'dotted' ? 'dot' : 'solid',
            join: 'miter',
            cap: 'butt',
          }
        : null
  }
  const currentOpacity = current.opacity ?? 1
  if (currentOpacity !== (expected.opacity ?? 1)) style.opacity = currentOpacity
  if (!equal(current.shadow, expected.shadow))
    style.shadow = current.shadow
      ? {
          color: storedColor(current.shadow.color),
          offset: { x: current.shadow.h / scale, y: current.shadow.v / scale },
          blur: current.shadow.blur / scale,
        }
      : null
  // 颜色/字体主题引用在视觉未变时沿原模型保留，不能通过投影视图将继承值摊平。
  return style
}

function transparentColor(value: string | undefined): boolean {
  const parsed = tinycolor(value || 'transparent')
  return parsed.isValid() && parsed.getAlpha() === 0
}

function fillStyleKey(value: string | undefined): string {
  const parsed = tinycolor(value || 'transparent')
  if (!parsed.isValid()) return fail('编辑器填充颜色无效，未保存。')
  return parsed.getAlpha() === 0 ? 'transparent' : parsed.toRgbString()
}

function outlineStyleKey(value: PPTShapeElement['outline']) {
  if (!value?.width || transparentColor(value.color)) return null
  const parsed = tinycolor(value.color ?? '#000000')
  return {
    width: value.width,
    color: parsed.isValid() ? parsed.toRgbString() : value.color,
    style: value.style ?? 'solid',
  }
}

/** 形状文字复用同一富文本规则，不能因文字位于形状内另建一套身份和排版保存逻辑。 */
function normalizeShapeText(
  original: Extract<DocWriteElement, { kind: 'shape' }>,
  current: PPTShapeElement,
  expected: PPTShapeElement,
  scale: number
) {
  if (equal(current.text, expected.text)) return cloneJson(original.content.text)
  if (!current.text) return null
  if (current.flipH || current.flipV)
    return fail('形状内文字翻转尚未完成可逆映射。', original.elementId)
  for (const key of Object.keys(current.text))
    if (
      ![
        'content',
        'defaultFontName',
        'defaultColor',
        'align',
        'inset',
        'lineHeight',
        'wordSpace',
        'paragraphSpace',
      ].includes(key)
    )
      return fail(`形状内文字字段尚未映射：${key}`, original.elementId)
  const base: Extract<DocWriteElement, { kind: 'text' }> = {
    ...original,
    kind: 'text',
    content: original.content.text ?? {
      paragraphs: [],
      textFrame: {
        margins: { top: 0, right: 0, bottom: 0, left: 0 },
        verticalAlign: 'middle',
        direction: 'horizontal',
        overflow: 'error',
      },
    },
  }
  const textView = (shape: PPTShapeElement, text: ShapeText): PPTTextElement => ({
    id: shape.id,
    type: 'text',
    left: shape.left,
    top: shape.top,
    width: shape.width,
    height: shape.height,
    rotate: shape.rotate,
    lock: shape.lock,
    content: text.content,
    defaultFontName: text.defaultFontName,
    defaultColor: text.defaultColor,
    inset: text.inset ?? [10, 10, 10, 10],
    vAlign: text.align,
    fixedHeight: true,
    lineHeight: text.lineHeight,
    paragraphSpace: text.paragraphSpace,
    wordSpace: text.wordSpace,
  })
  const result = normalizeShape(
    base,
    textView(current, current.text),
    textView(
      expected,
      expected.text ?? {
        content: '',
        defaultFontName: '',
        defaultColor: '',
        align: 'middle',
        inset: [0, 0, 0, 0],
      }
    ),
    scale
  )
  if (result.kind !== 'text') return fail('形状内文字保存结果类型错误。', original.elementId)
  // 原生blur清理空文字时props可能仍是前一帧；以已冲刷的逻辑run判断，避免清空后复开留下空文本层。
  return result.content.paragraphs.every((paragraph) => paragraph.runs.length === 0)
    ? null
    : result.content
}

function normalizeShape(
  original: DocWriteElement,
  current: PPTElement,
  expected: PPTElement,
  scale: number
): DocWriteElement {
  if (original.kind === 'image' && current.type === 'image' && expected.type === 'image') {
    const known = [
      'id',
      'type',
      'left',
      'top',
      'width',
      'height',
      'rotate',
      'lock',
      'src',
      'fixedRatio',
      'clip',
      'flipH',
      'flipV',
      'outline',
      'filters',
      'shadow',
      'name',
    ]
    if (
      Object.keys(current).some((key) => !known.includes(key)) ||
      current.src !== expected.src ||
      current.name !== expected.name ||
      current.lock !== expected.lock
    )
      return fail('图片身份、保护或效果须经专用操作。', original.elementId)
    const result = cloneJson(original)
    result.geometry = {
      x: current.left / scale,
      y: current.top / scale,
      width: current.width / scale,
      height: current.height / scale,
      rotation: current.rotate,
      flipX: current.flipH ?? false,
      flipY: current.flipV ?? false,
    }
    if (!equal(current.clip, expected.clip)) {
      const range = current.clip?.range ?? [
        [0, 0],
        [100, 100],
      ]
      const [start, end] = range
      if (
        (current.clip && current.clip.shape !== 'rect') ||
        !range.flat().every(Number.isFinite) ||
        start[0] < 0 ||
        start[1] < 0 ||
        end[0] > 100 ||
        end[1] > 100 ||
        start[0] >= end[0] ||
        start[1] >= end[1]
      )
        return fail('图片裁剪范围无效或形状尚未接通。', original.elementId)
      result.content.crop = {
        left: start[0] / 100,
        top: start[1] / 100,
        right: 1 - end[0] / 100,
        bottom: 1 - end[1] / 100,
      }
      result.content.fit = 'cover'
    }
    const range = current.clip?.range ?? [
      [0, 0],
      [100, 100],
    ]
    const visibleRatio =
      (original.content.sourceWidth * (range[1][0] - range[0][0])) /
      (original.content.sourceHeight * (range[1][1] - range[0][1]))
    if (Math.abs(visibleRatio - current.width / current.height) > 1e-6)
      return fail(
        '图片框与裁剪比例不一致，请使用等比例缩放，避免复开改变画面。',
        original.elementId
      )
    if (Object.keys(current.filters ?? {}).some((key) => key !== 'opacity'))
      return fail('图片滤镜尚未完成可逆映射。', original.elementId)
    const opacity = current.filters?.opacity ?? '100%'
    if (!/^\d+(?:\.\d+)?%$/.test(opacity) || parseFloat(opacity) > 100)
      return fail('图片透明度无效。', original.elementId)
    const shapeView = (value: typeof current): PPTShapeElement => ({
      ...value,
      type: 'shape',
      viewBox: [1, 1],
      path: '',
      fill: 'transparent',
      opacity: parseFloat(value.filters?.opacity ?? '100%') / 100,
    })
    result.style = changedStyle(original, shapeView(current), shapeView(expected), scale)
    return equal(current, expected) ? cloneJson(original) : result
  }
  if (
    (original.kind === 'chart' && current.type === 'chart' && expected.type === 'chart') ||
    (original.kind === 'table' && current.type === 'table' && expected.type === 'table')
  ) {
    const result = cloneJson(original)
    const baseKeys = ['id', 'type', 'left', 'top', 'width', 'height', 'rotate', 'lock']
    const editableKeys =
      current.type === 'chart'
        ? [...baseKeys, 'chartType', 'data', 'fill', 'outline', 'themeColors']
        : [...baseKeys, 'outline', 'cellMinHeight', 'colWidths', 'data']
    for (const key of Object.keys(current))
      if (!editableKeys.includes(key))
        return fail(`此数据对象字段尚未映射：${key}`, original.elementId)
    if (current.lock !== expected.lock) return fail('对象锁定须经受控操作。', original.elementId)
    result.geometry = {
      ...result.geometry,
      x: current.left / scale,
      y: current.top / scale,
      width: current.width / scale,
      height: current.height / scale,
      rotation: current.rotate,
    }
    if (result.kind === 'chart' && current.type === 'chart' && expected.type === 'chart') {
      result.content = categoryChartFromView(result.content, current.chartType, current.data)
      if (!equal(current.themeColors, expected.themeColors)) {
        if (current.themeColors.length !== result.content.series.length)
          return fail('图表色板未覆盖全部系列。', original.elementId)
        result.content.series.forEach((series, index) => {
          series.color = storedColor(current.themeColors[index])
        })
      }
      const shapeView = (value: typeof current): PPTShapeElement => ({
        ...value,
        type: 'shape',
        viewBox: [1, 1],
        path: '',
        fill: value.fill ?? 'transparent',
        fixedRatio: false,
      })
      result.style = changedStyle(original, shapeView(current), shapeView(expected), scale)
    } else if (result.kind === 'table' && current.type === 'table' && expected.type === 'table') {
      result.content = tableDataFromView(result.content, current.data, { scale }, expected.data)
      if (!equal(current.outline, expected.outline))
        return fail('表格边框样式须专用映射。', original.elementId)
      if (
        current.colWidths.length !== result.content.columns.length ||
        current.colWidths.some((width) => !Number.isFinite(width) || width <= 0)
      )
        return fail('表格列宽无效。', original.elementId)
      if (!equal(current.colWidths, expected.colWidths))
        result.content.columns.forEach((column, index) => {
          column.width = (current.colWidths[index] * current.width) / scale
        })
      if (current.cellMinHeight !== expected.cellMinHeight)
        result.content.rows.forEach((row) => {
          row.height = current.cellMinHeight / scale
        })
    }
    if (equal(current, expected)) return cloneJson(original)
    return result
  }
  if (original.kind === 'text' && current.type === 'text' && expected.type === 'text') {
    const result = cloneJson(original)
    for (const key of Object.keys(current))
      if (
        ![
          'id',
          'type',
          'left',
          'top',
          'width',
          'height',
          'rotate',
          'lock',
          'content',
          'defaultFontName',
          'defaultColor',
          'inset',
          'fixedHeight',
          'vAlign',
          'vertical',
          'fill',
          'outline',
          'opacity',
          'shadow',
          'paragraphSpace',
          'lineHeight',
          'wordSpace',
        ].includes(key)
      )
        return fail(`文本字段尚未映射：${key}`, original.elementId)
    if (current.lock !== expected.lock || current.fixedHeight !== expected.fixedHeight)
      return fail('此文本框设置尚未完成往返映射。', original.elementId)
    // 只换算确实被编辑的视图字段，改内边距不能把252写成251.99999999999997。
    for (const [key, viewKey] of [
      ['x', 'left'],
      ['y', 'top'],
      ['width', 'width'],
      ['height', 'height'],
    ] as const)
      if (current[viewKey] !== expected[viewKey]) result.geometry[key] = current[viewKey] / scale
    if (current.rotate !== expected.rotate) result.geometry.rotation = current.rotate
    if (current.content !== expected.content) {
      const parsed = textFromHtml(current.content, original.content, scale)
      // ProseMirror会把span粗体规范为strong；等价HTML不能制造主题摊平或额外修订。
      const projected = textFromHtml(expected.content, original.content, scale)
      if (!equal(parsed, projected))
        result.content = preserveTextReferences(parsed, projected, original.content)
    }
    for (const [index, paragraph] of result.content.paragraphs.entries()) {
      const added = !original.content.paragraphs[index]
      if (added || current.lineHeight !== expected.lineHeight)
        paragraph.paragraphStyle.lineSpacing = {
          kind: 'multiple',
          value: current.lineHeight ?? 1.5,
        }
      if (added || current.paragraphSpace !== expected.paragraphSpace)
        paragraph.paragraphStyle.spaceBefore =
          index === 0 ? 0 : (current.paragraphSpace ?? 5) / scale
      for (const run of paragraph.runs)
        if (run.kind === 'text') {
          // 字距为框级原生属性；输入过程不会在run HTML中重复表达。
          if (current.wordSpace || current.wordSpace !== expected.wordSpace)
            run.runStyle.characterSpacing = (current.wordSpace ?? 0) / scale
        }
    }
    const inset = current.inset ?? [0, 0, 0, 0]
    if (!equal(current.inset, expected.inset))
      result.content.textFrame.margins = {
        top: inset[0] / scale,
        right: inset[1] / scale,
        bottom: inset[2] / scale,
        left: inset[3] / scale,
      }
    if (current.vAlign !== expected.vAlign)
      result.content.textFrame.verticalAlign = current.vAlign ?? 'top'
    if (current.vertical !== expected.vertical)
      result.content.textFrame.direction = current.vertical ? 'vertical' : 'horizontal'
    if (
      current.defaultFontName !== expected.defaultFontName ||
      current.defaultColor !== expected.defaultColor
    ) {
      for (const paragraph of result.content.paragraphs)
        for (const run of paragraph.runs)
          if (run.kind === 'text') {
            if (current.defaultFontName !== expected.defaultFontName)
              run.runStyle.font = {
                kind: 'explicit',
                fontFamily: current.defaultFontName,
                fontAssetRef: null,
              }
            if (current.defaultColor !== expected.defaultColor)
              run.runStyle.color = storedColor(current.defaultColor)
          }
    }
    const shapeView = (value: typeof current): PPTShapeElement => ({
      ...value,
      type: 'shape',
      viewBox: [1, 1],
      path: '',
      fill: value.fill ?? 'transparent',
      fixedRatio: false,
    })
    result.style = changedStyle(original, shapeView(current), shapeView(expected), scale)
    if (equal(current, expected)) return cloneJson(original)
    return result
  }
  if (original.kind !== 'shape' || current.type !== 'shape' || expected.type !== 'shape')
    return fail('对象类型变化尚未接通，未保存。', original.elementId)
  const known = new Set([
    'id',
    'type',
    'left',
    'top',
    'width',
    'height',
    'rotate',
    'lock',
    'viewBox',
    'path',
    'fixedRatio',
    'fill',
    'outline',
    'opacity',
    'shadow',
    'flipH',
    'flipV',
    'name',
    'text',
  ])
  for (const key of Object.keys(current))
    if (!known.has(key)) return fail(`对象含尚未映射的编辑字段：${key}`, original.elementId)
  if (current.lock !== expected.lock)
    return fail('对象锁定须通过受控保护操作修改。', original.elementId)
  const result = cloneJson(original)
  result.geometry = {
    x: current.left / scale,
    y: current.top / scale,
    width: current.width / scale,
    height: current.height / scale,
    rotation: current.rotate,
    flipX: current.flipH ?? false,
    flipY: current.flipV ?? false,
  }
  // 保留原浮点坐标，避免仅打开和保存就因为像素换算产生几何修改。
  for (const key of ['x', 'y', 'width', 'height', 'rotation', 'flipX', 'flipY'] as const) {
    const left = result.geometry[key],
      right = original.geometry[key]
    if (
      left === right ||
      (typeof left === 'number' && typeof right === 'number' && Math.abs(left - right) < 1e-9)
    )
      Object.assign(result.geometry, { [key]: right })
  }
  result.style = changedStyle(original, current, expected, scale)
  result.content.text = normalizeShapeText(original, current, expected, scale)
  if (result.content.text && (result.geometry.flipX || result.geometry.flipY))
    return fail('形状内文字翻转尚未完成可逆映射。', original.elementId)
  if (current.path !== expected.path || !equal(current.viewBox, expected.viewBox)) {
    let path: SVGPathData
    try {
      path = new SVGPathData(current.path).toAbs().normalizeHVZ(false, true, true).normalizeST()
    } catch {
      return fail('编辑器路径无效，未保存。', original.elementId)
    }
    if (path.commands.length > 10000) return fail('路径超出命令预算。', original.elementId)
    const commands: DocWritePathGeometry['commands'] = path.commands.map((command) => {
      switch (command.type) {
        case SVGPathData.CLOSE_PATH:
          return { kind: 'close' }
        case SVGPathData.MOVE_TO:
          return { kind: 'move', point: { x: command.x, y: command.y } }
        case SVGPathData.LINE_TO:
          return { kind: 'line', point: { x: command.x, y: command.y } }
        case SVGPathData.QUAD_TO:
          return {
            kind: 'quadratic',
            control: { x: command.x1, y: command.y1 },
            point: { x: command.x, y: command.y },
          }
        case SVGPathData.CURVE_TO:
          return {
            kind: 'cubic',
            control1: { x: command.x1, y: command.y1 },
            control2: { x: command.x2, y: command.y2 },
            point: { x: command.x, y: command.y },
          }
        case SVGPathData.ARC:
          return {
            kind: 'arc',
            radiusX: command.rX,
            radiusY: command.rY,
            rotation: command.xRot,
            largeArc: !!command.lArcFlag,
            sweep: !!command.sweepFlag,
            point: { x: command.x, y: command.y },
          }
        default:
          return fail('路径命令尚未接通。', original.elementId)
      }
    })
    result.content.geometrySource = {
      kind: 'path',
      viewBox: { x: 0, y: 0, width: current.viewBox[0], height: current.viewBox[1] },
      commands,
      fillRule: 'nonzero',
    }
  }
  return result
}

/** 以完整权威副本承接视图差异，编辑器缺失的来源/模板/资产语义绝不被清空。 */
export function fromPptistDocument(
  baseline: DocumentModel,
  input: PptistDocument,
  identities?: PptistIdentityMap,
  projection?: PptistDocument
): DocumentModel {
  // 上游新对象使用短ID；仅在业务边界分配永久UUID，同次打开/撤销/重做复用相同映射。
  const view: PptistDocument = JSON.parse(JSON.stringify(input))
  const expected: PptistDocument = projection
    ? JSON.parse(JSON.stringify(projection))
    : toPptistDocument(baseline)
  if (identities) {
    const knownSlides = new Set(baseline.slideOrder)
    const knownElements = new Set(
      baseline.pages.flatMap((page) => page.elements.map((element) => element.elementId))
    )
    const stable = (id: string, known: Set<string>, mapping: Map<string, string>) => {
      if (known.has(id)) return id
      if (!mapping.has(id)) mapping.set(id, crypto.randomUUID())
      return mapping.get(id)!
    }
    for (const slide of [...view.slides, ...expected.slides]) {
      slide.id = stable(slide.id, knownSlides, identities.slides)
      for (const element of slide.elements)
        element.id = stable(element.id, knownElements, identities.elements)
    }
  }
  const result = cloneJson(baseline),
    scale = expected.width / baseline.pageSize.width
  if (
    view.width !== expected.width ||
    view.height !== expected.height ||
    !equal(view.theme, expected.theme)
  )
    return fail('页面尺寸或主题变化须通过专用环境操作保存。')
  const oldSlides = new Map(expected.slides.map((slide) => [slide.id, slide]))
  const pages = new Map(result.pages.map((page) => [page.slideId, page]))
  if (new Set(view.slides.map((slide) => slide.id)).size !== view.slides.length)
    return fail('页面身份重复。')
  result.slideOrder = view.slides.map((slide) => slide.id)
  result.pages = view.slides.map((slide) => {
    const existing = pages.get(slide.id)
    if (!existing && !identities) return fail('新建页面尚需稳定身份适配，未保存。', slide.id)
    const page: DocumentPage = existing ?? {
      slideId: slide.id,
      slideRevision: 1,
      layoutRef: null,
      background: null,
      elementOrder: [],
      elements: [],
      notes: '',
      sourceBindings: [],
    }
    const old = oldSlides.get(slide.id) ?? { id: slide.id, elements: [], remark: notesToHtml('') }
    for (const key of Object.keys(slide))
      if (!['id', 'elements', 'remark', 'background'].includes(key))
        return fail(`页面字段尚未映射：${key}`, slide.id)
    const originals = new Map(page.elements.map((element) => [element.elementId, element]))
    const expectedElements = new Map(old.elements.map((element) => [element.id, element]))
    page.elementOrder = slide.elements.map((element) => element.id)
    page.elements = slide.elements.map((element) => {
      const original = originals.get(element.id),
        projected = expectedElements.get(element.id)
      if (!original || !projected) {
        if (!identities) return fail('新建对象尚需稳定身份适配，未保存。', element.id)
        return newElement(element, scale)
      }
      return normalizeShape(original, element, projected, scale)
    })
    if (slide.remark !== old.remark) page.notes = notesFromHtml(slide.remark ?? '')
    if (!equal(slide.background, old.background)) {
      if (slide.background?.type !== 'solid') return fail('此页面背景尚未接通。', slide.id)
      page.background = {
        kind: 'solid',
        color: storedColor(slide.background.color ?? 'transparent'),
      }
    }
    return page
  })
  canonicalJson(result)
  if (publicValidator.check('DocumentModel', result).length || documentIssues(result).length)
    return fail('编辑结果未通过权威模型验证，已保留本地视图。')
  return result
}

function newElement(view: PPTElement, scale: number): DocWriteElement {
  const common = {
    elementId: view.id,
    elementRevision: 1,
    parentId: null,
    geometry: {
      x: view.left / scale,
      y: view.top / scale,
      width: view.width / scale,
      height: 'height' in view ? view.height / scale : 1,
      rotation: 'rotate' in view ? view.rotate : 0,
      flipX: false,
      flipY: false,
    },
    style: {},
    protection: {
      content: false,
      style: false,
      geometry: false,
      structure: false,
      brandPolicyRef: null,
      revision: 1,
    },
    overrides: { content: false, style: false, geometry: false, layout: false },
    originRef: null,
    sourceBindings: [],
  }
  if (view.type === 'text') {
    const base: DocWriteElement = {
      ...common,
      kind: 'text',
      content: {
        paragraphs: [],
        textFrame: {
          margins: { top: 0, left: 0, right: 0, bottom: 0 },
          verticalAlign: 'top',
          direction: 'horizontal',
          overflow: 'error',
        },
      },
    }
    const expected = {
      ...view,
      content: '',
      defaultColor: '',
      defaultFontName: '',
      inset: [0, 0, 0, 0] as [number, number, number, number],
      vAlign: 'top' as const,
      vertical: false,
      fill: undefined,
      outline: undefined,
      opacity: undefined,
      shadow: undefined,
    }
    const result = normalizeShape(base, view, expected, scale)
    if (result.kind === 'text' && !result.content.paragraphs.length)
      result.content = textFromHtml(view.content || '<p></p>', base.content, scale)
    if (result.kind === 'text')
      for (const [index, paragraph] of result.content.paragraphs.entries()) {
        if (!paragraph.paragraphStyle.lineSpacing)
          paragraph.paragraphStyle.lineSpacing = { kind: 'multiple', value: view.lineHeight ?? 1.5 }
        if (
          paragraph.paragraphStyle.spaceBefore === undefined ||
          paragraph.paragraphStyle.spaceBefore === null
        )
          paragraph.paragraphStyle.spaceBefore =
            index === 0 ? 0 : (view.paragraphSpace ?? 5) / scale
        if (view.wordSpace)
          for (const run of paragraph.runs)
            if (run.kind === 'text') run.runStyle.characterSpacing = view.wordSpace / scale
      }
    return result
  }
  if (view.type === 'shape') {
    const text = view.text ? importedShapeText(view.text, scale) : null
    const base: DocWriteElement = {
      ...common,
      kind: 'shape',
      content: { geometrySource: { kind: 'preset', name: 'rect', adjustments: [] }, text },
    }
    return normalizeShape(
      base,
      view,
      {
        ...view,
        path: '',
        fill: '',
        outline: undefined,
        opacity: undefined,
        shadow: undefined,
        // 已从当前视图解析出的形状文字作为基线，避免“当前等同预期”时退回空文本。
        ...(text ? { text: view.text } : {}),
      },
      scale
    )
  }
  return fail('此新增对象须先完成资产或原生数据登记，当前未保存。', view.id)
}

/** 导入时PPTist的框级排版与默认字体是独立字段，必须显式落到权威文本模型。 */
function importedShapeText(text: ShapeText, scale: number): DocWriteTextContent {
  for (const key of Object.keys(text))
    if (
      ![
        'content',
        'defaultFontName',
        'defaultColor',
        'align',
        'inset',
        'lineHeight',
        'wordSpace',
        'paragraphSpace',
      ].includes(key)
    )
      return fail(`形状内文字字段尚未映射：${key}`)
  if (text.type !== undefined) return fail('形状文字类型尚无权威模型映射，未保存。')
  const content = textFromHtml(
    text.content || '<p></p>',
    {
      paragraphs: [],
      textFrame: {
        margins: { top: 0, right: 0, bottom: 0, left: 0 },
        verticalAlign: text.align,
        direction: 'horizontal',
        overflow: 'error',
      },
    },
    scale
  )
  if (text.inset)
    content.textFrame.margins = {
      top: text.inset[0] / scale,
      right: text.inset[1] / scale,
      bottom: text.inset[2] / scale,
      left: text.inset[3] / scale,
    }
  const fontFamily = text.defaultFontName.trim(),
    defaultColor = text.defaultColor.trim()
  for (const [index, paragraph] of content.paragraphs.entries()) {
    paragraph.paragraphStyle.lineSpacing = {
      kind: 'multiple',
      value: text.lineHeight ?? 1.5,
    }
    paragraph.paragraphStyle.spaceBefore = index === 0 ? 0 : (text.paragraphSpace ?? 5) / scale
    for (const run of paragraph.runs)
      if (run.kind === 'text') {
        if (!run.runStyle.font && fontFamily)
          run.runStyle.font = { kind: 'explicit', fontFamily, fontAssetRef: null }
        if (!run.runStyle.color && defaultColor) run.runStyle.color = storedColor(defaultColor)
        if (text.wordSpace) run.runStyle.characterSpacing = text.wordSpace / scale
      }
  }
  return content
}

/**
 * 外部PPTX由固定PPTist在浏览器解析后，才进入云端文稿。
 * 这里不从旧正文抽取或猜测OOXML对象，只把用户实际看到并确认的PPTist视图转换成权威模型；
 * 服务端仍会重验模型，并把对象差异标记为unknown，避免把浏览器近似转换为逐对象无损证明。
 */
export function documentFromPptistImport(view: PptistDocument, deckId: string): DocumentModel {
  if (
    !Number.isFinite(view.width) ||
    !Number.isFinite(view.height) ||
    view.width <= 0 ||
    view.height <= 0
  )
    return fail('PPTist导入视图尺寸无效。')
  if (!view.slides.length) return fail('PPTist导入结果没有可保存页面。')
  const unsupported = view.slides.flatMap((slide) =>
    slide.elements.filter((element) => !['text', 'shape'].includes(element.type))
  )
  if (unsupported.length)
    return fail(
      `PPTist云端导入暂不支持${[...new Set(unsupported.map((element) => element.type))].join('、')}对象，未创建不完整文稿。`
    )
  const pageSize = {
    width: 960,
    height: Math.round(960 * (view.height / view.width) * 1000) / 1000,
  }
  const scale = view.width / pageSize.width
  const fontFamily = view.theme.fontName.trim() || 'sans-serif'
  const accents = view.theme.themeColors.length
    ? view.theme.themeColors
    : ['#4472C4', '#ED7D31', '#A5A5A5', '#FFC000', '#5B9BD5', '#70AD47']
  const accent = (index: number) => storedColor(accents[index % accents.length]!)
  const colorTokens: Record<string, DocWriteSrgbColor> = {
    dk1: storedColor(view.theme.fontColor),
    lt1: storedColor(view.theme.backgroundColor),
    dk2: { kind: 'srgb', value: '#000000', alpha: 1 },
    lt2: { kind: 'srgb', value: '#FFFFFF', alpha: 1 },
    accent1: accent(0),
    accent2: accent(1),
    accent3: accent(2),
    accent4: accent(3),
    accent5: accent(4),
    accent6: accent(5),
    hlink: accent(0),
    folHlink: accent(4),
  }
  const model: DocumentModel = {
    schemaVersion: 1,
    deckId,
    contentRevision: 0,
    structureRevision: 0,
    environmentRevision: 0,
    pageSize,
    slideOrder: [],
    pages: [],
    theme: {
      themeId: crypto.randomUUID(),
      templateVersionId: null,
      colors: Object.entries(colorTokens).map(([token, value]) => ({
        token: token as DocumentThemeBinding['colors'][number]['token'],
        color: value,
      })),
      fonts: [
        'majorLatin',
        'minorLatin',
        'majorEastAsian',
        'minorEastAsian',
        'majorComplex',
        'minorComplex',
      ].map((token) => ({
        token: token as DocumentThemeBinding['fonts'][number]['token'],
        font: { kind: 'explicit', fontFamily, fontAssetRef: null },
      })),
    },
    templateRef: null,
    resourceManifest: [],
    fontManifest: [],
    masterBindings: [],
    layoutBindings: [],
  }
  for (const slide of view.slides) {
    for (const key of Object.keys(slide))
      if (!['id', 'elements', 'remark', 'background'].includes(key))
        return fail(`PPTist页面字段尚未映射：${key}`, slide.id)
    if (slide.background && slide.background.type !== 'solid')
      return fail('PPTist云端导入暂不支持渐变或图片页面背景。', slide.id)
    const pageId = crypto.randomUUID()
    const elements = slide.elements.map((element) => {
      const view = {
        ...structuredClone(element),
        id: crypto.randomUUID(),
      } as PPTElement
      // 导入器已按当前尺寸计算path；pathFormula/keypoints只服务PPTist后续缩放，不能作为权威形状字段。
      if (view.type === 'shape') {
        delete view.pathFormula
        delete view.keypoints
      }
      return newElement(view, scale)
    })
    model.slideOrder.push(pageId)
    model.pages.push({
      slideId: pageId,
      slideRevision: 1,
      layoutRef: null,
      background: slide.background
        ? {
            kind: 'solid',
            color: storedColor(slide.background.color ?? view.theme.backgroundColor),
          }
        : null,
      elementOrder: elements.map((element) => element.elementId),
      elements,
      notes: notesFromHtml(slide.remark ?? ''),
      sourceBindings: [],
    })
  }
  if (publicValidator.check('DocumentModel', model).length || documentIssues(model).length)
    return fail('PPTist导入结果未通过权威文稿模型校验，未保存。')
  return model
}
