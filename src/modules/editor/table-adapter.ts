import { translate } from './messages'
import type {
  DocWriteTableContent,
  DocWriteTableElement,
  DocWriteTextContent,
} from '@aippt/protocol/types'
import { canonicalJson, cloneJson } from '@aippt/protocol/json'
import tinycolor from 'tinycolor2'
import type { PPTTableElement, TableCell, TableTheme } from '../../types/slides'
import { tableDataFromView } from './data-adapter'

export type DataIdentity = (key: string) => string

/** 将原生主题的实际单元格底色落盘，刷新后不依赖临时的CSS主题状态。 */
function tableViewData(view: PPTTableElement): TableCell[][] {
  return view.data.map((row, rowIndex) =>
    row.map((cell, columnIndex) => {
      const value = cloneJson(cell)
      if (!view.theme) return value
      const theme = view.theme
      const header =
        (theme.rowHeader && rowIndex === 0) ||
        (theme.rowFooter && rowIndex === view.data.length - 1) ||
        (theme.colHeader && columnIndex === 0) ||
        (theme.colFooter && columnIndex === row.length - 1)
      const background = tinycolor(value.style?.backcolor ?? theme.color)
      if (!background.isValid()) throw new Error(translate('表格主题颜色无效。'))
      const alpha =
        value.style?.backcolor || header ? background.getAlpha() : rowIndex % 2 ? 0.3 : 0.1
      // 原生主题在白色表格底面上绘制半透明条纹；固化合成色后，叠放或换页面背景仍保持原观感。
      value.style = {
        ...value.style,
        backcolor: tinycolor.mix('#fff', background.setAlpha(1), alpha * 100).toRgbString(),
      }
      return value
    })
  )
}

/** 主题作为一次整表样式命令保存，覆盖旧底色并选择可读文字色，避免刷新后出现失真的主题开关。 */
export function applyTableTheme(view: PPTTableElement, theme: TableTheme): TableCell[][] {
  const data = view.data.map((row) =>
    row.map((cell) => {
      const value = cloneJson(cell)
      if (value.style) delete value.style.backcolor
      return value
    })
  )
  return tableViewData({ ...view, data, theme }).map((row) =>
    row.map((cell) => ({
      ...cell,
      style: {
        ...cell.style,
        color: tinycolor
          .mostReadable(cell.style!.backcolor!, ['#ffffff', '#202a36'])!
          .toHexString(),
      },
    }))
  )
}

function emptyText(key: string, identity: DataIdentity): DocWriteTextContent {
  return {
    paragraphs: [
      {
        paragraphId: identity(`${key}:paragraph`),
        paragraphStyle: {},
        runs: [{ kind: 'text', runId: identity(`${key}:run`), text: '', runStyle: {} }],
      },
    ],
    textFrame: {
      margins: { top: 0, right: 0, bottom: 0, left: 0 },
      verticalAlign: 'top',
      direction: 'horizontal',
      overflow: 'error',
    },
  }
}

