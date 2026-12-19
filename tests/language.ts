import { expect, type Page, type TestInfo } from '@playwright/test'

export async function setLanguage(page: Page, locale: 'zh-CN' | 'en-US') {
  if (await page.locator('.conversation-workspace').isVisible()) {
    if ((await page.locator('html').getAttribute('lang')) !== locale) {
      await page.keyboard.press('Control+k')
      const name = locale === 'en-US' ? 'Switch Language to English' : '切换界面语言为：简体中文'
      await page.getByRole('button', { name, exact: true }).click()
    }
    await expect(page.locator('html')).toHaveAttribute('lang', locale)
    return
  }
  // 弹窗隔离了背景操作，直接触发语言控件事件，核对已打开表单的响应性。
  await page.locator('#application-language').evaluate((element: HTMLSelectElement, value) => {
    element.value = value
    element.dispatchEvent(new Event('change', { bubbles: true }))
  }, locale)
  await expect(page.locator('html')).toHaveAttribute('lang', locale)
}

export async function captureLanguageLayouts(page: Page, info: TestInfo, name: string) {
  for (const [width, height] of [
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
    [1440, 800],
  ]) {
    await page.setViewportSize({ width, height })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({
      path: info.outputPath(`${name}-${width}x${height}.png`),
      animations: 'disabled',
    })
  }
  await page.setViewportSize({ width: 1440, height: 1000 })
}
