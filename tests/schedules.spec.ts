import { navigate } from './navigation'
import { expect, test, type Page, type Route } from '@playwright/test'
const now = '2026-10-09T00:00:00Z'
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const rule = {
  id: id(1),
  name: '工作日内容检查',
  kind: 'cron',
  cron: '0 9 * * 1-5',
  timezone: 'Asia/Shanghai',
  enabled: true,
  overlapPolicy: 'queue_one',
  misfirePolicy: 'run_once',
  dstPolicy: 'once_skip_missing',
  revision: 1,
  payload: {
    capability: 'quality.check',
    deckId: id(2),
    target: { scope: 'deck' },
    sourcePolicyMode: 'current_at_trigger',
  },
  nextPlannedAt: '2026-10-09T01:00:00Z',
  calculation: {
    algorithmVersion: 'calendar-cron-v1',
    parserVersion: 'cron-parser@5.10.1',
    timezoneDataVersion: '2025b',
    effectiveFrom: now,
    scanCursorAt: now,
    nextLocalTime: '2026-10-09T09:00:00',
  },
}
const deck = {
  id: id(2),
  ownerId: id(3),
  workspaceId: null,
  title: '季度经营分析',
  revision: 1,
  status: 'draft',
  currentVersionId: null,
  templateVersionId: null,
  favorite: false,
  updatedAt: now,
  trashedAt: null,
}
const list = (items: unknown[], nextCursor: string | null = null) => ({
  items,
  nextCursor,
  totalCount: null,
  snapshotAt: now,
})
async function fixture(
  page: Page,
  handle: (route: Route, path: string) => Promise<boolean>,
  manage = true
) {
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    if (await handle(route, path)) return
    const responses: Record<string, unknown> = {
      '/me': {
        user: { id: id(3), displayName: '定时测试用户' },
        csrfToken: 'schedule-csrf',
        platformActions: [],
        personalActions: ['deck.read', 'schedule.read', ...(manage ? ['schedule.manage'] : [])],
        session: {
          createdAt: now,
          idleExpiresAt: now,
          absoluteExpiresAt: now,
          authorizationRevision: 1,
          identityCheckedAt: now,
        },
      },
      '/workspaces': list([]),
      '/decks': list([deck]),
      '/schedules': list([rule]),
      [`/schedules/${rule.id}`]: rule,
      [`/schedules/${rule.id}/occurrences`]: list([]),
    }
    await route.fulfill({
      status: responses[path] ? 200 : 404,
      json: responses[path] ?? { code: 'NOT_FOUND', message: '未登记夹具' },
      headers: { etag: '"1"' },
    })
  })
  await page.goto('/')
  await navigate(page, '定时任务')
  await expect(page.getByRole('heading', { name: '定时任务', exact: true })).toBeVisible()
}

test('定时创建响应丢失重放原命令，桌面历史表格分页与DST诊断', async ({ page }, testInfo) => {
  const requests: { key: string | undefined; body: unknown }[] = []
  const occurrence = {
    id: id(10),
    taskId: id(10),
    scheduleId: rule.id,
    scheduleRevision: 1,
    plannedAt: null,
    dispatchedAt: null,
    startedAt: null,
    status: 'skipped',
    reason: 'dst_missing',
    localPlannedAt: '2026-03-08T02:30:00',
    utcOffsetMinutes: null,
    timezoneDataVersion: '2025b',
    decision: 'dst_missing',
    coveredFrom: null,
    coveredTo: null,
    mergedIntoId: null,
    triggerKey: 'local:America/New_York:2026-03-08T02:30:00',
    timezone: 'America/New_York',
  }
  await fixture(page, async (route, path) => {
    if (path === '/schedules' && route.request().method() === 'POST') {
      requests.push({
        key: route.request().headers()['idempotency-key'],
        body: route.request().postDataJSON(),
      })
      if (requests.length === 1) await route.abort('failed')
      else
        await route.fulfill({
          status: 201,
          json: { ...rule, ...(requests[0].body as object) },
          headers: { etag: '"1"' },
        })
      return true
    }
    if (path === `/schedules/${rule.id}/occurrences`) {
      const more = new URL(route.request().url()).searchParams.has('cursor')
      await route.fulfill({
        json: list(
          [{ ...occurrence, id: more ? id(11) : id(10), taskId: more ? id(11) : id(10) }],
          more ? null : 'second'
        ),
      })
      return true
    }
    return false
  })
  await page.getByLabel('任务名称', { exact: true }).fill('每日检查')
  await page.getByLabel('目标文稿').selectOption(deck.id)
  await page.getByRole('button', { name: '创建定时任务', exact: true }).click()
  await expect(page.getByRole('button', { name: '重试原创建请求' })).toBeVisible()
  await expect(page.getByRole('button', { name: '创建定时任务', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: '刷新', exact: true }).click()
  await expect(page.getByLabel('任务名称', { exact: true })).toBeDisabled()
  // 页面切换不能丢失未知创建的原命令，否则返回后会换键重复受理。
  await navigate(page, '管理设置')
  await expect(page.getByRole('heading', { name: '管理设置', exact: true })).toBeVisible()
  await navigate(page, '定时任务')
  await expect(page.getByRole('button', { name: '重试原创建请求' })).toBeVisible()
  await expect(page.getByRole('button', { name: '创建定时任务', exact: true })).toBeDisabled()
  await expect(page.getByLabel('任务名称', { exact: true })).toHaveValue('每日检查')
  expect(requests).toHaveLength(1)
  await page.getByRole('button', { name: '重试原创建请求' }).click()
  await expect(page.getByRole('status')).toContainText('已创建')
  expect(requests).toHaveLength(2)
  expect(requests[1]).toEqual(requests[0])
  expect(requests[0].key).toBeTruthy()
  const skippedRows = page.locator('.history tbody tr').filter({ hasText: '夏令时缺失时刻' })
  await expect(skippedRows).toHaveCount(1)
  await expect(skippedRows.first()).toContainText('已跳过')
  await page.getByRole('button', { name: '加载更多触发记录' }).click()
  await expect(skippedRows).toHaveCount(2)
  await expect(skippedRows.last()).toContainText('已跳过')
  await page.getByLabel('任务名称', { exact: true }).focus()
  await expect(page.getByLabel('任务名称', { exact: true })).toBeFocused()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true
  )
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: testInfo.outputPath('schedule-center.png'), fullPage: true })
})

