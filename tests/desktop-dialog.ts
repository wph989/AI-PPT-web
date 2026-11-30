import { expect, type Locator, type Page, type TestInfo } from '@playwright/test'

// 对话框和抽屉分别遵循其定位规则，共同检查焦点隔离及长内容可达性。
export async function checkDesktopDialog(
  page: Page,
  dialog: Locator,
  info: TestInfo,
  name: string
) {
  await expect(dialog).toBeVisible()
  const drawer = await dialog.evaluate((node) => node.classList.contains('el-drawer'))
  if (!drawer) expect(await dialog.evaluate((node) => node.matches(':modal'))).toBe(true)
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    // 抽屉有滑入动画；等位置稳定后再核对，避免读到动画中途的坐标。
    await expect
      .poll(async () => {
        const current = await dialog.boundingBox()
        if (!current) return Number.POSITIVE_INFINITY
        return drawer
          ? Math.abs(current.x + current.width - width)
          : Math.abs(current.x + current.width / 2 - width / 2)
      })
      .toBeLessThanOrEqual(1)
    const box = (await dialog.boundingBox())!
    if (drawer) {
      expect(box.y).toBe(0)
      expect(box.height).toBe(1000)
    } else {
      expect(box.y).toBeGreaterThanOrEqual(32)
      expect(box.y + box.height).toBeLessThanOrEqual(968)
    }
    expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`${name}-${width}.png`) })
  }
  await dialog.getByRole('heading').first().focus()
  // 先进入键盘交互状态，验证组件库焦点陷阱和原生模态的背景隔离。
  await page.keyboard.press('Tab')
  await page.locator('body').evaluate((body) => {
    const background = [...body.querySelectorAll<HTMLElement>('button, a, input')].find(
      (node) => !node.closest('dialog, [role="dialog"]') && node.getClientRects().length > 0
    )
    background?.focus()
  })
  // Element Plus 在下一事件循环恢复越界焦点，核验最终隔离结果而非同步实现细节。
  await expect
    .poll(() => dialog.evaluate((node) => node.contains(document.activeElement)))
    .toBe(true)
  await page.keyboard.press('Tab')
  expect(await dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true)
  await page.setViewportSize({ width: 1440, height: 1000 })
}
