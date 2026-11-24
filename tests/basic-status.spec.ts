import { protocolResponse } from './protocol-fixture'
import { expect, test } from '@playwright/test'
import { navigate } from './navigation'

test('基本状态独立权限、失败保留时间快照、撤权清空和三档桌面', async ({ page }, info) => {
  let reads = 0
  const now = '2026-10-16T00:00:00Z'
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    if (path === '/me')
      return route.fulfill(
        protocolResponse({
          json: {
            user: { id: '00000000-0000-4000-8000-000000000001', displayName: '运行观察员' },
            csrfToken: 'test',
            personalActions: [],
            platformActions: ['platform.status.read'],
            session: {
              createdAt: now,
              idleExpiresAt: now,
              absoluteExpiresAt: now,
              authorizationRevision: 1,
              identityCheckedAt: now,
            },
          },
        })
      )
    if (path === '/workspaces')
      return route.fulfill(
        protocolResponse({
          json: { items: [], nextCursor: null, totalCount: 0, snapshotAt: now },
        })
      )
    if (path === '/runtime/status') {
      reads++
      if (reads === 2 || reads === 3)
        return route.fulfill(
          protocolResponse({
            status: reads === 2 ? 503 : 403,
            json: { code: 'UNAVAILABLE', message: reads === 2 ? '状态暂不可读' : '权限已撤销' },
          })
        )
      return route.fulfill(
        protocolResponse({
          json: {
            api: 'degraded',
            worker: 'unavailable',
            database: 'healthy',
            queue: 'healthy',
            minio: 'unavailable',
          },
        })
      )
    }
    return route.fulfill(
      protocolResponse({ status: 404, json: { code: 'NOT_FOUND', message: '未登记夹具' } })
    )
  })
  await page.goto('/')
  await navigate(page, '运行设置')
  const panel = page.getByRole('article', { name: '基本运行状态' })
  await panel.getByRole('heading', { name: '基本运行状态' }).focus()
  await expect(panel.getByRole('heading', { name: '基本运行状态' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(panel.getByRole('button', { name: '刷新运行状态' })).toBeFocused()
  await expect(panel.getByRole('cell', { name: '部分异常', exact: true })).toBeVisible()
  await expect(panel.getByRole('cell', { name: '不可用', exact: true })).toHaveCount(2)
  await expect(page.getByRole('heading', { name: '队列运行概览' })).toHaveCount(0)
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`basic-status-${width}.png`), fullPage: true })
  }
  await panel.getByRole('button', { name: '刷新运行状态' }).click()
  await expect(panel.getByText(/以下为上次结果/)).toBeVisible()
  // 共用表格将表头和正文分别渲染；直接核对旧快照的数据，避免依赖内部表格数量。
  await expect(panel.getByRole('cell', { name: '部分异常', exact: true })).toBeVisible()
  await panel.getByRole('button', { name: '刷新运行状态' }).click()
  await expect(panel.getByRole('alert')).toHaveText('权限已撤销')
  await expect(panel.getByRole('table')).toHaveCount(0)
})