/** 行列身份从仍存在的单元格推导，插入/删除不能按数组序号改写相邻单元格身份。 */
function tableContentFromView(
  original: DocWriteTableContent | undefined,
  current: PPTTableElement,
  expected: PPTTableElement | undefined,
  scale: number,
  identity: DataIdentity
): DocWriteTableContent {
  const data = tableViewData(current)
  const columnCount = data[0]?.length ?? 0
  if (!data.length || !columnCount || data.some((row) => row.length !== columnCount))
    throw new Error(translate('表格必须包含完整的行和列。'))
  if (
    data
      .flat()
      .some(
        (cell) =>
          ![cell.rowspan, cell.colspan].every((value) => Number.isInteger(value) && value > 0)
      )
  )
    throw new Error(translate('表格合并范围必须为正整数。'))
  if (
    current.colWidths.length !== columnCount ||
    current.colWidths.some((width) => !Number.isFinite(width) || width <= 0)
  )
    throw new Error(translate('表格列宽无效。'))
  if (!Number.isFinite(current.cellMinHeight) || current.cellMinHeight <= 0)
    throw new Error(translate('表格行高无效。'))
  const cells = new Map(original?.cells.map((cell) => [cell.cellId, cell]))
  if (new Set(data.flat().map((cell) => cell.id)).size !== data.length * columnCount)
    throw new Error(translate('表格单元格身份重复。'))
  const axisId = (axisCells: TableCell[], axis: 'rowId' | 'columnId') => {
    const known = new Set(
      axisCells.flatMap((cell) => (cells.has(cell.id) ? [cells.get(cell.id)![axis]] : []))
    )
    if (known.size > 1) throw new Error(translate('表格单元格身份或位置变化。'))
    return [...known][0] ?? identity(`${current.id}:${axis}:${axisCells[0].id}`)
  }
  const widthsChanged =
    !expected ||
    current.width !== expected.width ||
    JSON.stringify(current.colWidths) !== JSON.stringify(expected.colWidths)
  const rows = data.map((row) => {
    const rowId = axisId(row, 'rowId')
    const prior = original?.rows.find((item) => item.rowId === rowId)
    return {
      rowId,
      height:
        prior && expected?.cellMinHeight === current.cellMinHeight
          ? prior.height
          : current.cellMinHeight / scale,
    }
  })
  const columns = data[0].map((_, index) => {
    const columnId = axisId(
      data.map((row) => row[index]),
      'columnId'
    )
    const prior = original?.columns.find((item) => item.columnId === columnId)
    return {
      columnId,
      width:
        prior && !widthsChanged ? prior.width : (current.colWidths[index] * current.width) / scale,
    }
  })
  if (
    new Set(rows.map((row) => row.rowId)).size !== rows.length ||
    new Set(columns.map((column) => column.columnId)).size !== columns.length
  )
    throw new Error(translate('表格行列身份重复。'))
  const contentMerges: DocWriteTableContent['merges'] = []
  const content: DocWriteTableContent = {
    rows,
    columns,
    merges: [],
    cells: data.flatMap((row, rowIndex) =>
      row.map((cell, columnIndex) => {
        const prior = cells.get(cell.id)
        const rowId = rows[rowIndex].rowId
        const columnId = columns[columnIndex].columnId
        if (prior && (prior.rowId !== rowId || prior.columnId !== columnId))
          throw new Error(translate('表格单元格身份或位置变化。'))
        if (cell.rowspan > 1 || cell.colspan > 1)
          contentMerges.push({
            anchorCellId: cell.id,
            rowSpan: cell.rowspan,
            columnSpan: cell.colspan,
          })
        return prior
          ? cloneJson(prior)
          : {
              cellId: cell.id,
              rowId,
              columnId,
              value: { kind: 'blank' as const },
              text: emptyText(cell.id, identity),
              style: {},
            }
      })
    ),
  }
  content.merges = contentMerges
  // 结构先对齐，再复用严格的文本/样式转换；数值类型和旧段落身份仍由原转换保护。
  const expectedCells = new Map(
    expected
      ? tableViewData(expected)
          .flat()
          .map((cell) => [cell.id, cell])
      : []
  )
  // 旧单元格直接使用带文稿环境的投影，避免重新解析主题字体/颜色时丢失引用。
  const projected = data.map((row) =>
    row.map((cell) => {
      const prior = expectedCells.get(cell.id)
      return {
        id: cell.id,
        colspan: cell.colspan,
        rowspan: cell.rowspan,
        text: prior?.text ?? '',
        style: prior?.style ?? { vAlign: 'top' as const },
      }
    })
  )
  const result = tableDataFromView(content, data, { scale }, projected)
  // 尚未确认的新增段落可能被多次排队转换；同一单元格位置须沿用同一身份。
  for (const cell of result.cells) {
    const prior = cells.get(cell.cellId)
    cell.text.paragraphs.forEach((paragraph, index) => {
      if (prior?.text.paragraphs[index]) return
      paragraph.paragraphId = identity(`${cell.cellId}:paragraph:${index}`)
      paragraph.runs.forEach((run, runIndex) => {
        run.runId = identity(`${cell.cellId}:paragraph:${index}:run:${runIndex}`)
      })
    })
  }
  return result
}

export function tableElementFromView(
  original: DocWriteTableElement,
  current: PPTTableElement,
  expected: PPTTableElement | undefined,
  scale: number,
  identity: DataIdentity
): DocWriteTableElement {
  const keys = [
    'id',
    'type',
    'left',
    'top',
    'width',
    'height',
    'rotate',
    'lock',
    'outline',
    'cellMinHeight',
    'colWidths',
    'data',
    'theme',
  ]
  for (const key of Object.keys(current))
    if (!keys.includes(key))
      throw new Error(translate('此表格字段尚未映射：{value1}', { value1: key }))
  if (expected && current.lock !== expected.lock)
    throw new Error(translate('对象锁定须经受控操作。'))
  const result = cloneJson(original)
  result.content = tableContentFromView(
    expected ? original.content : undefined,
    current,
    expected,
    scale,
    identity
  )
  for (const [key, viewKey] of [
    ['x', 'left'],
    ['y', 'top'],
    ['width', 'width'],
  ] as const)
    if (current[viewKey] !== expected?.[viewKey]) result.geometry[key] = current[viewKey] / scale
  // 原生height是ResizeObserver的布局缓存，编辑态与静态态测量可能不同。
  // 只随真实表格/列宽/边框修改采纳测量值，刷新和历史重放不能产生新操作并清空重做栈。
  if (
    !expected ||
    current.width !== expected.width ||
    canonicalJson(result.content) !== canonicalJson(original.content) ||
    canonicalJson(current.outline ?? null) !== canonicalJson(expected.outline ?? null)
  )
    result.geometry.height = current.height / scale
  if (current.rotate !== expected?.rotate) result.geometry.rotation = current.rotate
  if (JSON.stringify(current.outline) !== JSON.stringify(expected?.outline)) {
    const line = current.outline
    const color = tinycolor(line?.color ?? 'transparent')
    if (!color.isValid() || (line && (!Number.isFinite(line.width) || (line.width ?? 0) < 0)))
      throw new Error(translate('表格边框无效。'))
    result.style.line =
      line?.width && color.getAlpha()
        ? {
            color: { kind: 'srgb', value: color.toHexString(), alpha: color.getAlpha() },
            width: line.width / scale,
            dash: line.style === 'dashed' ? 'dash' : line.style === 'dotted' ? 'dot' : 'solid',
            join: 'miter',
            cap: 'butt',
          }
        : null
  }
  return result
}
