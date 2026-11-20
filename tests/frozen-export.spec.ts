import { inflateRawSync } from 'node:zlib'
import { writeFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import type { ChartType, Slide } from '../src/types/slides'

// 读取实际生成包的中央目录，验证原生对象和内嵌数据，而不是用mock证明导出器调用。
function unpack(bytes: number[]): Map<string, Buffer> {
  const data = Buffer.from(bytes),
    files = new Map<string, Buffer>()
  const end = data.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
  expect(end).toBeGreaterThan(0)
  let cursor = data.readUInt32LE(end + 16)
  for (let index = 0; index < data.readUInt16LE(end + 10); index++) {
    expect(data.readUInt32LE(cursor)).toBe(0x02014b50)
    const method = data.readUInt16LE(cursor + 10),
      size = data.readUInt32LE(cursor + 20)
    const nameLength = data.readUInt16LE(cursor + 28),
      extra = data.readUInt16LE(cursor + 30)
    const comment = data.readUInt16LE(cursor + 32),
      local = data.readUInt32LE(cursor + 42)
    const name = data.subarray(cursor + 46, cursor + 46 + nameLength).toString('utf8')
    const start = local + 30 + data.readUInt16LE(local + 26) + data.readUInt16LE(local + 28)
    const content = data.subarray(start, start + size)
    files.set(name, method === 8 ? inflateRawSync(content) : content)
    cursor += 46 + nameLength + extra + comment
  }
  return files
}

test('八种图表导出的原生XML和内嵌工作簿保持数据、循环配色、系列覆盖及样式', async ({
  page,
}, info) => {
  await page.route('**/api/v1/**', (route) =>
    route.fulfill({ status: 401, json: { code: 'UNAUTHORIZED' } })
  )
  await page.goto('/')
  await expect(page.getByRole('button', { name: '使用组织账号登录' })).toBeVisible()
  const output = await page.evaluate(async () => {
    const load = (path: string) => import(/* @vite-ignore */ path)
    const { default: useExport } = await load('/src/hooks/useExport.ts')
    const types: ChartType[] = ['bar', 'column', 'line', 'area', 'pie', 'ring', 'scatter', 'radar']
    const slides: Slide[] = types.map((chartType, index) => {
      const circular = ['pie', 'ring'].includes(chartType)
      const series = circular
        ? [[11, 22, 33]]
        : [
            [11, 22, 33],
            [44, 55, 66],
            [77, 88, 99],
            [111, 122, 133],
          ]
      return {
        id: `chart-page-${index}`,
        elements: [
          {
            id: `chart-${index}`,
            type: 'chart',
            chartType,
            left: 100,
            top: 80,
            width: 600,
            height: 350,
            rotate: 0,
            themeColors: ['#3157d5', '#70ad47'],
            seriesColors: circular ? undefined : ['#8844aa'],
            textColor: '#123456',
            lineColor: '#b0bfd0',
            options: {
              stack: ['bar', 'column', 'line', 'area'].includes(chartType),
              lineSmooth: chartType === 'line',
            },
            data: {
              labels: ['交付数', '采用数', '复用数'],
              legends: series.map((_, i) => `团队${i + 1}`),
              series: chartType === 'scatter' ? [[1, 2, 3], ...series] : series,
            },
          },
        ],
      }
    })
    const context = {
      slides,
      title: '八种图表样式验收',
      viewportSize: 1000,
      pageSizePt: { width: 720, height: 405 },
      sourceSha256: 'c'.repeat(64),
      theme: {
        themeColors: ['#3157d5', '#70ad47'],
        fontColor: '#123456',
        fontName: 'Arial',
        backgroundColor: '#ffffff',
        shadow: { h: 0, v: 0, blur: 0, color: '#000000' },
        outline: { width: 0, color: '#000000', style: 'solid' as const },
      },
    }
    const blob = await useExport(context).exportPPTX(slides, false, false)
    return Array.from(new Uint8Array(await blob.arrayBuffer()))
  })
  const files = unpack(output)
  // 即使使用终端报告器也保留实际文件，便于后续核对和桌面软件验收。
  const artifact = info.outputPath('native-chart-appearance.pptx')
  await writeFile(artifact, Buffer.from(output))
  await info.attach('native-chart-appearance.pptx', {
    path: artifact,
    contentType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  })
  const chartPaths = [...files.keys()]
    .filter((path) => /^ppt\/charts\/chart\d+\.xml$/.test(path))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  expect(chartPaths).toHaveLength(8)
  const tags = [
    'barChart',
    'barChart',
    'lineChart',
    'areaChart',
    'pieChart',
    'doughnutChart',
    'scatterChart',
    'radarChart',
  ]
  chartPaths.forEach((path, index) => {
    const xml = files.get(path)!.toString('utf8')
    expect(xml).toContain(`<c:${tags[index]}`)
    expect(xml).toContain('<c:v>33</c:v>')
    expect(xml).toContain('123456')
    if ([0, 1, 2, 3].includes(index)) expect(xml).toContain('<c:grouping val="stacked"')
    if (index === 2) expect(xml).toContain('<c:smooth val="1"')
    if (![4, 5].includes(index)) {
      expect(xml).toContain('B0BFD0')
      const colors = [...xml.matchAll(/<c:ser>([\s\S]*?)<\/c:ser>/g)].map((match) =>
        match[1].match(/<a:srgbClr val="([A-Fa-f0-9]+)"/)?.[1].toUpperCase()
      )
      expect(colors).toEqual(['8844AA', '70AD47', '3157D5', '70AD47'])
    } else {
      expect(xml).toContain('3157D5')
      expect(xml).toContain('70AD47')
      expect(xml).toContain('<c:showCatName val="1"')
    }
  })
  const workbooks = [...files.keys()].filter((path) => /^ppt\/embeddings\/[^/]+\.xlsx$/.test(path))
  expect(workbooks).toHaveLength(8)
  for (const path of workbooks) {
    const workbook = unpack(Array.from(files.get(path)!))
    expect(workbook.get('xl/worksheets/sheet1.xml')!.toString('utf8')).toContain('<v>33</v>')
  }
})

test('冻结PPTist导出真实Blob保留原尺寸、页序、备注、原生表格图表和内嵌数据', async ({
  page,
}, info) => {
  await page.route('**/api/v1/**', (route) =>
    route.fulfill({ status: 401, json: { code: 'UNAUTHORIZED', message: '测试仅运行导出器' } })
  )
  await page.goto('/')
  await expect(page.getByRole('button', { name: '使用组织账号登录' })).toBeVisible()
  const output = await page.evaluate(async () => {
    const load = (path: string) => import(/* @vite-ignore */ path)
    const [{ default: useExport }, { useSlidesStore }] = await Promise.all([
      load('/src/hooks/useExport.ts'),
      load('/src/store/slides.ts'),
    ])
    const first = '00000000-0000-4000-8000-000000000001',
      second = '00000000-0000-4000-8000-000000000002'
    const base = { left: 100, top: 80, width: 300, height: 80, rotate: 0 }
    const slides = [
      {
        id: first,
        remark: '<p>来源：中文年度报告，单位：万元</p>',
        elements: [
          {
            ...base,
            id: 'title',
            type: 'text',
            content:
              '<p style="font-size:40px">冻结标题<span style="font-size:64.5px;font-weight:700">数字字重与字号</span><span style="font-size:48.5px;font-weight:400">正常字重</span></p>',
            defaultFontName: 'Arial',
            defaultColor: '#123456',
            link: { type: 'slide', target: second },
          },
          {
            ...base,
            id: 'image',
            type: 'image',
            top: 420,
            width: 80,
            height: 80,
            src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6l9sAAAAASUVORK5CYII=',
            name: '澄海原图替代文本',
            fixedRatio: true,
          },
          {
            ...base,
            id: 'table',
            type: 'table',
            top: 200,
            width: 500,
            height: 150,
            colWidths: [0.4, 0.6],
            cellMinHeight: 40,
            outline: { width: 1, color: '#333333', style: 'solid' },
            data: [
              [
                { id: 'c1', text: '年度', colspan: 1, rowspan: 1 },
                { id: 'c2', text: '金额（万元）', colspan: 1, rowspan: 1 },
              ],
              [
                { id: 'c3', text: '2025', colspan: 1, rowspan: 1 },
                { id: 'c4', text: '123.5', colspan: 1, rowspan: 1 },
              ],
            ],
          },
        ],
      },
      {
        id: second,
        elements: [
          {
            ...base,
            id: 'chart',
            type: 'chart',
            width: 600,
            height: 300,
            chartType: 'bar',
            themeColors: ['#3157d5', '#70ad47'],
            data: { labels: ['2024', '2025'], legends: ['营业收入'], series: [[98, 123.5]] },
          },
        ],
      },
    ]
    const context = {
      slides,
      theme: {
        themeColors: ['#3157d5'],
        fontColor: '#123456',
        fontName: 'Arial',
        backgroundColor: '#ededee',
        shadow: { h: 0, v: 0, blur: 0, color: '#000000' },
        outline: { width: 0, color: '#000000', style: 'solid' },
      },
      title: '冻结年度稿',
      viewportSize: 1200,
      pageSizePt: { width: 600, height: 400 },
      sourceSha256: 'a'.repeat(64),
    }
    const exporter = useExport(context)
    // 创建导出器之后同时改变调用方和活动store，文件仍须使用最初的独立副本。
    slides[0].elements[0].content = '<p>调用方已修改</p>'
    context.theme.backgroundColor = '#ff0000'
    const store = useSlidesStore()
    store.$patch({
      title: '活动稿已修改',
      slides: [{ id: 'active', elements: [] }],
      viewportSize: 900,
      viewportRatio: 0.75,
    })
    const blob = await exporter.exportPPTX(store.slides, false, false)
    return {
      bytes: Array.from(new Uint8Array(await blob.arrayBuffer())),
      exporting: exporter.exporting.value,
      activeTitle: store.title,
    }
  })
  expect(output.exporting).toBe(false)
  expect(output.activeTitle).toBe('活动稿已修改')
  const files = unpack(output.bytes),
    xml = (path: string) => files.get(path)!.toString('utf8')
  await info.attach('frozen-native.pptx', {
    body: Buffer.from(output.bytes),
    contentType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  })
  expect(xml('ppt/presentation.xml')).toContain('cx="7620000" cy="5080000"')
  const first = xml('ppt/slides/slide1.xml'),
    second = xml('ppt/slides/slide2.xml')
  expect(first).toContain(`aippt:${'a'.repeat(64)}:00000000-0000-4000-8000-000000000001`)
  expect(second).toContain(`aippt:${'a'.repeat(64)}:00000000-0000-4000-8000-000000000002`)
  expect(first).toContain('冻结标题')
  // 核对真实OOXML，避免HTML显示加粗但导出漏掉数字字重或截掉缩放后的小数字号。
  const titleRuns = first.match(/<a:r>.*?<\/a:r>/g) ?? []
  const bold = titleRuns.find((run) => run.includes('数字字重与字号'))!
  const regular = titleRuns.find((run) => run.includes('正常字重'))!
  expect(bold).toContain('sz="3225"')
  expect(bold).toContain('b="1"')
  expect(regular).toContain('sz="2425"')
  expect(regular).not.toContain('b="1"')
  expect(first).not.toContain('调用方已修改')
  expect(first).toContain('x="635000" y="508000"')
  expect(first).toContain('sz="2000"')
  expect(first).toContain('EDEDEE')
  expect(first).toContain('<a:tbl>')
  expect(first).toContain('descr="澄海原图替代文本"')
  expect(xml('[Content_Types].xml')).toContain('ContentType="image/png"')
  const imagePath = [...files.keys()].find((path) => /^ppt\/media\/[^/]+\.png$/.test(path))!
  expect(files.get(imagePath)).toEqual(
    Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6l9sAAAAASUVORK5CYII=',
      'base64'
    )
  )
  expect(first).toContain('金额（万元）')
  expect(xml('ppt/slides/_rels/slide1.xml.rels')).toContain('Target="slide2.xml"')
  expect(xml('ppt/notesSlides/notesSlide1.xml')).toContain('来源：中文年度报告，单位：万元')
  expect(second).toContain('<c:chart')
  const chartPath = [...files.keys()].find((path) => /^ppt\/charts\/chart[^/]+\.xml$/.test(path))!
  expect(xml(chartPath)).toContain('123.5')
  const workbookPath = [...files.keys()].find((path) =>
    /^ppt\/embeddings\/[^/]+\.xlsx$/.test(path)
  )!
  expect(workbookPath).toBeTruthy()
  const workbook = unpack(Array.from(files.get(workbookPath)!))
  expect(workbook.get('xl/worksheets/sheet1.xml')!.toString('utf8')).toContain('123.5')
})
