import { translate } from './messages'
import type {
  DocWriteChartContent,
  DocWriteColor,
  DocWriteCategoryChartContent,
  DocWriteChartElement,
  DocWriteObjectStyle,
} from '@aippt/protocol/types'
import { canonicalJson, cloneJson } from '@aippt/protocol/json'
import tinycolor from 'tinycolor2'
import type { Chart as PptxChart } from 'pptxtojson'
import type { ChartData, ChartType, PPTChartElement, PPTShapeElement } from '../../types/slides'
import type { DataIdentity } from './table-adapter'

const fail = (message: string): never => {
  throw new Error(translate('原生数据适配失败：{value1}', { value1: message }))
}

/** PPTX解析器提供逐系列坐标，原生散点图只支持共享X轴，不能静默改变数据。 */
export function readPptxChartData(chart: PptxChart): ChartData {
  if (chart.chartType === 'bubbleChart' || chart.chartType === 'comboChart')
    return fail(translate('当前编辑器不能完整表示气泡图或组合图表'))
  const first = chart.data[0]
  if (!first) return fail(translate('图表缺少数据系列'))
  if (chart.chartType === 'scatterChart') {
    const points = chart.data[0].values
    if (!points.length) return fail(translate('散点图缺少坐标'))
    if (
      chart.data.some(
        (series) =>
          series.values.length !== points.length ||
          series.values.some((point, index) => point.x !== points[index].x)
      )
    )
      return fail(translate('散点图各系列必须共享同一X轴'))
    return {
      labels: points.map((_, index) => translate('坐标{value1}', { value1: index + 1 })),
      legends: ['X', ...chart.data.map((series, index) => series.key || `Y${index + 1}`)],
      series: [
        points.map((point) => point.x),
        ...chart.data.map((series) => series.values.map((point) => point.y)),
      ],
    }
  }
  return {
    labels: Object.values(chart.data[0].xlabels),
    legends: chart.data.map((series) => series.key),
    series: chart.data.map((series) => series.values.map((point) => point.y)),
  }
}
const types = {
  bar: 'column',
  column: 'bar',
  line: 'line',
  area: 'area',
  pie: 'pie',
  doughnut: 'ring',
  radar: 'radar',
  scatter: 'scatter',
} as const
const protocolType = (type: ChartType) =>
  Object.entries(types).find(([, native]) => native === type)![0] as keyof typeof types
const pieType = (type: ChartType) => type === 'pie' || type === 'ring'
const standardLabels = (type: ChartType) => ({
  visible: type !== 'scatter' && type !== 'radar',
  showValue: ['bar', 'column', 'line', 'area'].includes(type),
  showCategory: pieType(type),
  showSeries: false,
  showPercent: false,
})

export function validateChartData(type: ChartType, data: ChartData): void {
  if (
    !data.labels.length ||
    !data.series.length ||
    data.legends.length !== data.series.length ||
    data.series.some(
      (series) =>
        series.length !== data.labels.length || series.some((value) => !Number.isFinite(value))
    )
  )
    fail(translate('图表行列必须完整，数据需要明确的有限数值。'))
  if (
    pieType(type) &&
    (data.series.length !== 1 ||
      data.series[0].some((value) => value < 0) ||
      !data.series[0].some((value) => value > 0))
  )
    fail(translate('饼图和环形图需要一个非负系列，且至少有一个正值；请先调整数据列。'))
  if (type === 'scatter' && data.series.length < 2)
    fail(translate('散点图需要X列和至少一个Y列，请补充数据。'))
  if (
    type === 'radar' &&
    (data.labels.length < 3 || data.series.some((series) => series.some((value) => value < 0)))
  )
    fail(translate('雷达图需要至少三个项目，数值须非负。'))
  for (const [ids, count] of [
    [data.rowIds, data.labels.length],
    [data.seriesIds, data.series.length],
  ] as const)
    if (ids && (ids.length !== count || new Set(ids).size !== ids.length))
      fail(translate('图表行列身份重复或不完整。'))
}

