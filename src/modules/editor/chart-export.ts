// 固定pptxgenjs遗漏折线堆叠的grouping；只补生成包中的对应XML，其他资源保持原压缩字节。
export async function completeLineChartGrouping(
  blob: Blob,
  chartIndices: ReadonlySet<number>
): Promise<Blob> {
  if (!chartIndices.size) return blob
  const data = new Uint8Array(await blob.arrayBuffer()),
    view = new DataView(data.buffer)
  let end = data.length - 22
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--
  if (end < 0) throw new Error('图表导出包的目录不存在')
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
    if (view.getUint32(cursor, true) !== 0x02014b50) throw new Error('图表导出包的目录无效')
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
    if (chart && chartIndices.has(Number(chart[1]))) {
      const method = central.getUint16(10, true)
      if (method === 8) {
        // Chrome/Edge目标版本原生支持deflate-raw，复用浏览器解压能力而不新增ZIP依赖。
        body = new Uint8Array(
          await new Response(
            new Blob([body])
              .stream()
              .pipeThrough(new DecompressionStream('deflate-raw' as CompressionFormat))
          ).arrayBuffer()
        )
      } else if (method !== 0) throw new Error('图表导出包使用了不支持的压缩格式')
      const xml = decoder.decode(body)
      if (!xml.includes('<c:lineChart>')) throw new Error('堆叠折线图的导出类型不一致')
      body = encoder.encode(
        xml.replace('<c:lineChart>', '<c:lineChart><c:grouping val="stacked"/>')
      )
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
  return new Blob([...locals, ...entries, footer], { type: blob.type })
}
