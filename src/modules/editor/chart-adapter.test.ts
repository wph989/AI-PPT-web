// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { cloneJson } from '@aippt/protocol/json'
import { publicValidator } from '@aippt/protocol/validate'
import { documentIssues } from '@aippt/protocol/model'
import { applyDocumentChanges } from '@aippt/protocol/operations'
import { diffDocumentModels } from '@aippt/protocol/diff'
import { CHART_DEFAULT_DATA } from '../../configs/chart'
import type { ChartType, PPTChartElement } from '../../types/slides'
import { browserExportFixture } from '../../../tests/browser-export-fixture'
import { createPptistIdentityMap, fromPptistDocument, toPptistDocument } from './pptist-adapter'
import {
  categoryChartFromView,
  categoryChartView,
  readPptxChartData,
  validateChartData,
} from './chart-adapter'
import type { ScatterChart } from 'pptxtojson'

const types: ChartType[] = ['bar', 'column', 'line', 'area', 'pie', 'ring', 'scatter', 'radar']

it('PPTX逐系列坐标转换保留共享X轴和系列名称，拒绝无法完整表达的数据', () => {
  const chart: ScatterChart = {
    type: 'chart',
    id: 'chart',
    left: 0,
    top: 0,
    width: 100,
    height: 100,
    order: 0,
    chartType: 'scatterChart',
    colors: [],
    data: [
      {
        key: '收入',
        values: [
          { x: 1, y: 2 },
          { x: 3, y: 4 },
        ],
      },
      {
        key: '成本',
        values: [
          { x: 1, y: 5 },
          { x: 3, y: 6 },
        ],
      },
    ],
  }
  expect(readPptxChartData(chart)).toEqual({
    labels: ['坐标1', '坐标2'],
    legends: ['X', '收入', '成本'],
    series: [
      [1, 3],
      [2, 4],
      [5, 6],
    ],
  })
  chart.data[1].values[0].x = 7
  expect(() => readPptxChartData(chart)).toThrow('共享同一X轴')
  expect(() => readPptxChartData({ ...chart, data: [] })).toThrow('缺少数据系列')
  expect(() => readPptxChartData({ ...chart, chartType: 'comboChart', groups: [] })).toThrow(
    '组合图表'
  )
})
const identity = () => {
  const ids = new Map<string, string>()
  return (key: string) => {
    if (!ids.has(key)) ids.set(key, crypto.randomUUID())
    return ids.get(key)!
  }
}
const content = (type: ChartType = 'bar') =>
  categoryChartFromView(undefined, type, cloneJson(CHART_DEFAULT_DATA[type]), identity(), 'new')

