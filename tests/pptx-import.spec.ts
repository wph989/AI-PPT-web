import { expect, test, type Page } from '@playwright/test'
import { navigate } from './navigation'

async function setup(page: Page, home = false) {
  const now = '2026-10-18T00:00:00Z'
  const list = { items: [], nextCursor: null, totalCount: 0, snapshotAt: now }
  const writes: string[] = []
  await page.route('**/api/v1/**', async (route) => {
    if (route.request().method() !== 'GET') writes.push(route.request().url())
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    await route.fulfill({
      json:
        path === '/me'
          ? {
              user: { id: '00000000-0000-4000-8000-000000000001', displayName: '导入用户' },
              csrfToken: 'test',
              personalActions: ['deck.read'],
              platformActions: [],
              session: {
                createdAt: now,
                idleExpiresAt: now,
                absoluteExpiresAt: now,
                authorizationRevision: 1,
                identityCheckedAt: now,
              },
            }
          : list,
    })
  })
  await page.goto('/')
  if (!home) await navigate(page, '我的演示文稿')
  return writes
}

test('工作台导入Office修改版由PPTist原生显示和再次导出，不覆盖云端原稿', async ({ page }, info) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const writes = await setup(page, true)
  // 用现有PPTist导出器生成真实PPTX容器，再从业务入口导入；不模拟解析器或画布。
  const bytes = await page.evaluate(async () => {
    const load = (path: string) => import(/* @vite-ignore */ path)
    const { default: useExport } = await load('/src/hooks/useExport.ts')
    const slides = [
      {
        id: 'page-one',
        elements: [
          {
            id: 'title',
            type: 'text',
            left: 80,
            top: 100,
            width: 650,
            height: 100,
            rotate: 0,
            content: '<p style="font-size:36px">外部修改后的中文标题</p>',
            defaultFontName: 'Arial',
            defaultColor: '#172949',
          },
        ],
      },
    ]
    const exporter = useExport({
      slides,
      title: '外部文稿',
      viewportSize: 1000,
      pageSizePt: { width: 720, height: 405 },
      sourceSha256: 'a'.repeat(64),
      theme: {
        themeColors: ['#3157d5'],
        fontColor: '#172949',
        fontName: 'Arial',
        backgroundColor: '#ffffff',
        shadow: { h: 0, v: 0, blur: 0, color: '#000000' },
        outline: { width: 0, color: '#000000', style: 'solid' },
      },
    })
    const blob = await exporter.exportPPTX(slides, false, false)
    return Array.from(new Uint8Array(await blob.arrayBuffer()))
  })
  await page.locator('input[type=file]').setInputFiles({
    name: '外部修改.pptx',
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    buffer: Buffer.from(bytes),
  })
  const dialog = page.getByRole('dialog', { name: '外部修改.pptx' })
  await expect(dialog.getByRole('button', { name: '导出 PPTX' })).toBeEnabled({ timeout: 30000 })
  await expect(dialog.locator('.cloud-pptist')).toContainText('外部修改后的中文标题')
  await expect(dialog).toContainText('不写入云端正文或正式导出历史')
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    await page.screenshot({ path: info.outputPath(`pptx-import-${width}.png`) })
    expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
  }
  const download = page.waitForEvent('download')
  await dialog.getByRole('button', { name: '导出 PPTX' }).click()
  expect((await download).suggestedFilename()).toBe('外部修改.pptx')
  await dialog.getByRole('button', { name: '关闭本地文稿' }).click()
  await expect(dialog).not.toBeVisible()
  await expect(page.locator('.import-button input')).toBeFocused()
  await expect(page.getByRole('heading', { name: '今天，想讲一个什么故事？' })).toBeVisible()
  expect(writes).toEqual([])
  expect(errors).toEqual([])
})

test('PPTX解析失败显示失败并允许键盘返回，不伪造导入成功', async ({ page }) => {
  await setup(page)
  await page.locator('input[type=file]').setInputFiles({
    name: '损坏.pptx',
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    buffer: Buffer.from('broken'),
  })
  const dialog = page.getByRole('dialog', { name: '损坏.pptx' })
  await expect(dialog.getByRole('alert')).toContainText('无法读取')
  await expect(dialog.getByRole('button', { name: '导出 PPTX' })).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(dialog).not.toBeVisible()
  await expect(page.locator('input[type=file]')).toBeFocused()
})