/** 数据角色在适配层明确；散点图的共享X列必须一致，不能把不同X序列悄悄拼成同一列。 */
export function categoryChartView(content: DocWriteChartContent): {
  chartType: ChartType
  data: ChartData
} {
  if (content.chartType === 'bubble') return fail(translate('气泡图尚无原生数据视图。'))
  const chartType = types[content.chartType]
  if (
    content.legend.position !== 'bottom' ||
    content.legend.visible !== (pieType(chartType) || content.series.length > 1) ||
    canonicalJson(content.labels) !== canonicalJson(standardLabels(chartType))
  )
    return fail(translate('此图例、标签尚未完成原生往返映射。'))
  if (
    content.unit ||
    !['', 'General'].includes(content.numberFormat) ||
    content.axes.some(
      (axis) =>
        axis.title ||
        axis.min !== null ||
        axis.max !== null ||
        axis.scale !== 'linear' ||
        !axis.visible ||
        !['', 'General'].includes(axis.numberFormat)
    )
  )
    return fail(translate('自定义单位、坐标轴和数值格式尚未完成视觉映射。'))
  if ('categories' in content)
    return {
      chartType,
      data: {
        labels: content.categories.map((category) => category.label),
        rowIds: content.categories.map((category) => category.categoryId),
        legends: content.series.map((series) => series.name),
        seriesIds: content.series.map((series) => series.seriesId),
        series: content.series.map((series) =>
          content.categories.map((category) => {
            const point = series.points.find((value) => value.categoryId === category.categoryId)
            if (!point || point.value === null)
              return fail(translate('缺失数值不能在编辑器中伪装为零。'))
            return point.value
          })
        ),
      },
    }
  const first = content.series[0]
  if (
    content.series.some(
      (series) =>
        series.points.length !== first.points.length ||
        series.points.some(
          (point, index) =>
            point.x !== first.points[index].x || point.label !== first.points[index].label
        )
    )
  )
    return fail(translate('散点图各系列须共享相同X列及项目名。'))
  if (
    content.series.some((series) =>
      series.points.some((point) => point.x === null || point.y === null)
    )
  )
    return fail(translate('缺失数值不能在编辑器中伪装为零。'))
  return {
    chartType,
    data: {
      labels: first.points.map(
        (point, index) => point.label ?? translate('项目{value1}', { value1: index + 1 })
      ),
      rowIds: first.points.map((point) => point.pointId),
      legends: [content.xName ?? 'X', ...content.series.map((series) => series.name)],
      seriesIds: ['x', ...content.series.map((series) => series.seriesId)],
      series: [
        first.points.map((point) => point.x!),
        ...content.series.map((series) => series.points.map((point) => point.y!)),
      ],
    },
  }
}

/** 只给新增数据分配身份；数据编辑器携带旧行列身份，缩小选区删除末尾数据，重命名不换身份。 */
export function categoryChartFromView(
  original: DocWriteChartContent | undefined,
  chartType: ChartType,
  data: ChartData,
  identity: DataIdentity = () => crypto.randomUUID(),
  key = 'chart'
): DocWriteChartContent {
  validateChartData(chartType, data)
  const expected = original ? categoryChartView(original) : undefined
  if (
    original &&
    expected?.chartType === chartType &&
    canonicalJson(expected.data) === canonicalJson(data)
  )
    return cloneJson(original)
  const oldRows = expected?.data.rowIds ?? [],
    oldSeries = expected?.data.seriesIds ?? []
  const rows = data.labels.map(
    (_, index) => data.rowIds?.[index] ?? oldRows[index] ?? `new-row-${index}`
  )
  const seriesKeys = data.series.map(
    (_, index) => data.seriesIds?.[index] ?? oldSeries[index] ?? `new-series-${index}`
  )
  const priorSeries = (index: number) =>
    original?.series.find((series) => series.seriesId === seriesKeys[index])
  const priorPoint = (seriesIndex: number, rowIndex: number) => {
    const series = priorSeries(seriesIndex),
      priorIndex = oldRows.indexOf(rows[rowIndex])
    if (!series || priorIndex < 0) return undefined
    return 'categories' in original!
      ? series.points.find((point) => 'categoryId' in point && point.categoryId === rows[rowIndex])
      : series.points[priorIndex]
  }
  const base = {
    axes: cloneJson(original?.axes ?? []),
    legend: {
      visible: pieType(chartType) || data.series.length > (chartType === 'scatter' ? 2 : 1),
      position: 'bottom' as const,
    },
    labels: standardLabels(chartType),
    numberFormat: original?.numberFormat ?? 'General',
    unit: original?.unit ?? null,
    ...(original?.appearance ? { appearance: cloneJson(original.appearance) } : {}),
  }
  if (base.appearance) {
    if (!['bar', 'column', 'line', 'area'].includes(chartType)) base.appearance.stacked = false
    if (chartType !== 'line') base.appearance.smooth = false
  }
  if (chartType === 'scatter')
    return {
      ...base,
      chartType: 'scatter',
      xName: data.legends[0],
      series: data.series.slice(1).map((values, offset) => {
        const index = offset + 1,
          prior = priorSeries(index)
        return {
          seriesId: prior?.seriesId ?? identity(`${key}:series:${seriesKeys[index]}`),
          name: data.legends[index],
          color: cloneJson(prior?.color ?? null),
          points: values.map((y, row) => ({
            pointId:
              priorPoint(index, row)?.pointId ??
              identity(`${key}:point:${seriesKeys[index]}:${rows[row]}`),
            x: data.series[0][row],
            y,
            label: data.labels[row],
          })),
        }
      }),
    }
  const categories = rows.map((row, index) => ({
    categoryId:
      original && 'categories' in original && oldRows.includes(row)
        ? row
        : identity(`${key}:category:${row}`),
    label: data.labels[index],
  }))
  return {
    ...base,
    chartType: protocolType(chartType) as DocWriteCategoryChartContent['chartType'],
    categories,
    series: data.series.map((values, index) => {
      const prior = priorSeries(index)
      return {
        seriesId: prior?.seriesId ?? identity(`${key}:series:${seriesKeys[index]}`),
        name: data.legends[index],
        color: cloneJson(prior?.color ?? null),
        points: values.map((value, row) => ({
          pointId:
            priorPoint(index, row)?.pointId ??
            identity(`${key}:point:${seriesKeys[index]}:${rows[row]}`),
          categoryId: categories[row].categoryId,
          value,
        })),
      }
    }),
  }
}

