import { elementBase, imageCrop } from './element-geometry'
import { translate } from './messages'
import type {
  DocWriteColor,
  DocWriteElement,
  DocWriteFill,
  DocWriteObjectStyle,
  DocWriteSrgbColor,
  DocumentModel,
  DocumentPage,
  DocumentThemeBinding,
  DocWritePathGeometry,
  DocWriteFontReference,
  DocWritePresetGeometry,
} from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'
import { canonicalJson, cloneJson } from '@aippt/protocol/json'
import { documentIssues, indexElements } from '@aippt/protocol/model'
import type {
  PPTElement,
  PPTShapeElement,
  PPTTextElement,
  ShapeText,
  Slide,
  SlideTheme,
  ShapePathFormulasKeys,
} from '../../types/slides'
import tinycolor from 'tinycolor2'
import { SVGPathData, SVGPathDataTransformer } from 'svg-pathdata'
import { SHAPE_PATH_FORMULAS } from '../../configs/shapes'

import {
  escapeHtml,
  textFromHtml,
  importShapeText,
  textToHtml,
  textLayout,
  preserveTextReferences,
} from './text-adapter'
import { PPTIST_IMPORT_PARSER } from './pptist-import-contract'
import { lineView, lineFromView, newLineElement, scalarToView } from './line-adapter'
import { tableElementFromView, type DataIdentity } from './table-adapter'
import { tableDataView } from './data-adapter'
import {
  categoryChartView,
  categoryChartFromView,
  chartAppearanceFromView,
  chartElementFromView,
} from './chart-adapter'

// 直接调用变换器，保留共线曲线的控制点；通用normalizeHVZ会把它们折叠成直线。
function parseEditablePath(value: string): SVGPathData {
  return new SVGPathData(value)
    .toAbs()
    .transform(SVGPathDataTransformer.NORMALIZE_HVZ(false, true, true, false))
    .normalizeST()
}

