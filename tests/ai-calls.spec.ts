import { protocolResponse } from './protocol-fixture'
import { expect, test, type Page } from '@playwright/test'
import type { AiCallLog, AiInvocation } from '@aippt/protocol/types'
import { chooseSelectOption, navigate } from './navigation'
const now = '2026-10-10T00:00:00Z',
  owner = '00000000-0000-4000-8000-000000000001',
  team = '00000000-0000-4000-8000-000000000002',
  callId = '00000000-0000-4000-8000-000000000006',
  invocationId = '00000000-0000-4000-8000-000000000007'
const log: AiCallLog = {
  id: callId,
  invocationId,
  scope: 'personal',
  workspaceId: null,
  ownerId: owner,
  providerId: '00000000-0000-4000-8000-000000000004',
  modelId: null,
  featureKey: null,
  purpose: 'discovery',
  taskId: null,
  stepId: null,
  deckId: null,
  pageId: null,
  providerName: '中文目录服务',
  modelName: null,
  modelKey: null,
  protocol: 'openai_compatible',
  adapterVersion: 'openai_compatible-catalog-v1',
  providerRevision: 1,
  modelRevision: null,
  credentialRevision: 1,
  candidateOrdinal: null,
  retryOrdinal: 0,
  requestOrdinal: 1,
  providerRequestId: null,
  status: 'unknown',
  resultDisposition: 'not_applicable',
  httpStatus: null,
  latencyMs: 15000,
  usage: {
    promptTokens: null,
    completionTokens: null,
    imageCount: null,
    vectorCount: null,
    documentCount: null,
    costAmount: null,
    currency: null,
    estimated: false,
  },
  authorizationSnapshot: {
    authorizationVersion: 1,
    sourcePolicyVersion: null,
    taskControlEpoch: null,
    planVersion: null,
  },
  error: {
    code: 'AI_CATALOG_FAILED',
    message: '目录请求未取得完整结果',
    httpStatus: null,
    classification: 'unknown',
  },
  createdAt: now,
  startedAt: now,
  finishedAt: null,
  revision: 3,
  physicalState: 'unknown',
  capacityReleaseAt: '2026-10-10T00:00:30Z',
}
const invocation: AiInvocation = {
  id: invocationId,
  scope: 'personal',
  workspaceId: null,
  featureKey: null,
  purpose: 'discovery',
  parentInvocationId: null,
  taskId: null,
  stepId: null,
  deckId: null,
  pageId: null,
  status: 'waiting',
  failoverLimit: 1,
  maxTotalRequests: 1,
  candidateCount: 0,
  requestCount: 1,
  candidates: [],
  skippedCandidates: [],
  requests: [log],
  selectedModelId: null,
  selectedModelName: null,
  stopReason: null,
  error: log.error,
  deadlineAt: '2026-10-10T00:00:15Z',
  createdAt: now,
  finishedAt: null,
}
const list = (items: unknown[], nextCursor: string | null = null) => ({
  items,
  nextCursor,
  totalCount: null,
  snapshotAt: now,
})
async function enter(page: Page) {
  await page.goto('/')
  await navigate(page, 'AI 管理')
  await page.getByRole('tab', { name: '调用记录', exact: true }).click()
}
const me = (actions: string[]) => ({
  user: { id: owner, displayName: '调用管理员' },
  csrfToken: 'test-csrf',
  personalActions: actions,
  platformActions: [],
  session: {
    createdAt: now,
    idleExpiresAt: now,
    absoluteExpiresAt: now,
    authorizationRevision: 1,
    identityCheckedAt: now,
  },
})

