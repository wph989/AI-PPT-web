import { describe, expect, it } from 'vitest'
import type { DocWriteCategoryChartContent, DocWriteTableContent } from '@aippt/protocol/types'
import { cloneJson } from '@aippt/protocol/json'
import {
  categoryChartFromView,
  categoryChartView,
  tableDataFromView,
  tableDataView,
} from './data-adapter'

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
function chart(): DocWriteCategoryChartContent {
  return {
    chartType: 'column',
    categories: [{ categoryId: id(1), label: '销量' }],
    series: [
      {
        seriesId: id(2),
        name: '华东',
        points: [{ pointId: id(3), categoryId: id(1), value: 24 }],
        color: null,
      },
    ],
    axes: [],
    legend: { visible: false, position: 'bottom' },
    labels: {
      visible: true,
      showValue: true,
      showSeries: false,
      showCategory: false,
      showPercent: false,
    },
    numberFormat: 'General',
    unit: null,
  }
}
function table(): DocWriteTableContent {
  return {
    rows: [{ rowId: id(10), height: 30 }],
    columns: [{ columnId: id(11), width: 200 }],
    merges: [],
    cells: [
      {
        cellId: id(12),
        rowId: id(10),
        columnId: id(11),
        value: { kind: 'number', value: 12 },
        style: {},
        text: {
          paragraphs: [
            {
              paragraphId: id(13),
              paragraphStyle: {},
              runs: [{ kind: 'text', runId: id(14), text: '12', runStyle: {} }],
            },
          ],
          textFrame: {
            margins: { top: 0, left: 0, right: 0, bottom: 0 },
            verticalAlign: 'top',
            direction: 'horizontal',
            overflow: 'error',
          },
        },
      },
    ],
  }
}
describe('PPTist原生表格与图表数据', () => {
  it('统一单元格样式保存保留数值与稳定身份，透明颜色和小数字号不丢失', () => {
    const original = table()
    const data = tableDataView(original)
    data[0][0].style = {
      bold: true,
      em: true,
      underline: true,
      strikethrough: true,
      fontsize: '18.75px',
      fontname: '微软雅黑',
      align: 'center',
      vAlign: 'bottom',
      color: '#ffffff',
      backcolor: 'rgba(49,87,213,0.5)',
    }
    const changed = tableDataFromView(original, data, { scale: 1.25 })
    expect(changed.cells[0].value).toEqual(original.cells[0].value)
    expect(changed.cells[0].text.paragraphs[0].runs[0]).toMatchObject({
      runId: id(14),
      text: '12',
      runStyle: { fontSize: 15, bold: true, italic: true, strike: true },
    })
    expect(changed.cells[0].style.fill).toEqual({
      kind: 'solid',
      color: { kind: 'srgb', value: '#3157d5', alpha: 0.5 },
    })
    const reopened = tableDataView(changed, { scale: 1.25 })
    expect(reopened[0][0].style).toMatchObject({
      fontsize: '18.75px',
      vAlign: 'bottom',
      strikethrough: true,
    })
    expect(tableDataFromView(changed, reopened, { scale: 1.25 })).toEqual(changed)
  })
  it('不支持的局部富文本、边距、渐变、非法字号和未知样式字段不静默保存', () => {
    const original = table()
    const data = tableDataView(original)
    data[0][0].style = { fontsize: '12万元' }
    expect(() => tableDataFromView(original, data)).toThrow('字号')
    data[0][0].style = { fontsize: '18px', ...{ evil: true } }
    expect(() => tableDataFromView(original, data)).toThrow('未映射字段')
    original.cells[0].text.textFrame.margins.left = 2
    expect(() => tableDataView(original)).toThrow('边距')
    original.cells[0].text.textFrame.margins.left = 0
    original.cells[0].text.paragraphs[0].runs.push({
      kind: 'text',
      runId: id(99),
      text: '万元',
      runStyle: { bold: true },
    })
    expect(() => tableDataView(original)).toThrow('多种文字样式')
  })
  it('合并单元格改数值保留覆盖位置与原始身份，空格子样式可保存复开', () => {
    const original = table()
    original.columns.push({ columnId: id(15), width: 100 })
    const blank = cloneJson(original.cells[0])
    blank.cellId = id(16)
    blank.columnId = id(15)
    blank.value = { kind: 'blank' }
    blank.text.paragraphs = []
    original.cells.push(blank)
    original.merges.push({ anchorCellId: id(12), rowSpan: 1, columnSpan: 2 })
    const data = tableDataView(original)
    expect(data[0][0].colspan).toBe(2)
    data[0][0].text = '24'
    data[0][1].style = { bold: true }
    const saved = tableDataFromView(original, data)
    expect(saved.merges).toEqual(original.merges)
    expect(saved.cells.map((cell) => cell.cellId)).toEqual([id(12), id(16)])
    expect(saved.cells[1].value).toEqual({ kind: 'blank' })
    expect(tableDataView(saved)[0][1].style?.bold).toBe(true)
    expect(tableDataFromView(saved, tableDataView(saved))).toEqual(saved)
  })
  it('柱状图方向按PPTist映射，改标签和数值保留系列、分类和point稳定身份', () => {
    const original = chart(),
      view = categoryChartView(original)
    expect(view.chartType).toBe('bar')
    view.data.labels[0] = '收入'
    view.data.legends[0] = '华南'
    view.data.series[0][0] = 32
    const changed = categoryChartFromView(original, view.chartType, view.data)
    expect('categories' in changed && changed.categories[0].categoryId).toBe(id(1))
    expect(changed.series[0].seriesId).toBe(id(2))
    expect(changed.series[0].points[0]).toMatchObject({ pointId: id(3), value: 32 })
    expect(original.series[0].points[0].value).toBe(24)
  })
  it('缺失数据不得变零，单位和图表结构变更尚未映射时拒绝', () => {
    const original = chart(),
      missing = cloneJson(original)
    missing.series[0].points[0].value = null
    expect(() => categoryChartView(missing)).toThrow('不能在编辑器中伪装为零')
    const unit = cloneJson(original)
    unit.unit = '万元'
    expect(() => categoryChartView(unit)).toThrow('单位')
    const labels = cloneJson(original)
    labels.labels.showValue = false
    expect(() => categoryChartView(labels)).toThrow('图例、标签')
    const view = categoryChartView(original)
    view.data.series[0].push(5)
    expect(() => categoryChartFromView(original, view.chartType, view.data)).toThrow('行列增删')
  })
  it('数值表格改数据保持原类型、行列及单元格身份，不把12万元解析成12', () => {
    const original = table(),
      data = tableDataView(original)
    data[0][0].text = '3.5e2'
    const changed = tableDataFromView(original, data)
    expect(changed.cells[0].value).toEqual({ kind: 'number', value: 350 })
    expect(changed.cells[0].cellId).toBe(id(12))
    expect(changed.cells[0].text.paragraphs[0].runs[0].runId).toBe(id(14))
    data[0][0].text = '12万元'
    expect(() => tableDataFromView(original, data)).toThrow('明确的有限数值')
    data[0][0].text = ''
    expect(() => tableDataFromView(original, data)).toThrow()
    expect(original.cells[0].value).toEqual({ kind: 'number', value: 12 })
  })
  it('表格原始身份、合并和行列受到保护，未改数据完整往返', () => {
    const original = table(),
      view = tableDataView(original)
    expect(tableDataFromView(original, view)).toEqual(original)
    view[0][0].rowspan = 2
    expect(() => tableDataFromView(original, view)).toThrow('合并结构')
    view[0][0].rowspan = 1
    view[0][0].id = id(30)
    expect(() => tableDataFromView(original, view)).toThrow('身份或位置')
  })
})
