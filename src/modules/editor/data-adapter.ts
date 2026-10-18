import type {
  DocWriteChartContent,
  DocWriteColor,
  DocWriteFontReference,
  DocWriteTableContent,
  DocWriteTextContent,
  DocWriteTextRun,
} from '@aippt/protocol/types'
import { cloneJson, canonicalJson } from '@aippt/protocol/json'
import tinycolor from 'tinycolor2'
import type { ChartData, ChartType, TableCell } from '../../types/slides'

const fail = (message: string): never => {
  throw new Error(`原生数据适配失败：${message}`)
}
export const logicalText = (text: DocWriteTextContent): string =>
  text.paragraphs
    .map((paragraph) =>
      paragraph.runs.map((run) => (run.kind === 'hard_break' ? '\n' : run.text)).join('')
    )
    .join('\n')

export function categoryChartView(content: DocWriteChartContent): {
  chartType: ChartType
  data: ChartData
} {
  if (!('categories' in content)) return fail('散点和气泡图须使用专用数据适配。')
  // 原生视图按系列数显示底部图例并固定显示数值，尚未映射的语义不能被默认样式掩盖。
  if (
    !['bar', 'column', 'line', 'area'].includes(content.chartType) ||
    content.legend.visible !== content.series.length > 1 ||
    content.legend.position !== 'bottom' ||
    !content.labels.visible ||
    !content.labels.showValue ||
    content.labels.showSeries ||
    content.labels.showCategory ||
    content.labels.showPercent
  )
    return fail('此图例、标签或图表类型尚未完成原生往返映射。')
  if (
    content.unit ||
    !['', 'General'].includes(content.numberFormat) ||
    content.axes.some(
      (axis) =>
        axis.title ||
        axis.min !== null ||
        axis.max !== null ||
        axis.scale !== 'linear' ||
        !axis.visible
    )
  )
    return fail('自定义单位、坐标轴和数值格式尚未完成视觉映射。')
  const types: Record<typeof content.chartType, ChartType> = {
    bar: 'column',
    column: 'bar',
    line: 'line',
    area: 'area',
    pie: 'pie',
    doughnut: 'ring',
    radar: 'radar',
  }
  return {
    chartType: types[content.chartType],
    data: {
      labels: content.categories.map((category) => category.label),
      legends: content.series.map((series) => series.name),
      series: content.series.map((series) =>
        content.categories.map((category) => {
          const point = series.points.find((value) => value.categoryId === category.categoryId)
          if (!point || point.value === null) return fail('缺失数值不能在编辑器中伪装为零。')
          return point.value
        })
      ),
    },
  }
}

/** 位置对应编辑器表格的同一数据行列；结构变化单独拒绝，不能为旧事实悄悄重新分配身份。 */
export function categoryChartFromView(
  original: DocWriteChartContent,
  chartType: ChartType,
  data: ChartData
): DocWriteChartContent {
  if (!('categories' in original)) return fail('此图表尚未接通。')
  const result = cloneJson(original),
    expected = categoryChartView(original)
  if (chartType !== expected.chartType) return fail('图表类型变化须专用转换。')
  if (
    data.labels.length !== original.categories.length ||
    data.legends.length !== original.series.length ||
    data.series.length !== original.series.length ||
    data.series.some(
      (series) =>
        series.length !== original.categories.length ||
        series.some((value) => !Number.isFinite(value))
    )
  )
    return fail('图表行列增删或非有限数值尚未完成身份映射。')
  result.categories.forEach((category, index) => {
    category.label = data.labels[index]
  })
  result.series.forEach((series, index) => {
    series.name = data.legends[index]
    for (const point of series.points)
      point.value =
        data.series[index][
          original.categories.findIndex((category) => category.categoryId === point.categoryId)
        ]
  })
  return result
}

type TableViewOptions = {
  scale?: number
  color?: (value: DocWriteColor) => string
  font?: (value: DocWriteFontReference) => string
}

const cellColor = (value: DocWriteColor): string => {
  if (value.kind !== 'srgb') return fail('主题颜色需要文稿环境。')
  return tinycolor(value.value).setAlpha(value.alpha).toRgbString()
}