test('调用记录分页筛选、未知调用链只读刷新、焦点与桌面布局', async ({ page }, info) => {
  let chainReads = 0,
    writes = 0
  const queries: string[] = []
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname.replace('/api/v1', '')
    if (req.method() !== 'GET') writes++
    let data: unknown = list([])
    if (path === '/me') data = me(['ai.use', 'ai.manage'])
    if (path === '/ai/call-logs') {
      queries.push(url.search)
      data = list(
        url.searchParams.has('cursor')
          ? [
              {
                ...log,
                id: '00000000-0000-4000-8000-000000000008',
                status: 'succeeded',
                physicalState: 'ended',
                capacityReleaseAt: null,
              },
            ]
          : [log],
        url.searchParams.has('cursor') ? null : 'page-2'
      )
    }
    if (path === `/ai/call-logs/${callId}`) data = log
    if (path === `/ai/invocations/${invocationId}`) {
      chainReads++
      data = invocation
    }
    await route.fulfill(protocolResponse({ json: data }))
  })
  await enter(page)
  const region = page.getByRole('region', { name: '调用记录', exact: true })
  await expect(region.getByText('未知或不适用', { exact: true })).toBeVisible()
  await expect(region.getByText(/已于 .* 到期；供应商结果仍未知，不能视为成功/)).toBeVisible()
  await region.getByRole('button', { name: '下一页' }).click()
  await expect(region.getByText('第 2 页', { exact: false })).toBeVisible()
  await expect(region.getByText('本地容量租约', { exact: false })).toHaveCount(0)
  await region.getByRole('button', { name: '上一页' }).click()
  await chooseSelectOption(page, region, '请求状态', '结果未知')
  await region.getByRole('button', { name: '查询', exact: true }).click()
  expect(queries.at(-1)).toContain('status=unknown')
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`ai-calls-${width}.png`), fullPage: true })
  }
  await page.setViewportSize({ width: 1440, height: 1000 })
  await region.getByRole('button', { name: '查看调用链', exact: true }).click()
  const detail = page.getByRole('dialog', { name: '调用详情', exact: true })
  await expect(detail.getByText('等待结果核对', { exact: true })).toBeVisible()
  await expect(
    detail.getByText('本地容量租约到期只释放本机并发槽，不代表供应商已结束或结果成功。')
  ).toBeVisible()
  await detail.getByText('技术详情', { exact: true }).first().click()
  await expect(detail.getByText(/已于 .* 到期；供应商结果仍未知，不能视为成功/)).toBeVisible()
  await expect(page.getByLabel('管理范围')).toBeDisabled()
  await detail.getByRole('button', { name: '刷新调用链' }).click()
  await expect.poll(() => chainReads).toBe(2)
  expect(writes).toBe(0)
  await page.screenshot({ path: info.outputPath('ai-call-detail-1440.png'), fullPage: true })
  await detail.getByRole('button', { name: '关闭调用详情' }).focus()
  await page.keyboard.press('Escape')
  await expect(region.getByRole('button', { name: '查看调用链', exact: true })).toBeFocused()
})
test('调用列表失败/日期拒绝、详情撤权清理、团队范围与无权限不外呼', async ({ page }) => {
  let reads = 0,
    detailReads = 0,
    actions = ['ai.use'],
    fail = true
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname.replace('/api/v1', '')
    let data: unknown = list([])
    if (path === '/me') data = me(actions)
    if (path === '/workspaces')
      data = list([
        {
          id: team,
          revision: 1,
          name: '调用团队',
          actions: ['ai.use'],
        },
      ])
    if (path === `/workspaces/${team}`)
      data = {
        id: team,
        revision: 1,
        name: '调用团队',
        actions: ['ai.use'],
      }
    if (path === '/ai/call-logs') {
      reads++
      if (fail) {
        fail = false
        await route.fulfill(
          protocolResponse({
            status: 503,
            json: { code: 'CALLS_UNAVAILABLE', message: '记录暂不可用' },
          })
        )
        return
      }
      if (req.headers()['x-workspace-id']) {
        expect(req.headers()['x-workspace-id']).toBe(team)
        data = list([])
      } else data = list([log])
    }
    if (path === `/ai/call-logs/${callId}`) data = log
    if (path === `/ai/invocations/${invocationId}`) {
      detailReads++
      if (detailReads > 1) {
        await route.fulfill(
          protocolResponse({
            status: 403,
            json: { code: 'PERMISSION_DENIED', message: '调用权限已撤销' },
          })
        )
        return
      }
      data = invocation
    }
    await route.fulfill(protocolResponse({ json: data }))
  })
  await enter(page)
  await expect(page.getByRole('alert')).toContainText('记录暂不可用')
  await page.getByRole('button', { name: '刷新记录' }).click()
  await page.getByLabel('开始时间', { exact: true }).fill('2026-10-11T00:00')
  await page.getByLabel('结束时间', { exact: true }).fill('2026-10-10T00:00')
  await page.getByRole('button', { name: '查询', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('开始时间不得晚于结束时间')
  expect(reads).toBe(2)
  await page.getByRole('button', { name: '查看调用链', exact: true }).click()
  const detail = page.getByRole('dialog', { name: '调用详情', exact: true })
  await expect(detail.getByText('等待结果核对', { exact: true })).toBeVisible()
  await detail.getByRole('button', { name: '刷新调用链' }).click()
  await expect(detail.getByRole('alert')).toContainText('调用权限已撤销')
  await expect(detail.getByText('中文目录服务', { exact: false })).toHaveCount(0)
  await detail.getByRole('button', { name: '关闭调用详情' }).click()
  await chooseSelectOption(page, page, '管理范围', '团队 · 调用团队')
  await expect(
    page.getByText('当前范围暂无调用记录。拉取模型后可在这里查看实际请求。')
  ).toBeVisible()
  actions = ['ai.read', 'ai.manage']
  await enter(page)
  await expect(page.getByText('当前范围没有读取调用记录的权限。')).toBeVisible()
  expect(reads).toBe(3)
})