export interface PptistDocument {
  width: number
  height: number
  slides: Slide[]
  theme: SlideTheme
}
export interface PptistIdentityMap {
  slides: Map<string, string>
  elements: Map<string, string>
  data: Map<string, string>
}
export const createPptistIdentityMap = (): PptistIdentityMap => ({
  slides: new Map(),
  elements: new Map(),
  data: new Map(),
})
export { PPTIST_IMPORT_PARSER }
class PptistAdapterError extends Error {
  constructor(
    message: string,
    readonly targetId?: string,
    readonly issues: unknown[] = []
  ) {
    super(message)
    this.name = 'PptistAdapterError'
  }
}
const fail = (message: string, id?: string): never => {
  throw new PptistAdapterError(message, id)
}
export const pptistAdapterFail = fail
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
    fail(translate('备注包含不支持的内容。'))
  const document = new DOMParser().parseFromString(html, 'text/html')
  if (document.querySelector('script,style,iframe,object,embed,img,svg,math'))
    fail(translate('备注包含不支持的内容。'))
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
    if (!binding || value.transforms.length)
      return fail(translate('主题颜色变换尚未完成可逆映射。'))
    return color(binding.color, model)
  }
  return tinycolor(value.value).setAlpha(value.alpha).toRgbString()
}
export function storedColor(value: string): DocWriteSrgbColor {
  const parsed = tinycolor(value)
  if (!parsed.isValid()) return fail(translate('编辑器颜色无效，未保存。'))
  return { kind: 'srgb', value: parsed.toHexString(), alpha: parsed.getAlpha() }
}
function fill(value: DocWriteFill | null | undefined, model: DocumentModel): string {
  if (!value || value.kind === 'none') return 'transparent'
  if (value.kind !== 'solid') return fail(translate('此填充需要专用资产或渐变适配，未打开编辑器。'))
  return color(value.color, model)
}
function outline(value: DocWriteObjectStyle['line'], model: DocumentModel, scale: number) {
  if (!value) return { width: 0, color: 'transparent', style: 'solid' as const }
  if (value.dash === 'dashDot' || value.join !== 'miter' || value.cap !== 'butt')
    return fail(translate('此描边尚未完成可逆映射。'))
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
          return fail(translate('路径命令无效。'))
      }
    })
    .join('')
}
function shapePreset(
  shape: Pick<PPTShapeElement, 'pathFormula' | 'keypoints' | 'viewBox' | 'path'>
): DocWritePresetGeometry | undefined {
  if (!shape.pathFormula) {
    if (shape.keypoints?.length) return fail(translate('形状调节参数缺少预设名称。'))
    return undefined
  }
  // 名称来自持久化文稿，只接受本库自有登记项，排除原型链属性。
  if (!Object.prototype.hasOwnProperty.call(SHAPE_PATH_FORMULAS, shape.pathFormula))
    return fail(translate('形状预设未登记。'))
  const formula = SHAPE_PATH_FORMULAS[shape.pathFormula]
  const values = shape.keypoints ?? formula.defaultValue ?? []
  if (values.length !== (formula.editable ? formula.defaultValue!.length : 0))
    return fail(translate('形状调节参数数量无效。'))
  for (const [index, value] of values.entries()) {
    const range = formula.range?.[index]
    if (!Number.isFinite(value) || !range || value < range[0] || value > range[1])
      return fail(translate('形状调节参数超出有效范围。'))
  }
  // 只保存已登记的名称和数值，实际路径保持权威；拒绝参数与路径不一致的视图。
  const canonicalPath = (value: string) => parseEditablePath(value).encode()
  const resolved = formula.formula(shape.viewBox[0], shape.viewBox[1], values)
  if (canonicalPath(resolved) !== canonicalPath(shape.path))
    return fail(translate('形状调节参数与实际路径不一致。'))
  return {
    kind: 'preset',
    name: shape.pathFormula,
    adjustments: values.map((value, index) => ({ name: `adj${index}`, value })),
  }
}
function sourcePath(element: Extract<DocWriteElement, { kind: 'shape' }>): {
  viewBox: [number, number]
  path: string
} & Pick<PPTShapeElement, 'pathFormula' | 'keypoints'> {
  const source = element.content.geometrySource
  if (source.kind === 'path') {
    if (source.viewBox.x || source.viewBox.y || source.fillRule !== 'nonzero')
      return fail(translate('此路径坐标原点或填充规则尚未接通。'), element.elementId)
    const path = pathText(source)
    const viewBox: [number, number] = [source.viewBox.width, source.viewBox.height]
    if (!source.preset) return { viewBox, path }
    if (source.preset.adjustments.some((entry, index) => entry.name !== `adj${index}`))
      return fail(translate('形状调节参数顺序无效。'), element.elementId)
    const pathFormula = source.preset.name as ShapePathFormulasKeys
    const values = source.preset.adjustments.map((entry) => entry.value)
    shapePreset({ viewBox, path, pathFormula, keypoints: values })
    return {
      viewBox,
      path,
      pathFormula,
      ...(SHAPE_PATH_FORMULAS[pathFormula].editable ? { keypoints: values } : {}),
    }
  }
  if (source.adjustments.length)
    return fail(translate('带调节参数的预设形状尚未完成往返映射。'), element.elementId)
  if (source.name === 'rect') return { viewBox: [100, 100], path: 'M0 0L100 0L100 100L0 100Z' }
  if (source.name === 'ellipse')
    return { viewBox: [100, 100], path: 'M0 50A50 50 0 1 0 100 50A50 50 0 1 0 0 50Z' }
  return fail(translate('此预设形状尚未完成往返映射。'), element.elementId)
}
export function storedGradient(value: NonNullable<PPTShapeElement['gradient']>): DocWriteFill {
  if (value.type !== 'linear') return fail('径向渐变尚不能保存。')
  return {
    kind: 'gradient',
    angle: value.rotate ?? 0,
    stops: value.colors.map((stop) => ({
      position: stop.pos / 100,
      color: storedColor(stop.color),
    })),
  }
}

function gradientView(value: Extract<DocWriteFill, { kind: 'gradient' }>, model: DocumentModel) {
  return {
    type: 'linear' as const,
    rotate: value.angle,
    colors: value.stops.map((stop) => ({
      pos: stop.position * 100,
      color: color(stop.color, model),
    })),
  }
}