/** 仅投影PPTist表格可逆表达的统一单元格样式；不支持的边框/边距继续拒绝。 */
export function tableDataView(
  content: DocWriteTableContent,
  options: TableViewOptions = {}
): TableCell[][] {
  return content.rows.map((row) =>
    content.columns.map((column) => {
      const cell = content.cells.find(
        (item) => item.rowId === row.rowId && item.columnId === column.columnId
      )
      if (!cell) return fail('表格缺少单元格。')
      const paragraphs = cell.text.paragraphs
      const firstParagraph = paragraphs[0]
      if (cell.style.margins && Object.values(cell.style.margins).some((value) => value !== 0))
        return fail('单元格内边距尚未完成原生映射。')
      if (
        cell.style.borderTop ||
        cell.style.borderRight ||
        cell.style.borderBottom ||
        cell.style.borderLeft
      )
        return fail('单元格独立边框尚未完成原生映射。')
      if (cell.style.numberFormat) return fail('单元格自定义数字格式尚未完成原生映射。')
      const textRuns = paragraphs.flatMap((paragraph) =>
        paragraph.runs.filter((run): run is DocWriteTextRun => run.kind === 'text')
      )
      const firstRun = textRuns[0]
      if (
        textRuns.some((run) => JSON.stringify(run.runStyle) !== JSON.stringify(firstRun?.runStyle))
      )
        return fail('单元格多种文字样式须使用完整文本适配。')
      if (
        paragraphs.some(
          (paragraph) =>
            paragraph.paragraphStyle.alignment !== firstParagraph?.paragraphStyle.alignment
        )
      )
        return fail('单元格多种段落对齐方式尚未完成原生映射。')
      const runStyle = firstRun?.runStyle
      if (cell.style.fill && !['none', 'solid'].includes(cell.style.fill.kind))
        return fail('单元格填充尚未完成原生映射。')
      if (
        cell.text.textFrame.direction !== 'horizontal' ||
        Object.values(cell.text.textFrame.margins).some((value) => value !== 0)
      )
        return fail('单元格文字方向或边距尚未完成原生映射。')
      if (
        paragraphs.some((paragraph) =>
          Object.entries(paragraph.paragraphStyle).some(
            ([key, value]) => key !== 'alignment' && value !== null && value !== undefined
          )
        )
      )
        return fail('单元格段落排版尚未完成原生映射。')
      if (
        runStyle &&
        (runStyle.underline === 'double' ||
          runStyle.characterSpacing ||
          runStyle.baselineOffset ||
          runStyle.fontAxes?.length ||
          (runStyle.fontWeight && ![400, 700].includes(runStyle.fontWeight)))
      )
        return fail('单元格特殊文字样式尚未完成原生映射。')
      const fontName = runStyle?.font && options.font ? options.font(runStyle.font) : undefined
      const style: TableCell['style'] = {
        ...(cell.style.fill?.kind === 'solid'
          ? { backcolor: (options.color ?? cellColor)(cell.style.fill.color) }
          : {}),
        vAlign: cell.style.verticalAlign ?? cell.text.textFrame.verticalAlign,
        ...(runStyle?.bold || runStyle?.fontWeight === 700 ? { bold: true } : {}),
        ...(runStyle?.italic ? { em: true } : {}),
        ...(runStyle?.underline && runStyle.underline !== 'none' ? { underline: true } : {}),
        ...(runStyle?.strike ? { strikethrough: true } : {}),
        ...(runStyle?.color ? { color: (options.color ?? cellColor)(runStyle.color) } : {}),
        ...(runStyle?.fontSize
          ? { fontsize: `${runStyle.fontSize * (options.scale ?? 1)}px` }
          : {}),
        ...(fontName
          ? { fontname: fontName }
          : runStyle?.font?.kind === 'explicit'
            ? { fontname: runStyle.font.fontFamily }
            : {}),
        ...(firstParagraph?.paragraphStyle.alignment
          ? { align: firstParagraph.paragraphStyle.alignment }
          : {}),
      }
      const merge = content.merges.find((item) => item.anchorCellId === cell.cellId)
      return {
        id: cell.cellId,
        colspan: merge?.columnSpan ?? 1,
        rowspan: merge?.rowSpan ?? 1,
        text: logicalText(cell.text),
        ...(Object.keys(style).length ? { style } : {}),
      }
    })
  )
}

function replaceCellText(original: DocWriteTextContent, value: string): DocWriteTextContent {
  const result = cloneJson(original),
    first = original.paragraphs[0],
    firstRun = first?.runs.find((run) => run.kind === 'text')
  result.paragraphs = value.split('\n').map((text, index) => ({
    paragraphId: original.paragraphs[index]?.paragraphId ?? crypto.randomUUID(),
    paragraphStyle: cloneJson(
      original.paragraphs[index]?.paragraphStyle ?? first?.paragraphStyle ?? {}
    ),
    runs: [
      {
        kind: 'text',
        runId: original.paragraphs[index]?.runs[0]?.runId ?? crypto.randomUUID(),
        text,
        runStyle: cloneJson(firstRun?.kind === 'text' ? firstRun.runStyle : {}),
      },
    ],
  }))
  return result
}

