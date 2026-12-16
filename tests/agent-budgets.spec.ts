import { protocolResponse, unloadFixturePage } from './protocol-fixture'
import { test, expect } from '@playwright/test'
import { navigate } from './navigation'

test.afterEach(unloadFixturePage)

const now = '2026-10-11T00:00:00Z'
const values = {
  contextMaxInputTokens: 24000,
  reservedOutputTokens: 4000,
  taskMaxModelRequests: 120,
  taskMaxToolCalls: 200,
  taskMaxSearchItems: 100,
  taskExecutionSeconds: 7200,
  qualityRepairLimit: 1,
}
test('Agent预算未知保存核对、CAS冲突保留草稿及桌面布局', async ({ page }, info) => {
  let saved = { revision: 1, effectiveVersion: 1, values: { ...values }, updatedAt: now },
    writes = 0
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    if (path === '/agent/policy' && route.request().method() === 'PATCH') {
      writes++
      expect(route.request().headers()['x-csrf-token']).toBe('budget-csrf')
      expect(route.request().headers()['if-match']).toBe(`"${saved.revision}"`)
      if (writes === 2) {
        saved = {
          ...saved,
          revision: 3,
          effectiveVersion: 3,
          values: { ...saved.values, taskMaxModelRequests: 60 },
        }
        await route.fulfill(
          protocolResponse({
            status: 412,
            json: { code: 'PRECONDITION_FAILED', message: '预算已更新' },
          })
        )
        return
      }
      saved = {
        ...saved,
        revision: saved.revision + 1,
        effectiveVersion: saved.revision + 1,
        values: { ...saved.values, ...route.request().postDataJSON() },
      }
      if (writes === 1) {
        await route.abort('failed')
        return
      }
      await route.fulfill(
        protocolResponse({ json: saved, headers: { etag: `"${saved.revision}"` } })
      )
      return
    }
    const body =
      path === '/me'
        ? {
            user: { id: '00000000-0000-4000-8000-000000000001', displayName: '预算管理员' },
            csrfToken: 'budget-csrf',
            personalActions: [],
            platformActions: ['platform.manage'],
            session: {
              createdAt: now,
              idleExpiresAt: now,
              absoluteExpiresAt: now,
              authorizationRevision: 1,
              identityCheckedAt: now,
            },
          }
        : path === '/agent/policy'
          ? saved
          : { items: [], nextCursor: null, totalCount: null, snapshotAt: now }
    await route.fulfill(
      protocolResponse({
        json: body,
        headers: path === '/agent/policy' ? { etag: `"${saved.revision}"` } : {},
      })
    )
  })
  await page.goto('/')
  await navigate(page, 'AI 管理')
  await page.getByRole('tab', { name: 'Agent 预算', exact: true }).click()
  const panel = page.getByRole('article', { name: 'Agent 预算' })
  const limit = panel.getByLabel('任务模型请求上限')
  await expect(limit).toHaveValue('120')
  for (const label of [
    '摘要触发消息数（条）',
    '摘要长度上限（token）',
    '页面生成并行上限（页）',
    '意图置信度阈值（0—1）',
  ])
    await expect(panel.getByLabel(label)).toHaveCount(0)
  await limit.focus()
  await expect(limit).toBeFocused()
  await page.getByRole('heading', { name: 'AI 引擎配置' }).click()
  await page.evaluate(() => window.scrollTo(0, 0))
  for (const viewport of [
    { width: 1440, height: 1000 },
    { width: 1920, height: 1000 },
    { width: 2560, height: 1000 },
    { width: 1440, height: 800 },
  ]) {
    await page.setViewportSize(viewport)
    await page.evaluate(() => window.scrollTo(0, 0))
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({
      path: info.outputPath(`formal-agent-budget-${viewport.width}x${viewport.height}.png`),
    })
    if (viewport.width === 1440) {
      const save = panel.getByRole('button', { name: '保存 Agent 预算', exact: true })
      await save.scrollIntoViewIfNeeded()
      await save.focus()
      await expect(save).toBeInViewport()
      await expect(save).toBeFocused()
      await page.screenshot({
        path: info.outputPath(`budget-save-${viewport.width}x${viewport.height}.png`),
      })
    }
  }
  await limit.fill('40')
  await panel.getByRole('button', { name: '保存 Agent 预算', exact: true }).click()
  await expect(panel.getByRole('alert')).toContainText('尚未确认')
  await expect(panel.getByRole('button', { name: '保存 Agent 预算', exact: true })).toBeDisabled()
  await panel.getByRole('button', { name: '核对保存结果' }).click()
  await expect(panel.getByRole('status')).toContainText('已核对')
  expect(writes).toBe(1)
  await limit.fill('50')
  await panel.getByRole('button', { name: '保存 Agent 预算', exact: true }).click()
  await panel.getByRole('button', { name: '读取当前预算' }).click()
  await expect(limit).toHaveValue('50')
  await expect(panel.getByText('当前保存值：60')).toBeVisible()
  await panel.getByRole('button', { name: '保存 Agent 预算', exact: true }).click()
  await expect(panel.getByRole('status')).toContainText('预算已保存')
  await panel.getByLabel('保留输出预算').fill('24000')
  await panel.getByRole('button', { name: '保存 Agent 预算', exact: true }).click()
  await expect(panel.getByRole('alert')).toContainText('小于')
  expect(writes).toBe(3)
})
test('普通模型用户不能读取平台Agent预算', async ({ page }) => {
  let reads = 0
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/agent/policy')) reads++
    await route.fulfill(
      protocolResponse({
        json: path.endsWith('/me')
          ? {
              user: { id: '00000000-0000-4000-8000-000000000001', displayName: '模型用户' },
              csrfToken: 'test',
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
          : { items: [], nextCursor: null, totalCount: null, snapshotAt: now },
      })
    )
  })
  await page.goto('/')
  await navigate(page, 'AI 管理')
  await expect(page.getByRole('tab', { name: 'Agent 预算', exact: true })).toHaveCount(0)
  expect(reads).toBe(0)
})
