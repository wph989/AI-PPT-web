import { translate } from './messages'
import type { DocumentModel } from '@aippt/protocol/types'
import { completeDocumentSlide } from './export-slide'

type ExportColor = { rgb: string; alpha: number }
export type ChartExportColors = {
  circular: boolean
  series: ExportColor[]
  text: ExportColor
  grid: ExportColor
}

/** 补齐固定导出器丢失的逐对象颜色及alpha，保留原生图表数据、轴配置与工作簿。 */
function completeChartColors(value: string, colors: ChartExportColors): string {
  const doc = new DOMParser().parseFromString(value, 'application/xml')
  if (doc.querySelector('parsererror')) throw new Error(translate('导出图表XML无效'))
  const chart = 'http://schemas.openxmlformats.org/drawingml/2006/chart',
    drawing = 'http://schemas.openxmlformats.org/drawingml/2006/main'
  const child = (node: Element, name: string) =>
    Array.from(node.children).find((entry) => entry.localName === name)
  const paint = (node: Element | undefined, color: ExportColor) => {
    const fill = node && child(node, 'solidFill')
    if (!fill) return
    const rgb = child(fill, 'srgbClr')
    if (!rgb) throw new Error(translate('导出图表缺少RGB颜色'))
    rgb.setAttribute('val', color.rgb)
    child(rgb, 'alpha')?.remove()
    const alpha = doc.createElementNS(drawing, 'a:alpha')
    alpha.setAttribute('val', String(Math.round(color.alpha * 100000)))
    rgb.append(alpha)
  }
  const text = (node: Element) => {
    for (const props of Array.from(node.getElementsByTagNameNS(drawing, 'defRPr')))
      paint(props, colors.text)
  }
  for (const [index, series] of Array.from(doc.getElementsByTagNameNS(chart, 'ser')).entries()) {
    const color = colors.series[index]
    if (!colors.circular) {
      if (!color) throw new Error(translate('导出图表系列颜色缺失'))
      const props = child(series, 'spPr')
      paint(props, color)
      if (props) paint(child(props, 'ln'), color)
      const marker = child(series, 'marker'),
        markerProps = marker && child(marker, 'spPr')
      paint(markerProps, color)
      if (markerProps) paint(child(markerProps, 'ln'), color)
    }
    for (const point of Array.from(series.children).filter((entry) => entry.localName === 'dPt')) {
      const pointIndex = Number(child(point, 'idx')?.getAttribute('val')),
        pointColor = colors.circular ? colors.series[pointIndex] : color
      if (!pointColor) throw new Error(translate('导出图表数据点颜色缺失'))
      paint(child(point, 'spPr'), pointColor)
    }
    if (colors.circular) {
      // 固定版本把整图标签写在唯一系列内；移到图表层，使全局声明与逐点标签共用同一规则。
      const labels = child(series, 'dLbls')
      if (labels) series.parentNode!.insertBefore(labels, series.nextSibling)
    }
  }
  for (const name of ['catAx', 'valAx', 'dateAx']) {
    for (const axis of Array.from(doc.getElementsByTagNameNS(chart, name))) {
      const props = child(axis, 'spPr')
      if (props) paint(child(props, 'ln'), colors.text)
      text(axis)
      const grid = child(axis, 'majorGridlines'),
        gridProps = grid && child(grid, 'spPr')
      if (gridProps) paint(child(gridProps, 'ln'), colors.grid)
    }
  }
  for (const name of ['dLbls', 'legend']) {
    for (const node of Array.from(doc.getElementsByTagNameNS(chart, name))) {
      text(node)
      // 固定PptxGenJS为饼/环图硬编码全局百分比标签，与原生视图及逐点标签的关闭状态冲突。
      if (name === 'dLbls' && colors.circular) child(node, 'showPercent')?.setAttribute('val', '0')
    }
  }
  return new XMLSerializer().serializeToString(doc)
}

