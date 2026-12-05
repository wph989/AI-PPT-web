import { translate } from './messages'
import type { ShapeText } from '../../types/slides'
import type {
  DocWriteColor,
  DocWriteSrgbColor,
  DocWriteFontReference,
  DocWriteRunStyle,
  DocWriteTextContent,
} from '@aippt/protocol/types'
import { canonicalJson, cloneJson } from '@aippt/protocol/json'

export const escapeHtml = (text: string) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
interface TextEnvironment {
  scale: number
  color(value: DocWriteColor): string
  font(value: DocWriteFontReference): string
}
const unsupported = (message: string): never => {
  throw new Error(translate('富文本尚不能安全保存：{value1}', { value1: message }))
}

/** 使用PPTist原生框级排版属性，避免ProseMirror清理段落CSS后丢失行距和字距。 */
export function textLayout(text: DocWriteTextContent, scale: number) {
  const lineHeights = text.paragraphs.map((paragraph) => {
    const style = paragraph.paragraphStyle
    if (
      (style.direction && !['auto', 'ltr'].includes(style.direction)) ||
      style.indent ||
      style.firstLineIndent ||
      style.spaceAfter
    )
      unsupported(translate('方向、缩进和段后距须先完成原生映射'))
    if (style.lineSpacing && style.lineSpacing.kind !== 'multiple')
      unsupported(translate('固定行距须先完成原生映射'))
    return style.lineSpacing?.value ?? 1
  })
  const lineHeight = lineHeights[0] ?? 1
  if (lineHeights.some((value) => value !== lineHeight)) unsupported(translate('段落行距不一致'))
  if (text.paragraphs[0]?.paragraphStyle.spaceBefore) unsupported(translate('首段段前距'))
  const gaps = text.paragraphs
    .slice(1)
    .map((paragraph) => paragraph.paragraphStyle.spaceBefore ?? 0)
  const paragraphSpace = gaps[0] ?? 0
  if (gaps.some((value) => value !== paragraphSpace)) unsupported(translate('段落间距不一致'))
  const spacings = text.paragraphs.flatMap((paragraph) =>
    paragraph.runs.flatMap((run) =>
      run.kind === 'text' ? [run.runStyle.characterSpacing ?? 0] : []
    )
  )
  const wordSpace = spacings[0] ?? 0
  if (spacings.some((value) => value !== wordSpace)) unsupported(translate('文字字距不一致'))
  return { lineHeight, paragraphSpace: paragraphSpace * scale, wordSpace: wordSpace * scale }
}

export function textToHtml(text: DocWriteTextContent, environment: TextEnvironment): string {
  const { scale } = environment
  textLayout(text, scale)
  return text.paragraphs
    .map((paragraph) => {
      const style = paragraph.paragraphStyle,
        attributes: string[] = []
      if (style.bullet && style.bullet.kind !== 'none')
        unsupported(translate('列表须通过原生列表适配'))
      if (style.alignment) attributes.push(`text-align:${style.alignment}`)
      const content = paragraph.runs
        .map((run) => {
          if (run.kind === 'hard_break') return '<br>'
          const runStyle = run.runStyle,
            css: string[] = []
          if (runStyle.fontWeight && ![400, 700].includes(runStyle.fontWeight))
            unsupported(translate('此字重无法由原生粗体标记保留'))
          if (runStyle.underline === 'double') unsupported(translate('双下划线须先完成原生映射'))
          if (runStyle.font) {
            const family = environment.font(runStyle.font)
            if (!/^[\p{L}\p{N}\s,_-]+$/u.test(family))
              unsupported(translate('字体名称包含不可直接映射的字符'))
            css.push(`font-family:${family}`)
          }
          if (runStyle.fontSize) css.push(`font-size:${runStyle.fontSize * scale}px`)
          if (runStyle.bold || runStyle.fontWeight)
            css.push(`font-weight:${runStyle.fontWeight ?? 700}`)
          if (runStyle.italic) css.push('font-style:italic')
          if (runStyle.color) css.push(`color:${environment.color(runStyle.color)}`)
          const weight = runStyle.fontWeight ?? (runStyle.bold ? 700 : 400)
          // 固定模板只使用已登记的400/700字形，其wght与原生粗体等价；其他轴不能静默降级。
          if (
            runStyle.baselineOffset ||
            (runStyle.fontAxes?.length &&
              (runStyle.fontAxes.length !== 1 ||
                runStyle.fontAxes[0].tag !== 'wght' ||
                runStyle.fontAxes[0].value !== weight ||
                ![400, 700].includes(weight)))
          )
            unsupported(translate('基线偏移和可变字体轴须专用适配'))
          const decorations = [
            runStyle.underline && runStyle.underline !== 'none' ? 'underline' : '',
            runStyle.strike ? 'line-through' : '',
          ].filter(Boolean)
          if (decorations.length) css.push(`text-decoration:${decorations.join(' ')}`)
          return `<span${css.length ? ` style="${escapeHtml(css.join(';'))}"` : ''}>${escapeHtml(run.text)}</span>`
        })
        .join('')
      return `<p${attributes.length ? ` style="${escapeHtml(attributes.join(';'))}"` : ''}>${content || '<br>'}</p>`
    })
    .join('')
}