test('定时规则冲突保留草稿，未知结果须读取当前规则且刷新不解除未知', async ({ page }) => {
  let current = { ...rule },
    writes = 0
  await fixture(page, async (route, path) => {
    if (path !== `/schedules/${rule.id}`) return false
    if (route.request().method() === 'PATCH') {
      writes += 1
      if (writes === 1) {
        current = { ...current, name: '其他窗口的新名称', revision: 2 }
        await route.fulfill({
          status: 412,
          json: { code: 'PRECONDITION_FAILED', message: '规则已更新' },
        })
      } else {
        expect(route.request().headers()['if-match']).toBe('"2"')
        current = { ...current, ...route.request().postDataJSON(), revision: 3 }
        await route.abort('failed')
      }
    } else await route.fulfill({ json: current, headers: { etag: `"${current.revision}"` } })
    return true
  })
  await page.getByRole('button', { name: /工作日内容检查/ }).click()
  await page.getByLabel('任务名称', { exact: true }).fill('我的草稿')
  await page.getByRole('button', { name: '保存定时规则' }).click()
  await expect(page.getByRole('alert')).toContainText('规则已更新')
  await expect(page.getByLabel('任务名称', { exact: true })).toHaveValue('我的草稿')
  await page.getByRole('button', { name: '读取当前规则并保留草稿' }).click()
  await expect(page.getByText(/当前规则：其他窗口的新名称/)).toBeVisible()
  await page.getByRole('button', { name: '保存定时规则' }).click()
  await expect(page.getByRole('button', { name: '保存定时规则' })).toBeDisabled()
  await page.getByRole('button', { name: '刷新', exact: true }).click()
  await expect(page.getByRole('button', { name: '保存定时规则' })).toBeDisabled()
  await page.getByRole('button', { name: '核对当前规则' }).click()
  await expect(page.getByText(/当前规则：我的草稿/)).toBeVisible()
  await expect(page.getByRole('button', { name: '保存定时规则' })).toBeEnabled()
  expect(writes).toBe(2)
})

test('只读定时权限允许查看记录，禁止创建和修改', async ({ page }) => {
  let writes = 0
  await fixture(
    page,
    async (route) => {
      if (route.request().method() !== 'GET') writes += 1
      return false
    },
    false
  )
  await expect(page.getByRole('button', { name: '新建定时任务' })).toHaveCount(0)
  await page.getByRole('button', { name: /工作日内容检查/ }).click()
  await expect(page.getByLabel('任务名称', { exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: '保存定时规则' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: '触发记录' })).toBeVisible()
  expect(writes).toBe(0)
})

test('定时搜索保留筛选分页，更换关键词从新快照开始', async ({ page }) => {
  const queries: string[] = []
  await fixture(page, async (route, path) => {
    if (path !== '/schedules') return false
    const url = new URL(route.request().url())
    queries.push(url.search)
    await route.fulfill({
      status: 200,
      json: list(
        [rule],
        url.searchParams.has('query') && !url.searchParams.has('cursor') ? 'filtered-cursor' : null
      ),
    })
    return true
  })
  await page.getByLabel('搜索定时任务').fill(' 检查 ')
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  await page.getByRole('button', { name: '下一页', exact: true }).click()
  expect(queries.at(-1)).toBe('?limit=10&query=%E6%A3%80%E6%9F%A5&cursor=filtered-cursor')
  await page.getByLabel('搜索定时任务').fill('工作日')
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  await expect.poll(() => queries.at(-1)).toBe('?limit=10&query=%E5%B7%A5%E4%BD%9C%E6%97%A5')
})
