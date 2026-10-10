import { expect, test } from '@playwright/test'
test('桌面登录页可键盘操作且没有水平溢出', async ({ page }, testInfo) => {
  await page.route('**/api/v1/me', (route) =>
    route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: JSON.stringify({ code: 'SESSION_EXPIRED', message: '请登录' }),
    })
  )
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '从想法，到清晰表达。' })).toBeVisible()
  const button = page.getByRole('button', { name: '使用组织账号登录' })
  await button.focus()
  await expect(button).toBeFocused()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true
  )
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: testInfo.outputPath('login.png'), fullPage: true })
  await testInfo.attach('browser-version', {
    body: page.context().browser()!.version(),
    contentType: 'text/plain',
  })
})