// 只转换需要补齐的生成XML，其余资源保持原压缩字节；各项修正共用同一ZIP遍历。
export async function completeExportPackage(
  blob: Blob,
  chartIndices: ReadonlySet<number>,
  model: DocumentModel | null,
  chartColors: ReadonlyMap<number, ChartExportColors> = new Map()
): Promise<Blob> {
  if (!chartIndices.size && !model && !chartColors.size) return blob
  const data = new Uint8Array(await blob.arrayBuffer()),
    view = new DataView(data.buffer)
  let end = data.length - 22
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--
  if (end < 0) throw new Error(translate('图表导出包的目录不存在'))
  const encoder = new TextEncoder(),
    decoder = new TextDecoder('utf-8', { fatal: true })
  const locals: Uint8Array[] = [],
    entries: Uint8Array[] = []
  let cursor = view.getUint32(end + 16, true),
    offset = 0,
    centralSize = 0
  const crcTable = Array.from({ length: 256 }, (_, index) => {
    let value = index
    for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0)
    return value >>> 0
  })
  const checksum = (bytes: Uint8Array) => {
    let value = 0xffffffff
    for (const byte of bytes) value = (value >>> 8) ^ crcTable[(value ^ byte) & 255]
    return (value ^ 0xffffffff) >>> 0
  }
  for (let index = 0; index < view.getUint16(end + 10, true); index++) {
    if (view.getUint32(cursor, true) !== 0x02014b50)
      throw new Error(translate('图表导出包的目录无效'))
    const nameLength = view.getUint16(cursor + 28, true),
      extra = view.getUint16(cursor + 30, true),
      comment = view.getUint16(cursor + 32, true)
    const entry = data.slice(cursor, cursor + 46 + nameLength + extra + comment),
      central = new DataView(entry.buffer)
    const name = decoder.decode(entry.subarray(46, 46 + nameLength))
    const localOffset = view.getUint32(cursor + 42, true)
    const headerLength =
      30 + view.getUint16(localOffset + 26, true) + view.getUint16(localOffset + 28, true)
    const header = data.slice(localOffset, localOffset + headerLength),
      local = new DataView(header.buffer)
    let body = data.slice(
      localOffset + headerLength,
      localOffset + headerLength + central.getUint32(20, true)
    )
    const chart = /^ppt\/charts\/chart(\d+)\.xml$/.exec(name)
    const slide = /^ppt\/slides\/slide(\d+)\.xml$/.exec(name)
    if (
      (chart && (chartIndices.has(Number(chart[1])) || chartColors.has(Number(chart[1])))) ||
      (slide && model)
    ) {
      const method = central.getUint16(10, true)
      if (method === 8) {
        // 桌面Chrome原生支持deflate-raw，复用浏览器解压能力。
        body = new Uint8Array(
          await new Response(
            new Blob([body])
              .stream()
              .pipeThrough(new DecompressionStream('deflate-raw' as CompressionFormat))
          ).arrayBuffer()
        )
      } else if (method !== 0) throw new Error(translate('图表导出包使用了不支持的压缩格式'))
      let xml = decoder.decode(body)
      if (chart) {
        if (chartIndices.has(Number(chart[1]))) {
          if (!xml.includes('<c:lineChart>'))
            throw new Error(translate('堆叠折线图的导出类型不一致'))
          xml = xml.replace('<c:lineChart>', '<c:lineChart><c:grouping val="stacked"/>')
        }
        const colors = chartColors.get(Number(chart[1]))
        if (colors) xml = completeChartColors(xml, colors)
      } else if (slide && model) {
        const pageId = model.slideOrder[Number(slide[1]) - 1],
          page = model.pages.find((page) => page.slideId === pageId)
        if (!page) throw new Error(translate('导出页面不属于冻结版本'))
        xml = completeDocumentSlide(xml, page, model)
      }
      body = encoder.encode(xml)
      central.setUint16(10, 0, true)
      central.setUint32(16, checksum(body), true)
      central.setUint32(20, body.length, true)
      central.setUint32(24, body.length, true)
    }
    const flags = central.getUint16(8, true) & ~8
    central.setUint16(8, flags, true)
    central.setUint32(42, offset, true)
    local.setUint16(6, flags, true)
    local.setUint16(8, central.getUint16(10, true), true)
    local.setUint32(14, central.getUint32(16, true), true)
    local.setUint32(18, central.getUint32(20, true), true)
    local.setUint32(22, central.getUint32(24, true), true)
    locals.push(header, body)
    entries.push(entry)
    offset += header.length + body.length
    centralSize += entry.length
    cursor += entry.length
  }
  const footer = data.slice(end),
    footerView = new DataView(footer.buffer)
  footerView.setUint32(12, centralSize, true)
  footerView.setUint32(16, offset, true)
  // 压缩库声明允许共享缓冲区，Blob需要独立字节，复制后明确其所有权。
  return new Blob(
    [...locals, ...entries, footer].map((part) => part.slice().buffer),
    {
      type: blob.type,
    }
  )
}