/** HTML只保留字体/颜色的显示值；按编辑前后的文字位置恢复未改样式的逻辑引用。 */
export function preserveTextReferences(
  current: DocWriteTextContent,
  projected: DocWriteTextContent,
  original: DocWriteTextContent
): DocWriteTextContent {
  const indexText = (content: DocWriteTextContent) => {
    let text = ''
    const ranges: { start: number; end: number; style: DocWriteRunStyle }[] = []
    for (const [index, paragraph] of content.paragraphs.entries()) {
      if (index) text += '\n'
      for (const run of paragraph.runs) {
        const start = text.length
        text += run.kind === 'text' ? run.text : '\n'
        if (run.kind === 'text' && text.length > start)
          ranges.push({ start, end: text.length, style: run.runStyle })
      }
    }
    return { text, ranges }
  }
  const before = indexText(projected),
    source = indexText(original),
    after = indexText(current)
  // 新建对象没有可恢复的引用；既有内容必须与其实际投影对齐，不能仅凭run序号猜测。
  if (!source.ranges.length || before.text !== source.text) return current
  let prefix = 0,
    suffix = 0
  while (prefix < before.text.length && before.text[prefix] === after.text[prefix]) prefix++
  while (
    suffix < before.text.length - prefix &&
    suffix < after.text.length - prefix &&
    before.text[before.text.length - suffix - 1] === after.text[after.text.length - suffix - 1]
  )
    suffix++
  const oldEnd = before.text.length - suffix,
    newEnd = after.text.length - suffix
  const styles: {
    start: number
    end: number
    original: DocWriteRunStyle
    projected: DocWriteRunStyle
  }[] = []
  let viewIndex = 0
  for (const range of source.ranges) {
    while (before.ranges[viewIndex]?.end <= range.start) viewIndex++
    for (let index = viewIndex; before.ranges[index]?.start < range.end; index++) {
      const view = before.ranges[index],
        start = Math.max(range.start, view.start),
        end = Math.min(range.end, view.end)
      if (start < end) styles.push({ start, end, original: range.style, projected: view.style })
    }
  }
  const referenceCache = new WeakMap<
    typeof styles,
    Record<'font' | 'color', Map<string, (typeof styles)[number]>>
  >()
  const restore = (style: DocWriteRunStyle, candidates: typeof styles) => {
    let references = referenceCache.get(candidates)
    if (!references) {
      references = { font: new Map(), color: new Map() }
      for (const candidate of candidates)
        for (const key of ['font', 'color'] as const) {
          const value = canonicalJson(candidate.projected[key] ?? null)
          if (!references[key].has(value)) references[key].set(value, candidate)
        }
      referenceCache.set(candidates, references)
    }
    const result = cloneJson(style)
    for (const key of ['font', 'color'] as const) {
      const candidate = references[key].get(canonicalJson(style[key] ?? null))
      if (candidate) {
        if (key === 'font') {
          if (candidate.original.font === undefined) delete result.font
          else result.font = cloneJson(candidate.original.font)
        } else if (candidate.original.color === undefined) delete result.color
        else result.color = cloneJson(candidate.original.color)
      }
    }
    return result
  }
  // 插入内容沿光标相邻样式继承；替换内容只复用显示值相同的引用，实际改色/改字体仍保存新值。
  const edited = styles.filter((entry) => entry.start < oldEnd && entry.end > prefix)
  const insertion = [
    ...styles.filter((entry) => entry.start < prefix && entry.end >= prefix),
    ...styles.filter((entry) => entry.start <= prefix && entry.end > prefix),
  ]
  const result = cloneJson(current)
  let offset = 0,
    styleIndex = 0
  for (const [index, paragraph] of result.paragraphs.entries()) {
    if (index) offset++
    paragraph.runs = paragraph.runs.flatMap((run) => {
      if (run.kind !== 'text') {
        offset++
        return [run]
      }
      const end = offset + run.text.length,
        runs: typeof paragraph.runs = []
      let position = offset
      while (position < end) {
        let limit: number, candidates: typeof styles
        if (position >= prefix && position < newEnd) {
          limit = Math.min(end, newEnd)
          candidates = edited.length ? edited : insertion
        } else {
          const originalOffset = position < prefix ? position : position + oldEnd - newEnd
          while (styles[styleIndex]?.end <= originalOffset) styleIndex++
          const entry = styles[styleIndex]
          candidates = entry?.start <= originalOffset ? [entry] : []
          limit = Math.min(
            end,
            position < prefix ? prefix : end,
            entry
              ? position + (entry.start > originalOffset ? entry.start : entry.end) - originalOffset
              : end
          )
        }
        // 原生编辑器可能合并同色span；拆回来源边界，防止同色的主题引用和固定色相互覆盖。
        const text = run.text.slice(position - offset, limit - offset),
          runStyle = restore(run.runStyle, candidates),
          last = runs[runs.length - 1]
        if (last?.kind === 'text' && canonicalJson(last.runStyle) === canonicalJson(runStyle))
          last.text += text
        else
          runs.push({
            ...run,
            runId: runs.length ? crypto.randomUUID() : run.runId,
            text,
            runStyle,
          })
        position = limit
      }
      offset = end
      return runs
    })
  }
  return result
}