function background(
  page: DocumentPage,
  model: DocumentModel,
  images: ReadonlyMap<string, string>
): Slide['background'] {
  if (!page.background || page.background.kind === 'none') return undefined
  if (page.background.kind === 'image') {
    const src = images.get(page.background.assetId)
    if (!src) return fail('页面背景图片尚未完成校验。', page.slideId)
    return { type: 'image', image: { src, size: page.background.fit } }
  }
  if (page.background.kind === 'gradient')
    return { type: 'gradient', gradient: gradientView(page.background, model) }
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
    lock:
      !!element.protection.brandPolicyRef ||
      Object.values(element.protection).some((value) => value === true),
  }
  if (element.kind === 'group' || element.kind === 'preserved')
    return fail(translate('此文稿含尚未完成可逆映射的分组或保留对象。'), element.elementId)
  if (element.kind === 'connector') return lineView(element, scale, (value) => color(value, model))
  if (element.kind === 'image') {
    const src = images.get(element.content.assetId)
    if (!src) return fail(translate('图片需要先按当前授权读取并核对摘要。'), element.elementId)
    if (element.style.fill && element.style.fill.kind !== 'none')
      return fail(translate('图片填充尚未接通。'), element.elementId)
    const { left, right, top, bottom } = imageCrop(element, fail)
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
              h: scalarToView(element.style.shadow.offset.x, scale),
              v: scalarToView(element.style.shadow.offset.y, scale),
              blur: scalarToView(element.style.shadow.blur, scale),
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
      return fail(translate('此图表变换或透明效果尚未完成映射。'), element.elementId)
    return {
      ...common,
      type: 'chart',
      ...chart,
      fill: fill(element.style.fill, model),
      outline: outline(element.style.line, model, scale),
      options: {
        stack: element.content.appearance?.stacked ?? false,
        lineSmooth: element.content.appearance?.smooth ?? false,
      },
      ...(element.content.appearance?.textColor
        ? { textColor: color(element.content.appearance.textColor, model) }
        : {}),
      ...(element.content.appearance?.gridColor
        ? { lineColor: color(element.content.appearance.gridColor, model) }
        : {}),
      seriesColors: element.content.series.map((series) =>
        series.color ? color(series.color, model) : null
      ),
      themeColors:
        element.content.appearance?.palette?.map((value) => color(value, model)) ??
        Array.from({ length: 6 }, (_, index) =>
          color(
            model.theme.colors.find((entry) => entry.token === `accent${index + 1}`)!.color,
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
      return fail(translate('此表格的行高、单元格样式或翻转尚未完成映射。'), element.elementId)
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
      return fail(translate('文本翻转尚未完成原生映射。'), element.elementId)
    if (frame.direction === 'vertical270')
      return fail(translate('此文字方向尚未完成可逆映射。'), element.elementId)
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
  const shape: PPTShapeElement = {
    ...common,
    type: 'shape',
    ...sourcePath(element),
    fixedRatio: false,
    ...(element.style.fill?.kind === 'image'
      ? {
          fill: '',
          pattern:
            images.get(element.style.fill.assetId) ??
            fail('形状图片尚未完成校验。', element.elementId),
        }
      : element.style.fill?.kind === 'gradient'
        ? { fill: '', gradient: gradientView(element.style.fill, model) }
        : { fill: fill(element.style.fill, model) }),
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
      return fail(translate('此形状内文字方向或翻转尚未完成可逆映射。'), element.elementId)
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
    return fail(translate('权威文稿模型无效，未打开编辑器。'))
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
        elements: page.elementOrder.flatMap((elementId) => {
          const element = byId.get(elementId)!
          if (element.kind !== 'group') return [projectElement(element, model, scale, images)]
          // 原生组只有成员标记；恒等局部空间保留成员完整几何，复杂模板组仍须专用映射。
          if (
            !equal(element.geometry, {
              ...element.content.coordinateSpace,
              rotation: 0,
              flipX: false,
              flipY: false,
            }) ||
            Object.values(element.style).some((value) => value !== null) ||
            element.originRef ||
            element.sourceBindings.length
          )
            return fail(translate('此组合的整体变换或继承效果尚需专用映射。'), element.elementId)
          const children = new Map(
            element.content.children.map((child) => [child.elementId, child])
          )
          return element.content.childOrder.map((id) => ({
            ...projectElement(children.get(id)!, model, scale, images),
            lock:
              !!children.get(id)!.protection.brandPolicyRef ||
              Object.values(children.get(id)!.protection).some((value) => value === true) ||
              Object.values(element.protection).some((value) => value === true),
            groupId: element.elementId,
          }))
        }),
        remark: notesToHtml(page.notes),
      }
      const value = background(page, model, images)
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
  if (current.pattern !== expected.pattern) return fail('更换图片填充需要重新上传素材。')
  if (current.gradient && !equal(current.gradient, expected.gradient))
    style.fill = storedGradient(current.gradient)
  else if (!current.gradient && (currentFill !== expectedFill || expected.gradient))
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
  if (!parsed.isValid()) return fail(translate('编辑器填充颜色无效，未保存。'))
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
    return fail(translate('形状内文字翻转尚未完成可逆映射。'), original.elementId)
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
      return fail(
        translate('形状内文字字段尚未映射：{value1}', { value1: key }),
        original.elementId
      )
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
  const result = normalizeElementFromView(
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
  if (result.kind !== 'text')
    return fail(translate('形状内文字保存结果类型错误。'), original.elementId)
  // 原生blur清理空文字时props可能仍是前一帧；以已冲刷的逻辑run判断，避免清空后复开留下空文本层。
  return result.content.paragraphs.every((paragraph) => paragraph.runs.length === 0)
    ? null
    : result.content
}

function normalizeElementFromView(
  original: DocWriteElement,
  current: PPTElement,
  expected: PPTElement,
  scale: number,
  identity: DataIdentity = () => crypto.randomUUID()
): DocWriteElement {
  if (original.kind === 'table' && current.type === 'table' && expected.type === 'table')
    return tableElementFromView(original, current, expected, scale, identity)
  if (original.kind === 'connector' && current.type === 'line' && expected.type === 'line')
    return lineFromView(original, current, expected, scale)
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
      current.lock !== expected.lock
    )
      return fail(translate('图片身份、保护或效果须经专用操作。'), original.elementId)
    const result = cloneJson(original)
    // 只换算实际修改的属性，替代文本或外观编辑不能顺带改写未编辑坐标的浮点尾数。
    for (const [key, viewKey] of [
      ['x', 'left'],
      ['y', 'top'],
      ['width', 'width'],
      ['height', 'height'],
    ] as const)
      if (current[viewKey] !== expected[viewKey]) result.geometry[key] = current[viewKey] / scale
    if (current.rotate !== expected.rotate) result.geometry.rotation = current.rotate
    if (current.flipH !== expected.flipH) result.geometry.flipX = current.flipH ?? false
    if (current.flipV !== expected.flipV) result.geometry.flipY = current.flipV ?? false
    if (current.name !== expected.name) {
      if (typeof current.name !== 'string' || current.name.length > 2000)
        return fail(translate('图片替代文本最长2000字。'), original.elementId)
      result.content.altText = current.name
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
        return fail(translate('图片裁剪范围无效或形状尚未接通。'), original.elementId)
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
        translate('图片框与裁剪比例不一致，请使用等比例缩放，避免复开改变画面。'),
        original.elementId
      )
    if (Object.keys(current.filters ?? {}).some((key) => key !== 'opacity'))
      return fail(translate('图片滤镜尚未完成可逆映射。'), original.elementId)
    const opacity = current.filters?.opacity ?? '100%'
    if (!/^\d+(?:\.\d+)?%$/.test(opacity) || parseFloat(opacity) > 100)
      return fail(translate('图片透明度无效。'), original.elementId)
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
  if (original.kind === 'chart' && current.type === 'chart' && expected.type === 'chart')
    return chartElementFromView(original, current, expected, scale, identity, changedStyle)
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
        return fail(translate('文本字段尚未映射：{value1}', { value1: key }), original.elementId)
    if (current.lock !== expected.lock || current.fixedHeight !== expected.fixedHeight)
      return fail(translate('此文本框设置尚未完成往返映射。'), original.elementId)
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
    return fail(translate('对象类型变化尚未接通，未保存。'), original.elementId)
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
    'pathFormula',
    'gradient',
    'pattern',
    'keypoints',
  ])
  for (const key of Object.keys(current))
    if (!known.has(key))
      return fail(
        translate('对象含尚未映射的编辑字段：{value1}', { value1: key }),
        original.elementId
      )
  if (current.lock !== expected.lock)
    return fail(translate('对象锁定须通过受控保护操作修改。'), original.elementId)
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
  const preset = shapePreset(current)
  if (result.content.text && (result.geometry.flipX || result.geometry.flipY))
    return fail(translate('形状内文字翻转尚未完成可逆映射。'), original.elementId)
  if (current.path !== expected.path || !equal(current.viewBox, expected.viewBox)) {
    let path: SVGPathData
    try {
      // 共线控制点仍属于可编辑曲线，不能优化为直线后丢掉用户选择的线段类型。
      path = parseEditablePath(current.path)
    } catch {
      return fail(translate('编辑器路径无效，未保存。'), original.elementId)
    }
    if (path.commands.length > 10000)
      return fail(translate('路径超出命令预算。'), original.elementId)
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
          return fail(translate('路径命令尚未接通。'), original.elementId)
      }
    })
    result.content.geometrySource = {
      kind: 'path',
      viewBox: { x: 0, y: 0, width: current.viewBox[0], height: current.viewBox[1] },
      commands,
      fillRule: 'nonzero',
      ...(preset ? { preset } : {}),
    }
  } else if (result.content.geometrySource.kind === 'path') {
    if (preset) result.content.geometrySource.preset = preset
    else delete result.content.geometrySource.preset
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
  const identity: DataIdentity = (key) => {
    if (!identities) return crypto.randomUUID()
    if (!identities.data.has(key)) identities.data.set(key, crypto.randomUUID())
    return identities.data.get(key)!
  }
  const view: PptistDocument = JSON.parse(JSON.stringify(input))
  const expected: PptistDocument = projection
    ? JSON.parse(JSON.stringify(projection))
    : toPptistDocument(baseline)
  // 同次转换的基准不变，身份分配与表格映射共用整稿索引，避免逐对象重复扫描。
  const baselineElements = indexElements(baseline)
  if (identities) {
    const knownSlides = new Set(baseline.slideOrder)
    const knownElements = new Set(baselineElements.keys())
    const stable = (id: string, known: Set<string>, mapping: Map<string, string>) => {
      if (known.has(id)) return id
      if (!mapping.has(id)) mapping.set(id, crypto.randomUUID())
      return mapping.get(id)!
    }
    for (const slide of [...view.slides, ...expected.slides]) {
      slide.id = stable(slide.id, knownSlides, identities.slides)
      for (const element of slide.elements) {
        element.id = stable(element.id, knownElements, identities.elements)
        if (element.type === 'table') {
          const original = baselineElements.get(element.id)?.element
          const knownCells = new Set(
            original?.kind === 'table' ? original.content.cells.map((cell) => cell.cellId) : []
          )
          for (const cell of element.data.flat())
            if (!knownCells.has(cell.id)) cell.id = identity(element.id + ':cell:' + cell.id)
        }
        if (element.groupId)
          element.groupId = stable(element.groupId, knownElements, identities.elements)
      }
    }
  }
  const result = cloneJson(baseline),
    scale = expected.width / baseline.pageSize.width
  if (
    view.width !== expected.width ||
    view.height !== expected.height ||
    !equal(view.theme, expected.theme)
  )
    return fail(translate('页面尺寸或主题变化须通过专用环境操作保存。'))
  const oldSlides = new Map(expected.slides.map((slide) => [slide.id, slide]))
  const pages = new Map(result.pages.map((page) => [page.slideId, page]))
  // 归一化逐页替换结果对象；原对象查找须固定在转换前的副本，不能让前页修改影响后页基准。
  const originals = new Map([...indexElements(result)].map(([id, entry]) => [id, entry.element]))
  if (new Set(view.slides.map((slide) => slide.id)).size !== view.slides.length)
    return fail(translate('页面身份重复。'))
  result.slideOrder = view.slides.map((slide) => slide.id)
  result.pages = view.slides.map((slide) => {
    const existing = pages.get(slide.id)
    if (!existing && !identities)
      return fail(translate('新建页面尚需稳定身份适配，未保存。'), slide.id)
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
        return fail(translate('页面字段尚未映射：{value1}', { value1: key }), slide.id)
    const expectedElements = new Map(old.elements.map((element) => [element.id, element]))
    const normalizedElements = slide.elements.map((element) => {
      // 分组身份在结构层处理，普通对象归一化仅接收既有字段。
      const plain = { ...element }
      delete plain.groupId
      const original = originals.get(element.id),
        projected = expectedElements.get(element.id)
      if (!original || !projected) {
        if (!identities) return fail(translate('新建对象尚需稳定身份适配，未保存。'), element.id)
        const created = newElement(plain as PPTElement, scale, identity)
        for (const scope of ['content', 'style', 'geometry', 'structure'] as const)
          created.protection[scope] = !!element.lock
        return created
      }
      // 原生只有一个锁定开关；普通锁定覆盖四类编辑保护，未改开关时保留部分保护。
      const normalized = normalizeElementFromView(
        original,
        { ...plain, lock: projected.lock } as PPTElement,
        (() => {
          const rest = { ...projected }
          delete rest.groupId
          return rest as PPTElement
        })(),
        scale,
        identity
      )
      if (!!element.lock !== !!projected.lock) {
        if (original.protection.brandPolicyRef)
          return fail(translate('品牌保护须在模板规则中管理，不能直接解锁。'), original.elementId)
        for (const scope of ['content', 'style', 'geometry', 'structure'] as const)
          normalized.protection[scope] = !!element.lock
      }
      normalized.parentId = null
      return normalized
    })
    const byId = new Map(normalizedElements.map((element) => [element.elementId, element]))
    const groups = new Map<string, Extract<DocWriteElement, { kind: 'group' }>>()
    page.elements = []
    page.elementOrder = []
    for (const viewElement of slide.elements) {
      const element = byId.get(viewElement.id)!,
        groupId = viewElement.groupId
      if (!groupId) {
        page.elements.push(element)
        page.elementOrder.push(element.elementId)
        continue
      }
      let group = groups.get(groupId)
      if (!group) {
        const original = originals.get(groupId)
        if (original && original.kind !== 'group')
          return fail(translate('组合身份与现有对象冲突。'), groupId)
        const geometry = {
          x: 0,
          y: 0,
          width: baseline.pageSize.width,
          height: baseline.pageSize.height,
          rotation: 0,
          flipX: false,
          flipY: false,
        }
        group =
          original?.kind === 'group'
            ? cloneJson(original)
            : {
                elementId: groupId,
                elementRevision: 1,
                parentId: null,
                kind: 'group',
                geometry,
                style: {},
                originRef: null,
                sourceBindings: [],
                protection: {
                  content: false,
                  style: false,
                  geometry: false,
                  structure: false,
                  brandPolicyRef: null,
                  revision: 1,
                },
                overrides: { content: false, style: false, geometry: false, layout: false },
                content: {
                  coordinateSpace: { x: 0, y: 0, width: geometry.width, height: geometry.height },
                  childOrder: [],
                  children: [],
                },
              }
        group.content.childOrder = []
        group.content.children = []
        groups.set(groupId, group)
        page.elements.push(group)
        page.elementOrder.push(groupId)
      } else if (page.elementOrder[page.elementOrder.length - 1] !== groupId)
        return fail(translate('组合成员的层级须连续。'), groupId)
      element.parentId = groupId
      group.content.children.push(element)
      group.content.childOrder.push(element.elementId)
    }
    if ([...groups.values()].some((group) => group.content.children.length < 2))
      return fail(translate('普通组合至少需要两个成员。'))
    for (const group of groups.values()) {
      const members = slide.elements.filter((element) => element.groupId === group.elementId)
      // 原生“解锁组合”会同时解锁全部成员；父组保护也须通过专用保护补丁解除。
      if (
        Object.values(group.protection).some((value) => value === true) &&
        members.every((element) => !element.lock)
      ) {
        if (group.protection.brandPolicyRef)
          return fail(translate('品牌保护须在模板规则中管理。'), group.elementId)
        for (const scope of ['content', 'style', 'geometry', 'structure'] as const)
          group.protection[scope] = false
      }
    }
    if (slide.remark !== old.remark) page.notes = notesFromHtml(slide.remark ?? '')
    if (!equal(slide.background, old.background)) {
      if (!slide.background) page.background = null
      else if (slide.background.type === 'gradient' && slide.background.gradient)
        page.background = storedGradient(slide.background.gradient)
      else if (slide.background.type !== 'solid')
        return fail(translate('此页面背景尚未接通。'), slide.id)
      else
        page.background = {
          kind: 'solid',
          color: storedColor(slide.background.color ?? 'transparent'),
        }
    }
    return page
  })
  canonicalJson(result)
  const issues = [...publicValidator.check('DocumentModel', result), ...documentIssues(result)]
  if (issues.length)
    throw new PptistAdapterError(
      translate('编辑结果未通过权威模型验证，已保留本地视图。'),
      undefined,
      issues
    )
  return result
}

