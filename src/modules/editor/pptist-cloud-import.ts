import type {
  DocWriteElement,
  DocWriteSrgbColor,
  DocumentModel,
  DocumentPage,
  DocumentThemeBinding,
} from '@aippt/protocol/types'
import { documentIssues } from '@aippt/protocol/model'
import { publicValidator } from '@aippt/protocol/validate'
import type { PPTElement, PPTShapeElement, PPTTextElement } from '../../types/slides'
import { translate } from './messages'
import { elementBase } from './element-geometry'
import {
  storedGradient,
  newElement,
  notesFromHtml,
  pptistAdapterFail,
  storedColor,
  type PptistDocument,
} from './pptist-adapter'
import { PPTIST_IMPORT_WARNINGS } from './pptist-import-contract'

export interface LossyCloudImportResult {
  model: DocumentModel
  warnings: string[]
  skippedTypes: string[]
}

const ALLOWED_HTML_TAGS = new Set([
  'P',
  'DIV',
  'SPAN',
  'STRONG',
  'B',
  'EM',
  'I',
  'U',
  'S',
  'STRIKE',
  'DEL',
  'BR',
])

const ALLOWED_SHAPE_KEYS = new Set([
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
  'gradient',
  'fill',
  'outline',
  'opacity',
  'shadow',
  'flipH',
  'flipV',
  'name',
  'text',
])

const ALLOWED_TEXT_KEYS = new Set([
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
])

const ALLOWED_SHAPE_TEXT_KEYS = new Set([
  'content',
  'defaultFontName',
  'defaultColor',
  'align',
  'inset',
  'lineHeight',
  'wordSpace',
  'paragraphSpace',
])