/** 只接受PPTist富文本的受控标记，解析发生在惰性文档中；输出仍是逻辑段落与run。 */
export function textFromHtml(
  html: string,
  original: DocWriteTextContent,
  scale: number
): DocWriteTextContent {
  if (html.length > 2_000_000) return unsupported(translate('内容超出解析预算'))
  if (/<\/?\s*(?:script|style|iframe|object|embed|img|svg|math|link|meta)\b/i.test(html))
    return unsupported(translate('包含外部或可执行标记'))
  const parsed = new DOMParser().parseFromString(html, 'text/html')
  const allowed = new Set([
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
  const runCss = new Set([
    'font-family',
    'font-size',
    'font-weight',
    'font-style',
    'color',
    'letter-spacing',
    'text-decoration',
    'text-decoration-line',
    'text-decoration-style',
    'white-space',
    'white-space-collapse',
    'text-wrap-mode',
    'white-space-trim',
  ])
  const blockCss = new Set([
    'text-align',
    'text-align-all',
    'text-align-last',
    'direction',
    'margin-left',
    'text-indent',
    'margin-top',
    'margin-bottom',
    'line-height',
  ])
  for (const element of Array.from(parsed.body.querySelectorAll('*'))) {
    if (!allowed.has(element.tagName))
      unsupported(translate('标记{value1}', { value1: element.tagName }))
    for (const attribute of Array.from(element.attributes))
      if (attribute.name !== 'style')
        unsupported(translate('属性{value1}', { value1: attribute.name }))
    const style = (element as HTMLElement).style
    // 没有制表符时，制表间距不影响当前文本，不进入文稿排版协议。
    if (!element.textContent?.includes('\t')) style.removeProperty('tab-size')
    // CSS文本对齐可展开成两个长属性；独立末行对齐不能投影为段落的整体对齐。
    const lastAlignment = style.getPropertyValue('text-align-last')
    if (lastAlignment && lastAlignment !== 'auto') unsupported(translate('独立末行对齐'))
    // 文稿逻辑文本保留空格和显式换行，只接受相同的保留空白、自然换行语义。
    if (
      (style.whiteSpace && style.whiteSpace !== 'pre-wrap') ||
      (style.getPropertyValue('white-space-collapse') &&
        style.getPropertyValue('white-space-collapse') !== 'preserve') ||
      (style.getPropertyValue('text-wrap-mode') &&
        style.getPropertyValue('text-wrap-mode') !== 'wrap') ||
      (style.getPropertyValue('white-space-trim') &&
        style.getPropertyValue('white-space-trim') !== 'none')
    )
      unsupported(translate('不能映射的空白或换行规则'))
    for (const property of Array.from(style))
      if (
        !runCss.has(property) &&
        !(['P', 'DIV'].includes(element.tagName) && blockCss.has(property))
      )
        unsupported(translate('样式{value1}', { value1: property }))
    if (/url\s*\(|expression\s*\(|[<>]/i.test(element.getAttribute('style') ?? ''))
      unsupported(translate('外部或动态样式'))
  }
  const px = (value: string): number => {
    if (!/^-?(?:\d+(?:\.\d+)?|\.\d+)px$/.test(value)) return unsupported(translate('非像素尺寸'))
    return parseFloat(value) / scale
  }
  const paragraphs: DocWriteTextContent['paragraphs'] = []
  const blocks = Array.from(parsed.body.childNodes)
  const nodes =
    blocks.length &&
    blocks.every(
      (node) =>
        node.nodeType === Node.ELEMENT_NODE && ['P', 'DIV'].includes((node as Element).tagName)
    )
      ? blocks
      : [parsed.body]
  for (const [paragraphIndex, block] of nodes.entries()) {
    const previous = original.paragraphs[paragraphIndex]
    const paragraphStyle = cloneJson(previous?.paragraphStyle ?? {})
    const style = block instanceof HTMLElement ? block.style : null
    if (style) {
      // ProseMirror省略默认left；把它当作清空会触发无关正文重写并持久化CSS字号舍入。
      const alignment = style.getPropertyValue('text-align-all') || style.textAlign
      if (alignment) paragraphStyle.alignment = alignment as 'left'
      else if (paragraphStyle.alignment && paragraphStyle.alignment !== 'left')
        paragraphStyle.alignment = 'left'
      if (style.direction) paragraphStyle.direction = style.direction as 'ltr'
      if (style.marginLeft) paragraphStyle.indent = px(style.marginLeft)
      if (style.textIndent) paragraphStyle.firstLineIndent = px(style.textIndent)
      // 框级间距由PPTist保存，HTML未表达时须保留基线，不能把清理后的HTML当成清除排版。
      if (style.marginTop) paragraphStyle.spaceBefore = px(style.marginTop)
      if (style.marginBottom) paragraphStyle.spaceAfter = px(style.marginBottom)
      if (style.lineHeight)
        paragraphStyle.lineSpacing = style.lineHeight.endsWith('px')
          ? { kind: 'exact', value: px(style.lineHeight) }
          : { kind: 'multiple', value: Number(style.lineHeight) }
    }
    const runs: DocWriteTextContent['paragraphs'][number]['runs'] = []
    const walk = (node: Node, inherited: DocWriteRunStyle) => {
      if (node.nodeType === Node.TEXT_NODE) {
        if (!node.textContent) return
        const old = previous?.runs[runs.length]
        const runStyle = cloneJson(inherited)
        // ProseMirror保留粗体而不保留轴CSS，回读时同步冗余wght，避免取消粗体仍使用旧700轴。
        if (runStyle.fontAxes?.length === 1 && runStyle.fontAxes[0].tag === 'wght')
          runStyle.fontAxes[0].value = runStyle.fontWeight ?? (runStyle.bold ? 700 : 400)
        runs.push({
          kind: 'text',
          runId: old?.runId ?? crypto.randomUUID(),
          text: node.textContent,
          runStyle,
        })
        return
      }
      if (!(node instanceof HTMLElement)) return
      if (node.tagName === 'BR') {
        // ProseMirror以单个br表示空段落，不将占位符变成多一行正文。
        if (
          node.parentElement?.childNodes.length === 1 &&
          ['P', 'DIV'].includes(node.parentElement.tagName)
        )
          return
        runs.push({
          kind: 'hard_break',
          runId: previous?.runs[runs.length]?.runId ?? crypto.randomUUID(),
        })
        return
      }
      const next = cloneJson(inherited),
        css = node.style
      if (node.tagName === 'B' || node.tagName === 'STRONG') {
        next.bold = true
        next.fontWeight = 700
      }
      if (node.tagName === 'I' || node.tagName === 'EM') next.italic = true
      if (node.tagName === 'U') next.underline = 'single'
      if (['S', 'STRIKE', 'DEL'].includes(node.tagName)) next.strike = true
      if (css.fontFamily)
        next.font = {
          kind: 'explicit',
          fontFamily: css.fontFamily.replace(/^['"]|['"]$/g, ''),
          fontAssetRef: null,
        }
      if (css.fontSize) next.fontSize = px(css.fontSize)
      if (css.fontWeight) {
        next.bold = css.fontWeight === 'bold' || Number(css.fontWeight) >= 600
        next.fontWeight =
          css.fontWeight === 'bold'
            ? 700
            : css.fontWeight === 'normal'
              ? 400
              : Number(css.fontWeight)
      }
      if (css.fontStyle) next.italic = css.fontStyle === 'italic'
      if (css.letterSpacing) next.characterSpacing = px(css.letterSpacing)
      if (css.color) {
        const match = css.color.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/)
        if (!match) unsupported(translate('颜色未归一化'))
        next.color = {
          kind: 'srgb',
          value: `#${[match![1], match![2], match![3]].map((value) => Number(value).toString(16).padStart(2, '0')).join('')}`,
          alpha: match![4] ? Number(match![4]) : 1,
        }
      }
      if (css.textDecoration || css.textDecorationLine) {
        const decoration = css.textDecoration || css.textDecorationLine
        next.underline = decoration.includes('underline')
          ? css.textDecorationStyle === 'double'
            ? 'double'
            : 'single'
          : 'none'
        next.strike = decoration.includes('line-through')
      }
      Array.from(node.childNodes).forEach((child) => walk(child, next))
    }
    // 未表达的language等属性沿原run保留；可见样式由本次HTML重新构造，移除加粗不能被旧样式恢复。
    const base = cloneJson(previous?.runs[0]?.kind === 'text' ? previous.runs[0].runStyle : {})
    for (const key of [
      'font',
      'fontSize',
      'bold',
      'italic',
      'underline',
      'strike',
      'color',
      'characterSpacing',
      'fontWeight',
    ] as const)
      delete base[key]
    walk(block, base)
    paragraphs.push({
      paragraphId: previous?.paragraphId ?? crypto.randomUUID(),
      paragraphStyle,
      runs,
    })
  }
  return { textFrame: cloneJson(original.textFrame), paragraphs }
}

/** 导入时PPTist的框级排版与默认字体是独立字段，必须显式落到权威文本模型。 */
export function importShapeText(
  text: ShapeText,
  context: {
    scale: number
    color(value: string): DocWriteSrgbColor
    reject(message: string): never
  }
): DocWriteTextContent {
  const { scale, color: storedColor, reject: fail } = context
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
      return fail(translate('形状内文字字段尚未映射：{value1}', { value1: key }))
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
