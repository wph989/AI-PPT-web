import { protocolResponse } from './protocol-fixture'
import { expect, test } from '@playwright/test'

test('开发入口在读取登录Cookie前统一来源，并保留路径和查询', async ({ request, baseURL }) => {
  const alias = baseURL!.replace('127.0.0.1', 'localhost')
  const response = await request.get(`${alias}/?from=login`, {
    headers: { accept: 'text/html' },
    maxRedirects: 0,
  })
  expect(response.status()).toBe(307)
  expect(response.headers().location).toBe(`${baseURL}/?from=login`)
  const canonical = await request.get(`${baseURL}/?from=login`, {
    headers: { accept: 'text/html' },
    maxRedirects: 0,
  })
  expect(canonical.status()).toBe(200)
  // 不允许通过页面来源归一化隐式转换写请求。
  const write = await request.post(`${alias}/`, {
    headers: { accept: 'text/html' },
    maxRedirects: 0,
  })
  expect(write.status()).not.toBe(307)
})
test('桌面登录页可键盘操作且没有水平溢出', async ({ page }, testInfo) => {
  await page.route('**/api/v1/me', (route) =>
    route.fulfill(
      protocolResponse({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ code: 'SESSION_EXPIRED', message: '请登录' }),
      })
    )
  )
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '让好想法，清晰呈现。' })).toBeVisible()
  const button = page.getByRole('button', { name: '使用组织账号登录' })
  await button.focus()
  await expect(button).toBeFocused()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true
  )
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    // 信息面板按真实内容撑开，流程和品牌都应完整落在面板边界内。
    const visual = page.locator('.login-visual')
    const panelBounds = (await visual.boundingBox())!
    for (const content of [visual.locator('.login-workflow'), visual.locator('.login-wordmark')]) {
      const bounds = (await content.boundingBox())!
      expect(bounds.y).toBeGreaterThanOrEqual(panelBounds.y)
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(panelBounds.y + panelBounds.height)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({ path: testInfo.outputPath(`login-${width}.png`), fullPage: true })
  }
  await testInfo.attach('browser-version', {
    body: page.context().browser()!.version(),
    contentType: 'text/plain',
  })
})