export function newElement(
  view: PPTElement,
  scale: number,
  identity: DataIdentity = () => crypto.randomUUID()
): DocWriteElement {
  const common = elementBase(view, scale)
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
    const result = normalizeElementFromView(base, view, expected, scale)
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
    const text = view.text
      ? importShapeText(view.text, { scale, color: storedColor, reject: fail })
      : null
    const base: DocWriteElement = {
      ...common,
      kind: 'shape',
      content: { geometrySource: { kind: 'preset', name: 'rect', adjustments: [] }, text },
    }
    return normalizeElementFromView(
      base,
      view,
      {
        ...view,
        path: '',
        gradient: undefined,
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
  if (view.type === 'chart') {
    const content = categoryChartFromView(undefined, view.chartType, view.data, identity, view.id)
    chartAppearanceFromView(content, view)
    const base: DocWriteElement = { ...common, kind: 'chart', content }
    return normalizeElementFromView(
      base,
      view,
      { ...view, fill: undefined, outline: undefined },
      scale,
      identity
    )
  }
  if (view.type === 'line') return newLineElement(view, common, scale)
  if (view.type === 'table')
    return tableElementFromView(
      { ...common, kind: 'table', content: { rows: [], columns: [], cells: [], merges: [] } },
      view,
      undefined,
      scale,
      identity
    )
  return fail(translate('此新增对象须先完成资产或原生数据登记，当前未保存。'), view.id)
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
    return fail(translate('PPTist导入视图尺寸无效。'))
  if (!view.slides.length) return fail(translate('PPTist导入结果没有可保存页面。'))
  const unsupported = view.slides.flatMap((slide) =>
    slide.elements.filter((element) => !['text', 'shape'].includes(element.type))
  )
  if (unsupported.length)
    return fail(
      translate('PPTist云端导入暂不支持{value1}对象，未创建不完整文稿。', {
        value1: [...new Set(unsupported.map((element) => element.type))].join('、'),
      })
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
        return fail(translate('PPTist页面字段尚未映射：{value1}', { value1: key }), slide.id)
    if (slide.background && slide.background.type !== 'solid')
      return fail(translate('PPTist云端导入暂不支持渐变或图片页面背景。'), slide.id)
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
    return fail(translate('PPTist导入结果未通过权威文稿模型校验，未保存。'))
  return model
}

export { normalizePptistImportForCloud, type LossyCloudImportResult } from './pptist-cloud-import'
