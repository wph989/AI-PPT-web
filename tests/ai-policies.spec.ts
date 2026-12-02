import { protocolResponse } from './protocol-fixture'
import { navigate } from './navigation'
import { expect, test } from '@playwright/test'
const now = '2026-10-09T00:00:00Z'
const execution = {
  revision: 1,
  updatedAt: now,
  defaultRequestTimeoutSeconds: 90,
  invocationDeadlineSeconds: 600,
  retryBaseMs: 1000,
  retryMaxMs: 30000,
  reconcileIntervalSeconds: 30,
  maxReconcileQueries: 3,
  reconcileQueryTimeoutSeconds: 10,
}
test('模型策略丢响应先核对，冲突保留草稿及只对新记录生效说明', async ({ page }, info) => {
  let value = { revision: 1, updatedAt: now, validForSeconds: 604800 }
  let writes = 0
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    if (path === '/ai/test-policy' && route.request().method() === 'PATCH') {
      writes += 1
      expect(route.request().headers()['if-match']).toBe(`"${value.revision}"`)
      expect(route.request().headers()['x-csrf-token']).toBe('ai-csrf')
      const body = route.request().postDataJSON() as { validForSeconds: number }
      if (writes === 1) {
        value = { ...value, ...body, revision: 2 }
        await route.abort('failed')
      } else if (writes === 2) {
        value = { ...value, validForSeconds: 180 * 86400, revision: 3 }
        await route.fulfill(
          protocolResponse({
            status: 412,
            json: { code: 'PRECONDITION_FAILED', message: '配置已更新' },
          })
        )
      } else {
        value = { ...value, ...body, revision: 4 }
        await route.fulfill(
          protocolResponse({ status: 200, json: value, headers: { etag: '"4"' } })
        )
      }
      return
    }
    const body =
      path === '/me'
        ? {
            user: { id: '00000000-0000-4000-8000-000000000001', displayName: '模型管理员' },
            csrfToken: 'ai-csrf',
            personalActions: [],
            platformActions: ['platform.ai.read', 'platform.ai.manage'],
            session: {
              createdAt: now,
              idleExpiresAt: now,
              absoluteExpiresAt: now,
              authorizationRevision: 1,
              identityCheckedAt: now,
            },
          }
        : path === '/ai/test-policy'
          ? value
          : path === '/ai/execution-policy'
            ? execution
            : { items: [], nextCursor: null, totalCount: null, snapshotAt: now }
    await route.fulfill(
      protocolResponse({
        status: 200,
        json: body,
        headers: { etag: `"${path === '/ai/test-policy' ? value.revision : 1}"` },
      })
    )
  })
  await page.goto('/')
  await navigate(page, 'AI 管理')
  await expect(page.getByRole('heading', { name: 'AI 引擎配置' })).toBeVisible()
  // 只有平台策略权限时，AI入口应直接落到可用的策略分区，而不是先进入无权供应商页。
  await expect(page.getByRole('heading', { name: '模型运行策略' })).toBeVisible()
  for (const name of ['供应商', '模型', '功能绑定', '调用记录']) {
    await page
      .getByRole('navigation', { name: 'AI 管理模块' })
      .getByRole('tab', { name, exact: true })
      .click()
    await expect(page.getByRole('status')).toContainText(
      name === '调用记录' ? '当前范围没有读取调用记录的权限。' : `当前范围没有读取${name}的权限`
    )
  }
  await page.getByRole('tab', { name: '供应商', exact: true }).click()
  await page.screenshot({ path: info.outputPath('ai-management.png'), fullPage: true })
  await navigate(page, '模型运行策略')
  await expect(page.getByRole('heading', { name: '模型运行策略' })).toBeVisible()
  const panel = page
    .getByRole('article')
    .filter({ has: page.getByRole('heading', { name: '能力测试有效期' }) })
  const input = panel.getByLabel('测试证明有效期限')
  await expect(input).toHaveValue('7')
  await input.fill('60')
  await panel.getByRole('button', { name: '保存测试有效期' }).click()
  await expect(panel.getByRole('button', { name: '保存测试有效期' })).toBeDisabled()
  await panel.getByRole('button', { name: '核对保存结果' }).click()
  await expect(input).toHaveValue('60')
  await expect(panel.getByRole('status')).toContainText('已核对')
  await input.fill('120')
  await panel.getByRole('button', { name: '保存测试有效期' }).click()
  await panel.getByRole('button', { name: '读取当前测试有效期' }).click()
  await expect(input).toHaveValue('120')
  await expect(panel.getByText('当前保存值：180 天')).toBeVisible()
  await input.focus()
  await expect(input).toBeFocused()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.evaluate(() => window.scrollTo(0, 0))
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`ai-policies-${width}.png`), fullPage: true })
  }
  await panel.getByRole('button', { name: '保存测试有效期' }).click()
  await expect(panel.getByRole('status')).toContainText('测试有效期已保存')
  expect(writes).toBe(3)
})

test('个人读取权限可看模型策略，不能修改平台配置', async ({ page }) => {
  let writes = 0
  await page.route('**/api/v1/**', async (route) => {
    if (route.request().method() !== 'GET') writes += 1
    const path = new URL(route.request().url()).pathname
    await route.fulfill(
      protocolResponse({
        status: 200,
        headers: { etag: '"1"' },
        json: path.endsWith('/me')
          ? {
              user: { id: '00000000-0000-4000-8000-000000000001', displayName: '模型用户' },
              csrfToken: 'ai-csrf',
              personalActions: ['ai.read'],
              platformActions: [],
              session: {
                createdAt: now,
                idleExpiresAt: now,
                absoluteExpiresAt: now,
                authorizationRevision: 1,
                identityCheckedAt: now,
              },
            }
          : path.endsWith('/test-policy')
            ? { revision: 1, updatedAt: now, validForSeconds: 604800 }
            : path.endsWith('/execution-policy')
              ? execution
              : { items: [], nextCursor: null, totalCount: null, snapshotAt: now },
      })
    )
  })
  await page.goto('/')
  await navigate(page, '模型运行策略')
  await expect(page.getByLabel('测试证明有效期限')).toBeDisabled()
  await expect(page.getByRole('button', { name: '保存测试有效期' })).toHaveCount(0)
  expect(writes).toBe(0)
})
