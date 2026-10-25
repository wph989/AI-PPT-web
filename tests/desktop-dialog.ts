import { expect, type Locator, type Page, type TestInfo } from '@playwright/test'

// 模态正确性需要浏览器验证：CSS居中本身不能证明焦点隔离或长内容可达。
export async function checkDesktopDialog(
  page: Page,
  dialog: Locator,
  info: TestInfo,
  name: string
) {
  await expect(dialog).toBeVisible()
  expect(await dialog.evaluate((node) => node.matches(':modal'))).toBe(true)
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    const box = (await dialog.boundingBox())!
    expect(Math.abs(box.x + box.width / 2 - width / 2)).toBeLessThanOrEqual(1)
    expect(box.y).toBeGreaterThanOrEqual(40)
    expect(box.y + box.height).toBeLessThanOrEqual(960)
    expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`${name}-${width}.png`) })
  }
  await dialog.getByRole('heading').first().focus()
  // 原生模态允许 Tab 到浏览器工具栏，但页面背景必须保持不可聚焦。
  await page.locator('body').evaluate((body) => {
    const background = [...body.querySelectorAll<HTMLElement>('button, a, input')].find(
      (node) => !node.closest('dialog') && node.getClientRects().length > 0
    )
    background?.focus()
  })
  expect(await dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true)
  await page.keyboard.press('Tab')
  expect(await dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true)
  await page.setViewportSize({ width: 1440, height: 1000 })
}