const storedColor = (value: string): DocWriteColor => {
  const parsed = tinycolor(value)
  if (!parsed.isValid()) return fail(translate('图表颜色无效。'))
  return { kind: 'srgb', value: parsed.toHexString(), alpha: parsed.getAlpha() }
}

export function chartAppearanceFromView(
  content: DocWriteChartContent,
  current: PPTChartElement,
  expected?: PPTChartElement
): void {
  const changed = <K extends keyof PPTChartElement>(key: K) =>
    !expected || canonicalJson(current[key] ?? null) !== canonicalJson(expected[key] ?? null)
  const appearance = cloneJson(content.appearance ?? {})
  if (changed('themeColors')) {
    if (!current.themeColors.length) return fail(translate('图表配色至少需要一个颜色。'))
    appearance.palette = current.themeColors.map(storedColor)
    // 选择整套配色替代原显式系列色；未编辑时保持主题引用及系列覆盖不变。
    content.series.forEach((series) => {
      series.color = null
    })
  }
  if (changed('textColor') && current.textColor)
    appearance.textColor = storedColor(current.textColor)
  if (changed('lineColor') && current.lineColor)
    appearance.gridColor = storedColor(current.lineColor)
  if (changed('options')) {
    if (Object.keys(current.options ?? {}).some((key) => !['stack', 'lineSmooth'].includes(key)))
      return fail(translate('图表扩展样式尚未映射。'))
    appearance.stacked =
      !!current.options?.stack && ['bar', 'column', 'line', 'area'].includes(current.chartType)
    appearance.smooth = !!current.options?.lineSmooth && current.chartType === 'line'
  }
  if (Object.keys(appearance).length) content.appearance = appearance
}

export function chartElementFromView(
  original: DocWriteChartElement,
  current: PPTChartElement,
  expected: PPTChartElement,
  scale: number,
  identity: DataIdentity,
  resolveStyle: (
    original: DocWriteChartElement,
    current: PPTShapeElement,
    expected: PPTShapeElement,
    scale: number
  ) => DocWriteObjectStyle
): DocWriteChartElement {
  // 原生可选字段可含undefined；只在视图比较时按JSON交换规则省略，权威模型仍严格校验。
  const equal = (a: unknown, b: unknown) =>
    canonicalJson(JSON.parse(JSON.stringify(a ?? null))) ===
    canonicalJson(JSON.parse(JSON.stringify(b ?? null)))
  const result = cloneJson(original)
  const baseKeys = ['id', 'type', 'left', 'top', 'width', 'height', 'rotate', 'lock']
  const editableKeys = [
    ...baseKeys,
    'chartType',
    'data',
    'fill',
    'outline',
    'themeColors',
    'textColor',
    'lineColor',
    'options',
    'seriesColors',
  ]
  for (const key of Object.keys(current))
    if (!editableKeys.includes(key))
      return fail(translate('此数据对象字段尚未映射：{value1}', { value1: key }))
  if (current.lock !== expected.lock) return fail(translate('对象锁定须经受控操作。'))
  // 未编辑的几何保留权威精度，避免只改配色也产生浮点尾差位移。
  for (const [viewKey, modelKey] of [
    ['left', 'x'],
    ['top', 'y'],
    ['width', 'width'],
    ['height', 'height'],
  ] as const)
    if (current[viewKey] !== expected[viewKey]) result.geometry[modelKey] = current[viewKey] / scale
  if (current.rotate !== expected.rotate) result.geometry.rotation = current.rotate
  if (result.kind === 'chart' && current.type === 'chart' && expected.type === 'chart') {
    result.content = categoryChartFromView(
      result.content,
      current.chartType,
      current.data,
      identity,
      current.id
    )
    if (
      !equal(current.seriesColors, expected.seriesColors) &&
      !(current.seriesColors?.length === 0 && !equal(current.themeColors, expected.themeColors))
    )
      return fail(translate('系列颜色须通过图表配色操作更新。'))
    chartAppearanceFromView(result.content, current, expected)
    const shapeView = (value: typeof current): PPTShapeElement => ({
      ...value,
      type: 'shape',
      viewBox: [1, 1],
      path: '',
      fill: value.fill ?? 'transparent',
      fixedRatio: false,
    })
    result.style = resolveStyle(original, shapeView(current), shapeView(expected), scale)
  }
  if (equal(current, expected)) return cloneJson(original)
  return result
}
