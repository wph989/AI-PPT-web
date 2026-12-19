import { draftFixture } from './page-draft-fixture'
import { protocolResponse } from './protocol-fixture'
import { expect, test } from '@playwright/test'

const now = '2026-10-09T00:00:00Z'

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

test('契约测试服务拒绝没有夹具的 API 请求，无需本机 API', async ({ request }) => {
  const response = await request.get('/api/v1/me')
  expect(response.status()).toBe(404)
  expect(await response.json()).toMatchObject({ code: 'FIXTURE_MISSING' })
})

test('未登录统一工作台与按需登录弹窗在桌面视口可键盘操作且没有水平溢出', async ({
  page,
}, testInfo) => {
  const { envelope, workspace } = draftFixture()
  const sampleDoc = {
    ...workspace.documentModel,
    slideOrder: [envelope.draft.semanticPage.slideId],
    pages: [envelope.draft.semanticPage],
  }
  await page.route('**/api/v1/me', (route) =>
    route.fulfill(
      protocolResponse({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ code: 'SESSION_EXPIRED', message: '请登录' }),
      })
    )
  )
  await page.route('**/api/v1/public/showcase', (route) =>
    route.fulfill(
      protocolResponse({
        status: 200,
        json: {
          items: [
            {
              id: workspace.deck.id,
              title: 'Q4 产品路线图汇报',
              category: '产品研发',
              summary: '展示季度重点里程碑与效能指标。',
              slideCount: sampleDoc.pages.length,
              document: sampleDoc,
            },
          ],
          snapshotAt: now,
        },
      })
    )
  )
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '创建演示文稿' })).toBeVisible()
  await expect(page.getByRole('button', { name: '工作台' })).toBeVisible()
  await expect(page.getByRole('button', { name: '模板库' })).toBeVisible()
  await expect(page.getByRole('button', { name: '知识库' })).toBeVisible()

  const ssoButton = page.getByRole('button', { name: '使用组织账号登录' })
  await ssoButton.focus()
  await expect(ssoButton).toBeFocused()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true
  )

  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({ path: testInfo.outputPath(`login-${width}.png`), fullPage: true })
  }

  // 触发登录接续弹窗并验证语言切换后的完整本地登录表单控件。
  const loginButton = page
    .locator('.workspace-sidebar')
    .getByRole('button', { name: '登录', exact: true })
  await loginButton.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()

  const language = page.locator('#application-language')
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(loginButton).toBeFocused()

  await language.selectOption('en-US')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-US')
  await expect(page.getByRole('heading', { name: 'Create a new presentation' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Sign in with your organization' })).toBeVisible()

  await page
    .locator('.workspace-sidebar')
    .getByRole('button', { name: 'Sign in', exact: true })
    .click()
  await expect(page.getByLabel('Account')).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Password' })).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible()
  await expect(page.getByPlaceholder('Enter your account name')).toBeVisible()
  await expect(page.getByPlaceholder('Enter your local password')).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem('pagecraft.locale'))).toBe('en-US')
  await page.screenshot({ path: testInfo.outputPath('login-en-1440.png'), fullPage: true })

  await page.keyboard.press('Escape')
  await language.selectOption('zh-CN')
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
  await testInfo.attach('browser-version', {
    body: page.context().browser()!.version(),
    contentType: 'text/plain',
  })
})