describe('图表八种数据及云端保存', () => {
  it.each(types)('%s新建、提交、刷新和未编辑往返保持数据及所有稳定身份', (type) => {
    const model = browserExportFixture().version.snapshot.model,
      view = toPptistDocument(model)
    const element: PPTChartElement = {
      id: 'new-chart',
      type: 'chart',
      chartType: type,
      left: 100,
      top: 80,
      width: 320,
      height: 320,
      rotate: 0,
      themeColors: ['#2563c6', '#c65822'],
      data: cloneJson(CHART_DEFAULT_DATA[type]),
    }
    view.slides[0].elements.push(element)
    const identities = createPptistIdentityMap(),
      edited = fromPptistDocument(model, view, identities)
    const repeated = fromPptistDocument(model, view, identities)
    expect(repeated).toEqual(edited)
    expect(publicValidator.check('DocumentModel', edited)).toEqual([])
    expect(documentIssues(edited)).toEqual([])
    const delta = diffDocumentModels(model, edited, { completeSlideIds: model.slideOrder }),
      saved = applyDocumentChanges(model, delta.basis, delta.changes).model
    const reopened = toPptistDocument(saved)
    expect(fromPptistDocument(saved, reopened)).toEqual(saved)
    const last = reopened.slides[0].elements.at(-1) as PPTChartElement
    expect(last.data.series).toEqual(element.data.series)
    expect(last.data.labels).toEqual(element.data.labels)
    expect(last.themeColors).toEqual(['rgb(37, 99, 198)', 'rgb(198, 88, 34)'])
  })
  it('中间删行、系列重排、改名及增量数据保留原点身份，只为新增数据分配新身份', () => {
    const original = content(),
      view = categoryChartView(original)
    if (!('categories' in original)) throw new Error('分类夹具无效')
    view.data.labels.splice(1, 1)
    view.data.rowIds!.splice(1, 1)
    view.data.series.forEach((series) => series.splice(1, 1))
    view.data.legends.reverse()
    view.data.series.reverse()
    view.data.seriesIds!.reverse()
    view.data.labels[0] = '重命名项目'
    const saved = categoryChartFromView(original, view.chartType, view.data, identity())
    if (!('categories' in saved)) throw new Error('数据类型丢失')
    expect(saved.categories[0].categoryId).toBe(original.categories[0].categoryId)
    expect(saved.series[0].seriesId).toBe(original.series.at(-1)!.seriesId)
    expect(saved.series[0].points[0].pointId).toBe(original.series.at(-1)!.points[0].pointId)
    expect(
      saved.categories.some((category) => category.categoryId === original.categories[1].categoryId)
    ).toBe(false)
    const grown = categoryChartView(saved)
    grown.data.labels.push('新增')
    grown.data.rowIds!.push('new-row')
    grown.data.series.forEach((series) => series.push(75))
    const identify = identity(),
      first = categoryChartFromView(saved, grown.chartType, grown.data, identify)
    expect(categoryChartFromView(saved, grown.chartType, grown.data, identify)).toEqual(first)
    expect(original.categories[0].label).not.toBe('重命名项目')
  })
  it('分类与散点转换明确X/Y角色，保留行名、Y系列及可沿用的point身份', () => {
    const original = content(),
      view = categoryChartView(original),
      scatter = categoryChartFromView(original, 'scatter', view.data, identity())
    expect(scatter.chartType).toBe('scatter')
    const reopened = categoryChartView(scatter)
    expect(reopened.data.labels).toEqual(view.data.labels)
    expect(reopened.data.legends).toEqual(view.data.legends)
    expect(reopened.data.series).toEqual(view.data.series)
    expect(scatter.series[0].points[0].pointId).toBe(original.series[1].points[0].pointId)
    const category = categoryChartFromView(scatter, 'line', reopened.data, identity())
    expect(categoryChartView(category).data.series).toEqual(view.data.series)
    expect(categoryChartFromView(scatter, reopened.chartType, reopened.data)).toEqual(scatter)
  })
  it('完整色板、系列覆盖、文字/网格色和堆叠/平滑保存，单改样式不产生伪transform', () => {
    const model = browserExportFixture().version.snapshot.model,
      view = toPptistDocument(model)
    const chart = view.slides
      .flatMap((slide) => slide.elements)
      .find((element) => element.type === 'chart') as PPTChartElement
    chart.chartType = 'line'
    chart.options = { stack: true, lineSmooth: true }
    chart.textColor = '#123456'
    chart.lineColor = '#b0bfd0'
    chart.themeColors = ['#aa0000', '#00bb00', '#0000cc']
    chart.seriesColors = []
    const next = fromPptistDocument(model, view),
      delta = diffDocumentModels(model, next, { completeSlideIds: model.slideOrder })
    expect(delta.changes.some((change) => change.kind === 'transformElements')).toBe(false)
    const saved = applyDocumentChanges(model, delta.basis, delta.changes).model
    const reopened = toPptistDocument(saved),
      after = reopened.slides
        .flatMap((slide) => slide.elements)
        .find((element) => element.type === 'chart') as PPTChartElement
    expect(after.themeColors).toEqual(
      chart.themeColors.map((color) =>
        color === '#aa0000'
          ? 'rgb(170, 0, 0)'
          : color === '#00bb00'
            ? 'rgb(0, 187, 0)'
            : 'rgb(0, 0, 204)'
      )
    )
    expect(after.options).toEqual(chart.options)
    expect(after.textColor).toBe('rgb(18, 52, 86)')
    expect(after.lineColor).toBe('rgb(176, 191, 208)')
    expect(fromPptistDocument(saved, reopened)).toEqual(saved)
  })
  it('空白、非有限值、饼图多系列/负值、雷达负值及散点缺Y列不能截断或造数', () => {
    const data = cloneJson(CHART_DEFAULT_DATA.bar)
    expect(() => validateChartData('pie', data)).toThrow('一个非负系列')
    expect(() =>
      validateChartData('scatter', { labels: ['一'], legends: ['X'], series: [[4]] })
    ).toThrow('至少一个Y列')
    expect(() =>
      validateChartData('radar', {
        labels: ['一', '二', '三'],
        legends: ['收入'],
        series: [[1, -2, 3]],
      })
    ).toThrow('非负')
    data.series[0][0] = Infinity
    expect(() => validateChartData('bar', data)).toThrow('有限数值')
    const scatter = content('scatter')
    if (scatter.chartType !== 'scatter') throw new Error('散点夹具无效')
    scatter.series[0].points[0].y = null
    expect(() => categoryChartView(scatter)).toThrow('不能在编辑器中伪装为零')
  })
})
