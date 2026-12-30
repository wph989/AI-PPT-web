import type pptxgen from 'pptxgenjs'
import type { DocWriteObjectStyle, DocWriteTextContent, DocumentModel } from '@aippt/protocol/types'
import { exportColor, exportRunStyle, exportText } from '@aippt/protocol/export-normalization'

/** 冻结正文直接映射到同一PPTist导出器的文字参数，避免HTML解析吞掉空白、空段和硬换行。 */
export function documentText(
  content: DocWriteTextContent,
  model: DocumentModel,
  table = false
): pptxgen.TextProps[] {
  const runs: pptxgen.TextProps[] = []
  content.paragraphs.forEach((paragraph, index) => {
    if (index && runs.length)
      runs[runs.length - 1].options = { ...runs[runs.length - 1].options, breakLine: true }
    const paragraphOptions: pptxgen.TextPropsOptions = {
      align: paragraph.paragraphStyle.alignment ?? 'left',
      paraSpaceBefore: paragraph.paragraphStyle.spaceBefore ?? 0,
      paraSpaceAfter: paragraph.paragraphStyle.spaceAfter ?? 0,
      lineSpacingMultiple: paragraph.paragraphStyle.lineSpacing?.value ?? 1,
    }
    for (const run of paragraph.runs) {
      if (run.kind === 'hard_break') {
        runs.push({ text: '', options: { ...paragraphOptions, breakLine: true } })
        continue
      }
      const style = exportRunStyle(run.runStyle, model, table)
      runs.push({
        text: exportText(run.text),
        options: {
          ...paragraphOptions,
          fontFace: style.font,
          fontSize: style.size,
          color: style.color.rgb,
          transparency: (1 - style.color.alpha) * 100,
          bold: style.bold,
          italic: style.italic,
          strike: style.strike ? 'sngStrike' : false,
          underline: {
            style:
              style.underline === 'single' ? 'sng' : style.underline === 'double' ? 'dbl' : 'none',
          },
          charSpacing: style.spacing,
        },
      })
    }
    if (!paragraph.runs.length) runs.push({ text: '', options: paragraphOptions })
  })
  return runs
}

// SVG 单行文本框按浏览器实测宽度贴边。办公软件的字宽舍入会把末字挤到下一行。
function isTightSingleLine(runs: pptxgen.TextProps[], geometry: { width: number; height: number }) {
  if (runs.length !== 1) return false
  const { text, options } = runs[0]
  if (
    !text ||
    /[\r\n\t]/.test(text) ||
    !options?.fontSize ||
    !options.fontFace ||
    options.breakLine ||
    options.charSpacing ||
    options.paraSpaceBefore ||
    options.paraSpaceAfter ||
    options.italic
  )
    return false
  const height = options.fontSize * (options.lineSpacingMultiple ?? 1)
  if (Math.abs(height - geometry.height) > 0.01) return false
  const context = document.createElement('canvas').getContext('2d')
  if (!context) return false
  context.font = `${options.bold ? 700 : 400} ${options.fontSize}px ${JSON.stringify(options.fontFace)}`
  return Math.abs(context.measureText(text).width - geometry.width) <= 0.01
}

export function documentTextFrame(
  content: DocWriteTextContent,
  textBox?: { runs: pptxgen.TextProps[]; geometry: { width: number; height: number } }
): pptxgen.TextPropsOptions {
  const frame = content.textFrame
  return {
    wrap: !(
      textBox &&
      frame.direction === 'horizontal' &&
      Object.values(frame.margins).every((value) => value === 0) &&
      isTightSingleLine(textBox.runs, textBox.geometry)
    ),
    margin: [frame.margins.left, frame.margins.right, frame.margins.bottom, frame.margins.top],
    valign: frame.verticalAlign,
    vert:
      frame.direction === 'horizontal'
        ? 'horz'
        : frame.direction === 'vertical'
          ? 'eaVert'
          : 'vert270',
    fit: 'resize',
  }
}

export function documentShadow(
  style: DocWriteObjectStyle,
  model: DocumentModel
): pptxgen.ShadowProps | undefined {
  if (!style.shadow) return undefined
  const { offset, blur, color } = style.shadow,
    resolved = exportColor(color, model)
  return {
    type: 'outer',
    color: resolved.rgb,
    opacity: resolved.alpha,
    blur,
    offset: Math.hypot(offset.x, offset.y),
    angle: ((Math.atan2(offset.y, offset.x) * 180) / Math.PI + 360) % 360,
  }
}