function cleanFontFamily(raw: string): string {
  const cleaned = raw
    .replace(/['"]/g, '')
    .replace(/[^\p{L}\p{N}\s,_-]/gu, '')
    .trim()
  return cleaned || 'Microsoft YaHei'
}

/**
 * 清洗 pptxtojson / PPTist 导入产生的富文本 HTML，转换列表与非像素字号并剥离未映射样式属性，
 * 确保通过 textFromHtml 与 toPptistDocument 双向校验而不丢失文本与核心字号颜色。
 */
function sanitizeImportedHtmlForCloud(html: string): string {
  if (!html || !html.trim()) return '<p></p>'
  const doc = new DOMParser().parseFromString(html, 'text/html')

  // 移除不可执行或嵌入标签
  doc.body
    .querySelectorAll('script,style,iframe,object,embed,img,svg,math,link,meta')
    .forEach((el) => el.remove())

  // 将 UL/OL 列表转换为受控段落，保留项目符号与编号文字
  doc.body.querySelectorAll('ul, ol').forEach((list) => {
    const isOrdered = list.tagName === 'OL'
    const frag = doc.createDocumentFragment()
    let idx = 1
    Array.from(list.children).forEach((child) => {
      if (child.tagName === 'LI') {
        const p = doc.createElement('p')
        const prefix = doc.createElement('span')
        prefix.textContent = isOrdered ? `${idx++}. ` : '• '
        p.appendChild(prefix)
        while (child.firstChild) p.appendChild(child.firstChild)
        frag.appendChild(p)
      }
    })
    list.replaceWith(frag)
  })

  // 解包不在白名单内的内联容器标签（如 a、font、sup、sub），完整保留内部文字
  const allElements = Array.from(doc.body.querySelectorAll('*'))
  for (const el of allElements) {
    if (!ALLOWED_HTML_TAGS.has(el.tagName)) {
      const frag = doc.createDocumentFragment()
      while (el.firstChild) frag.appendChild(el.firstChild)
      el.replaceWith(frag)
    }
  }

  // 清洗属性与内联 CSS，保证像素字号与无引号字体名满足双向往返约束
  for (const el of Array.from(doc.body.querySelectorAll('*'))) {
    const rawStyle = el.getAttribute('style') ?? ''
    for (const attr of Array.from(el.attributes)) {
      el.removeAttribute(attr.name)
    }
    if (!rawStyle.trim()) continue

    const isBlock = el.tagName === 'P' || el.tagName === 'DIV'
    const safeDecls: string[] = []
    for (const part of rawStyle.split(';')) {
      const colonIdx = part.indexOf(':')
      if (colonIdx <= 0) continue
      const prop = part.slice(0, colonIdx).trim().toLowerCase()
      const val = part.slice(colonIdx + 1).trim()
      if (!val || /url\s*\(|expression\s*\(|[<>]/i.test(val)) continue

      if (prop === 'font-family') {
        safeDecls.push(`font-family: ${cleanFontFamily(val)}`)
      } else if (prop === 'font-size') {
        const pxMatch = /^(\d+(?:\.\d+)?)px$/i.exec(val)
        const ptMatch = /^(\d+(?:\.\d+)?)pt$/i.exec(val)
        if (pxMatch) {
          safeDecls.push(`font-size: ${Math.max(8, Number(pxMatch[1]))}px`)
        } else if (ptMatch) {
          safeDecls.push(`font-size: ${Math.max(8, Math.round(Number(ptMatch[1]) * (96 / 72)))}px`)
        }
      } else if (prop === 'font-weight') {
        if (val === 'bold' || Number(val) >= 600) safeDecls.push('font-weight: 700')
        else if (val === 'normal' || val === '400') safeDecls.push('font-weight: 400')
      } else if (prop === 'font-style' && (val === 'italic' || val === 'normal')) {
        safeDecls.push(`font-style: ${val}`)
      } else if (prop === 'color' && val !== 'transparent' && val !== 'inherit') {
        try {
          const c = storedColor(val)
          safeDecls.push(`color: ${c.value}`)
        } catch {
          // 忽略异常颜色值
        }
      } else if (prop === 'text-decoration' || prop === 'text-decoration-line') {
        const tokens = val.toLowerCase()
        const decs = [
          tokens.includes('underline') ? 'underline' : '',
          tokens.includes('line-through') ? 'line-through' : '',
        ].filter(Boolean)
        if (decs.length) safeDecls.push(`text-decoration: ${decs.join(' ')}`)
      } else if (
        isBlock &&
        prop === 'text-align' &&
        ['left', 'center', 'right', 'justify'].includes(val.toLowerCase())
      ) {
        safeDecls.push(`text-align: ${val.toLowerCase()}`)
      }
    }
    if (safeDecls.length) {
      el.setAttribute('style', safeDecls.join('; '))
    }
  }

  // 若顶层存在裸文本节点，包裹进 <p>
  const hasBlock = Array.from(doc.body.children).some(
    (ch) => ch.tagName === 'P' || ch.tagName === 'DIV'
  )
  if (!hasBlock) {
    const text = doc.body.innerHTML.trim()
    return `<p>${text || ''}</p>`
  }
  return doc.body.innerHTML
}

function sanitizeOutline(outline: PPTShapeElement['outline']): PPTShapeElement['outline'] {
  if (!outline || !outline.width || outline.width <= 0 || !outline.color) return undefined
  const style: 'solid' | 'dashed' | 'dotted' =
    outline.style === 'dashed' ? 'dashed' : outline.style === 'dotted' ? 'dotted' : 'solid'
  return {
    width: outline.width,
    color: outline.color,
    style,
  }
}

function sanitizeElementForAdapter(raw: PPTElement): PPTElement {
  const cloned = structuredClone(raw) as unknown as Record<string, unknown>
  cloned.id = crypto.randomUUID()
  cloned.lock = false

  // 清除值为 undefined 的属性，防止 Object.keys 命中未映射字段检查
  for (const key of Object.keys(cloned)) {
    if (cloned[key] === undefined) delete cloned[key]
  }

  if (raw.type === 'text') {
    for (const key of Object.keys(cloned)) {
      if (!ALLOWED_TEXT_KEYS.has(key)) delete cloned[key]
    }
    const textEl = cloned as unknown as PPTTextElement
    textEl.defaultFontName = cleanFontFamily(textEl.defaultFontName || 'Microsoft YaHei')
    textEl.defaultColor = textEl.defaultColor || '#0f172a'
    textEl.content = sanitizeImportedHtmlForCloud(textEl.content)
    textEl.outline = sanitizeOutline(textEl.outline)
    if (!textEl.outline) delete textEl.outline
    if (!textEl.fill) delete textEl.fill
    return textEl
  }

  if (raw.type === 'shape') {
    const rawShape = raw as PPTShapeElement
    if (rawShape.gradient?.type === 'radial') {
      cloned.fill = rawShape.gradient.colors[0]?.color ?? rawShape.fill
      delete cloned.gradient
    }
    for (const key of Object.keys(cloned)) {
      if (!ALLOWED_SHAPE_KEYS.has(key)) delete cloned[key]
    }
    const shapeEl = cloned as unknown as PPTShapeElement
    shapeEl.fill = shapeEl.fill || ''
    shapeEl.outline = sanitizeOutline(shapeEl.outline)
    if (!shapeEl.outline) delete shapeEl.outline
    if (shapeEl.text) {
      const rawText = shapeEl.text as unknown as Record<string, unknown>
      for (const k of Object.keys(rawText)) {
        if (rawText[k] === undefined || !ALLOWED_SHAPE_TEXT_KEYS.has(k)) delete rawText[k]
      }
      shapeEl.text.defaultFontName = cleanFontFamily(
        shapeEl.text.defaultFontName || 'Microsoft YaHei'
      )
      shapeEl.text.defaultColor = shapeEl.text.defaultColor || '#0f172a'
      shapeEl.text.content = sanitizeImportedHtmlForCloud(shapeEl.text.content)
      // 形状内文字翻转尚未支持可逆映射时，保留正立文字避免整块形状被跳过
      if (shapeEl.flipH || shapeEl.flipV) {
        shapeEl.flipH = false
        shapeEl.flipV = false
      }
    }
    return shapeEl
  }

  if (raw.type === 'line') {
    delete cloned.name
    delete cloned.rotate
    delete cloned.height
  }
  delete cloned.groupId
  return cloned as unknown as PPTElement
}

function buildFallbackTextElement(
  raw: PPTTextElement | PPTShapeElement,
  scale: number
): DocWriteElement | null {
  const html = raw.type === 'text' ? raw.content : (raw.text?.content ?? '')
  const parsed = new DOMParser().parseFromString(html, 'text/html')
  const plain = (parsed.body.textContent ?? '').trim()
  if (!plain && raw.type === 'text') return null

  const lines = plain ? plain.split(/\r?\n/).filter((l) => l.trim().length > 0) : ['']
  return {
    elementId: crypto.randomUUID(),
    elementRevision: 1,
    parentId: null,
    kind: 'text',
    geometry: {
      x: Math.max(0, (raw.left || 0) / scale),
      y: Math.max(0, (raw.top || 0) / scale),
      width: Math.max(12, (raw.width || 120) / scale),
      height: Math.max(12, (raw.height || 40) / scale),
      rotation: Number.isFinite(raw.rotate) ? raw.rotate : 0,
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
    content: {
      paragraphs: lines.map((line) => ({
        paragraphId: crypto.randomUUID(),
        paragraphStyle: { lineSpacing: { kind: 'multiple' as const, value: 1.3 } },
        runs: [
          {
            kind: 'text' as const,
            runId: crypto.randomUUID(),
            text: line,
            runStyle: {
              font: {
                kind: 'explicit' as const,
                fontFamily: 'Microsoft YaHei',
                fontAssetRef: null,
              },
              fontSize: 18,
              color: { kind: 'srgb' as const, value: '#0f172a', alpha: 1 },
            },
          },
        ],
      })),
      textFrame: {
        margins: { top: 0, left: 0, right: 0, bottom: 0 },
        verticalAlign: 'top',
        direction: 'horizontal',
        overflow: 'error',
      },
    },
  }
}

export interface ImportedImage {
  entry: DocumentModel['resourceManifest'][number]
  width: number
  height: number
}

// 只把已验证的资产身份写进文稿，临时地址和图片字节留在当前编辑会话。
export function normalizePptistImportForCloud(
  view: PptistDocument,
  deckId: string,
  images: ReadonlyMap<string, ImportedImage> = new Map()
): LossyCloudImportResult {
  if (
    !Number.isFinite(view.width) ||
    !Number.isFinite(view.height) ||
    view.width <= 0 ||
    view.height <= 0
  )
    return pptistAdapterFail(translate('PPTist导入视图尺寸无效。'))
  if (!view.slides.length) return pptistAdapterFail(translate('PPTist导入结果没有可保存页面。'))

  const pageSize = {
    // 与 PPTX 读取器的 96/72 换算互逆，避免回读时重新排版。
    width: (view.width * 72) / 96,
    height: (view.height * 72) / 96,
  }
  const scale = view.width / pageSize.width
  const fontFamily = cleanFontFamily(view.theme.fontName || 'Microsoft YaHei')
  const accents = view.theme.themeColors.length
    ? view.theme.themeColors
    : ['#4472C4', '#ED7D31', '#A5A5A5', '#FFC000', '#5B9BD5', '#70AD47']
  const accent = (index: number) => storedColor(accents[index % accents.length]!)
  const colorTokens: Record<string, DocWriteSrgbColor> = {
    dk1: storedColor(view.theme.fontColor || '#1e293b'),
    lt1: storedColor(view.theme.backgroundColor || '#ffffff'),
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
    resourceManifest: [
      ...new Map([...images.values()].map((image) => [image.entry.assetId, image.entry])).values(),
    ],
    fontManifest: [],
    masterBindings: [],
    layoutBindings: [],
  }

  const skippedSet = new Set<string>()
  let downgradedBackground = false

  for (const slide of view.slides) {
    const pageId = crypto.randomUUID()
    const elements: DocWriteElement[] = []
    for (const rawEl of slide.elements) {
      if (rawEl.type === 'image') {
        const source = images.get(rawEl.src)
        if (!source) return pptistAdapterFail('图片尚未上传，已保留本地画布。')
        const base = elementBase({ ...rawEl, id: crypto.randomUUID() }, scale)
        const outline = sanitizeOutline(rawEl.outline)
        const opacity = parseFloat(rawEl.filters?.opacity ?? '100%') / 100
        const [[x1, y1], [x2, y2]] = rawEl.clip?.range ?? [
          [0, 0],
          [100, 100],
        ]
        elements.push({
          ...base,
          kind: 'image',
          style: {
            opacity,
            ...(outline
              ? {
                  line: {
                    width: outline.width! / scale,
                    color: storedColor(outline.color!),
                    dash:
                      outline.style === 'dashed'
                        ? 'dash'
                        : outline.style === 'dotted'
                          ? 'dot'
                          : 'solid',
                    join: 'miter',
                    cap: 'butt',
                  },
                }
              : {}),
          },
          geometry: {
            ...base.geometry,
            rotation: rawEl.rotate || 0,
            flipX: !!rawEl.flipH,
            flipY: !!rawEl.flipV,
          },
          content: {
            assetId: source.entry.assetId,
            sourceWidth: source.width,
            sourceHeight: source.height,
            fit: 'cover',
            crop: { left: x1 / 100, top: y1 / 100, right: 1 - x2 / 100, bottom: 1 - y2 / 100 },
            altText: rawEl.name || '导入图片',
            attribution: {
              sourceVersionId: null,
              sourceUrl: null,
              credit: '',
              license: '',
              licenseConfirmed: false,
            },
          },
        })
        continue
      }
      if (!['text', 'shape', 'line', 'table', 'chart'].includes(rawEl.type)) {
        skippedSet.add(rawEl.type)
        continue
      }
      try {
        const sanitized = sanitizeElementForAdapter(rawEl)
        const element = newElement(sanitized, scale)
        if (rawEl.type === 'shape' && rawEl.pattern) {
          const source = images.get(rawEl.pattern)
          if (!source) return pptistAdapterFail('形状图片尚未上传。')
          element.style.fill = { kind: 'image', assetId: source.entry.assetId, fit: 'cover' }
        }
        elements.push(element)
      } catch (error) {
        if (rawEl.type === 'shape' && rawEl.pattern) throw error
        if (rawEl.type === 'text' || rawEl.type === 'shape') {
          const fallback = buildFallbackTextElement(rawEl, scale)
          if (fallback) {
            elements.push(fallback)
            continue
          }
        }
        skippedSet.add(rawEl.type)
      }
    }

    let background: DocumentPage['background'] = null
    if (slide.background) {
      if (slide.background.type === 'solid') {
        background = {
          kind: 'solid',
          color: storedColor(slide.background.color ?? view.theme.backgroundColor ?? '#ffffff'),
        }
      } else if (slide.background.type === 'image' && slide.background.image) {
        const image = images.get(slide.background.image.src)
        if (!image || slide.background.image.size === 'repeat')
          return pptistAdapterFail('无法保存页面图片背景，已保留本地画布。')
        background = {
          kind: 'image',
          assetId: image.entry.assetId,
          fit: slide.background.image.size,
        }
      } else if (
        slide.background.type === 'gradient' &&
        slide.background.gradient?.type === 'linear'
      ) {
        background = storedGradient(slide.background.gradient)
      } else if (slide.background.type === 'gradient') {
        downgradedBackground = true
        const firstStop = slide.background.gradient?.colors?.[0]?.color
        background = {
          kind: 'solid',
          color: storedColor(firstStop ?? view.theme.backgroundColor ?? '#ffffff'),
        }
      } else {
        downgradedBackground = true
        background = {
          kind: 'solid',
          color: storedColor(slide.background.color ?? view.theme.backgroundColor ?? '#ffffff'),
        }
      }
    }

    model.slideOrder.push(pageId)
    model.pages.push({
      slideId: pageId,
      slideRevision: 1,
      layoutRef: null,
      background,
      elementOrder: elements.map((element) => element.elementId),
      elements,
      notes: notesFromHtml(slide.remark ?? ''),
      sourceBindings: [],
    })
  }

  if (publicValidator.check('DocumentModel', model).length || documentIssues(model).length)
    return pptistAdapterFail(translate('PPTist导入结果未通过权威文稿模型校验，未保存。'))

  const skippedTypes = [...skippedSet]
  const warnings: string[] = [PPTIST_IMPORT_WARNINGS[1]]
  if (skippedTypes.length) {
    warnings.push(`已自动跳过暂未开放云端资产映射的对象类型：${skippedTypes.join('、')}`)
  }
  if (downgradedBackground) {
    warnings.push('渐变或图片页面背景已规范化为主题纯色背景')
  }
  return { model, warnings, skippedTypes }
}
