import { protocolResponse } from './protocol-fixture'
import { expect, test } from '@playwright/test'
import { navigate } from './navigation'

test('队列概览独立权限、真实状态区分、读取失败保留快照与宽屏', async ({ page }, info) => {
  const now = '2026-10-11T00:00:00Z'
  let reads = 0,
    allowed = true
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    let body: unknown
    if (path === '/me')
      body = {
        user: { id: '00000000-0000-4000-8000-000000000001', displayName: '队列观察员' },
        csrfToken: 'test',
        personalActions: [],
        platformActions: allowed ? ['queue.read'] : ['runtime.read'],
        session: {
          createdAt: now,
          idleExpiresAt: now,
          absoluteExpiresAt: now,
          authorizationRevision: 1,
          identityCheckedAt: now,
        },
      }
    else if (path === '/workspaces')
      body = { items: [], nextCursor: null, totalCount: 0, snapshotAt: now }
    else if (path === '/queues') {
      reads++
      if (reads === 2) {
        await route.fulfill(
          protocolResponse({
            status: 503,
            json: { code: 'QUEUE_OBSERVATION_UNAVAILABLE', message: '队列状态暂时无法读取' },
          })
        )
        return
      }
      if (reads === 4) {
        await route.fulfill(
          protocolResponse({
            status: 403,
            json: { code: 'PERMISSION_DENIED', message: '当前账号没有队列读取权限' },
          })
        )
        return
      }
      body = {
        items: [
          {
            id: 'ai',
            revision: 1,
            state: 'running',
            waitingJobs: 7,
            activeJobs: 3,
            runningTasks: 2,
            oldestWaitingSeconds: 120,
            runtimeConfigId: '00000000-0000-4000-8000-000000000002',
          },
          {
            id: 'resource',
            revision: 2,
            state: 'degraded',
            waitingJobs: 1,
            activeJobs: 0,
            runningTasks: 0,
            oldestWaitingSeconds: 60,
            runtimeConfigId: '00000000-0000-4000-8000-000000000003',
          },
        ],
        nextCursor: null,
        totalCount: 2,
        snapshotAt: now,
      }
    } else {
      await route.fulfill(
        protocolResponse({ status: 503, json: { code: 'UNAVAILABLE', message: '其他设置未核验' } })
      )
      return
    }
    await route.fulfill(protocolResponse({ json: body }))
  })
  await page.goto('/')
  await navigate(page, '运行设置')
  await expect(page.getByRole('heading', { name: '队列运行概览' })).toBeVisible()
  const card = page.getByRole('article', { name: '队列运行概览' })
  await expect(card.getByRole('cell', { name: '正在取件' })).toBeVisible()
  await expect(card.getByRole('cell', { name: '待恢复取件' })).toBeVisible()
  await expect(card.getByRole('cell', { name: '7', exact: true })).toBeVisible()
  await expect(page.getByRole('tab', { name: '并发配置', exact: true })).toHaveCount(0)
  await expect(page.getByRole('tab', { name: '联网搜索', exact: true })).toHaveCount(0)
  expect(reads).toBe(1)
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`formal-queues-${width}.png`), fullPage: true })
  }
  await card.getByRole('button', { name: '刷新队列状态' }).click()
  await expect(card.getByRole('alert')).toContainText('暂时无法读取')
  await expect(card.getByText(/以下为上次读取结果/)).toBeVisible()
  await expect(card.getByRole('cell', { name: '7', exact: true })).toBeVisible()
  await card.getByRole('button', { name: '刷新队列状态' }).click()
  await expect(card.getByRole('alert')).toHaveCount(0)
  await card.getByRole('button', { name: '刷新队列状态' }).click()
  await expect(card.getByRole('alert')).toContainText('没有队列读取权限')
  await expect(card.getByRole('table')).toHaveCount(0)
  await expect(card.getByText(/以下为上次读取结果/)).toHaveCount(0)
  allowed = false
  const before = reads
  await page.reload()
  await navigate(page, '运行设置')
  await expect(page.getByRole('heading', { name: '队列运行概览' })).toHaveCount(0)
  expect(reads).toBe(before)
})