export function tableDataFromView(
  original: DocWriteTableContent,
  data: TableCell[][],
  options: TableViewOptions = {},
  projected?: TableCell[][]
): DocWriteTableContent {
  const expected = projected ?? tableDataView(original, options),
    result = cloneJson(original)
  if (data.length !== expected.length || data.some((row) => row.length !== original.columns.length))
    return fail('表格行列增删尚需稳定身份适配。')
  for (const [rowIndex, row] of data.entries())
    for (const [columnIndex, value] of row.entries()) {
      const prior = expected[rowIndex][columnIndex]
      if (value.id !== prior.id) return fail('单元格身份或位置变化。')
      if (
        Object.keys(value).some(
          (key) => !['id', 'colspan', 'rowspan', 'text', 'style'].includes(key)
        ) ||
        Object.keys(value.style ?? {}).some(
          (key) =>
            ![
              'bold',
              'em',
              'underline',
              'strikethrough',
              'color',
              'backcolor',
              'fontsize',
              'fontname',
              'align',
              'vAlign',
            ].includes(key)
        )
      )
        return fail('单元格包含未映射字段。')
      if (value.style && value.style.fontname) {
        if (!/^[\p{L}\p{N}\s,_-]+$/u.test(value.style.fontname)) return fail('单元格字体名称无效。')
      }
      if (value.colspan !== prior.colspan || value.rowspan !== prior.rowspan)
        return fail('合并结构变化须经专用适配。')
      if (value.text === prior.text) continue
      const cell = result.cells.find((item) => item.cellId === value.id)!
      // 依据原类型更新数值；不能用parseFloat把“12万元”或空字符串悄悄改成12或0。
      if (cell.value.kind === 'number') {
        if (
          !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value.text.trim()) ||
          !Number.isFinite(Number(value.text))
        )
          return fail('数值单元格必须保留明确的有限数值。')
        cell.value.value = Number(value.text)
      } else if (cell.value.kind === 'boolean') {
        if (!['true', 'false'].includes(value.text)) return fail('布尔单元格只能保存true或false。')
        cell.value.value = value.text === 'true'
      } else cell.value = value.text ? { kind: 'text', value: value.text } : { kind: 'blank' }
      cell.text = replaceCellText(cell.text, value.text)
      // 样式与正文分别写入，保留原单元格值类型及段落/run身份。
    }
  for (const [rowIndex, row] of data.entries())
    for (const [columnIndex, value] of row.entries()) {
      const prior = expected[rowIndex][columnIndex]
      const cell = result.cells.find((item) => item.cellId === value.id)!
      if (JSON.stringify(value.style ?? {}) === JSON.stringify(prior.style ?? {})) continue
      const style = value.style ?? {}
      const parseColor = (value: string): DocWriteColor => {
        const parsed = tinycolor(value)
        if (!parsed.isValid()) return fail('单元格颜色无效。')
        return { kind: 'srgb', value: parsed.toHexString(), alpha: parsed.getAlpha() }
      }
      if (
        style.fontsize &&
        (!/^\d+(?:\.\d+)?px$/.test(style.fontsize) || parseFloat(style.fontsize) <= 0)
      )
        return fail('单元格字号无效。')
      cell.style = {
        ...cell.style,
        fill:
          style.backcolor === prior.style?.backcolor
            ? (cell.style.fill ?? null)
            : style.backcolor
              ? { kind: 'solid', color: parseColor(style.backcolor) }
              : null,
        verticalAlign: style.vAlign ?? null,
        margins: null,
        borderTop: null,
        borderRight: null,
        borderBottom: null,
        borderLeft: null,
        numberFormat: null,
      }
      // 空单元格也需要原生空run承载后续输入样式，不能只在视图中显示已设置。
      if (!cell.text.paragraphs.length)
        cell.text.paragraphs.push({
          paragraphId: crypto.randomUUID(),
          paragraphStyle: {},
          runs: [],
        })
      for (const paragraph of cell.text.paragraphs) {
        paragraph.paragraphStyle.alignment = style.align ?? null
        if (!paragraph.runs.some((run) => run.kind === 'text'))
          paragraph.runs.push({ kind: 'text', runId: crypto.randomUUID(), text: '', runStyle: {} })
        for (const run of paragraph.runs) {
          if (run.kind !== 'text') continue
          run.runStyle = {
            ...run.runStyle,
            bold: style.bold ?? null,
            italic: style.em ?? null,
            underline: style.underline ? 'single' : 'none',
            strike: style.strikethrough ?? null,
            fontWeight: null,
            color:
              style.color === prior.style?.color
                ? (run.runStyle.color ?? null)
                : style.color
                  ? parseColor(style.color)
                  : null,
            fontSize: style.fontsize
              ? Number.parseFloat(style.fontsize) / (options.scale ?? 1)
              : null,
            font:
              style.fontname === prior.style?.fontname
                ? (run.runStyle.font ?? null)
                : style.fontname
                  ? { kind: 'explicit', fontFamily: style.fontname, fontAssetRef: null }
                  : null,
          }
        }
      }
    }
  canonicalJson(result)
  return result
}
