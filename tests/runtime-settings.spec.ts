import { protocolResponse } from './protocol-fixture'
import { setLanguage, captureLanguageLayouts } from './language'
import { navigate } from './navigation'
import { expect, test } from '@playwright/test'
import { publicValidator } from '@aippt/protocol/validate'

const now = '2026-10-08T00:00:00Z'
const searchCredential = {
  provider: 'brave',
  enabled: false,
  configured: false,
  hint: null,
  revision: 1,
  updatedAt: now,
}
const runtime = {
  revision: 1,
  updatedAt: now,
  scanIntervalMs: 1000,
  scanBatchSize: 100,
  scanTimeBudgetMs: 200,
  stepLeaseSeconds: 60,
  heartbeatSeconds: 10,
  dispatchLeaseSeconds: 30,
  dispatchRetryBaseMs: 1000,
  dispatchRetryMaxMs: 30000,
  dispatchRecheckSeconds: 30,
  admissionWakeMs: 1000,
  configurationVerifySeconds: 5,
  scheduleScanSeconds: 1,
  misfireGraceSeconds: 60,
  occurrenceExpandLimit: 100,
  scheduleCandidatesPerBatch: 1000,
}
const me = (manage = true) => ({
  user: { id: '00000000-0000-4000-8000-000000000010', displayName: '运行管理员' },
  csrfToken: 'runtime-csrf',
  platformActions: manage ? ['runtime.read', 'runtime.manage'] : ['runtime.read'],
  personalActions: [],
  session: {
    createdAt: now,
    idleExpiresAt: now,
    absoluteExpiresAt: now,
    authorizationRevision: 1,
    identityCheckedAt: now,
  },
})

test('运行设置保存未知先核对，修订冲突保留草稿，桌面可键盘访问', async ({ page }, testInfo) => {
  let waiting = {
    revision: 1,
    updatedAt: now,
    warnAfterSeconds: 86400,
    expiresAfterSeconds: 172800,
  }
  let patches = 0
  // 夹具只证明浏览器交互；策略权限、CAS和等待计时另有真实PG/HTTP回归。
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    if (path === '/task-policies/waiting' && route.request().method() === 'PATCH') {
      patches += 1
      expect(route.request().headers()['x-csrf-token']).toBe('runtime-csrf')
      expect(route.request().headers()['if-match']).toBe(`"${waiting.revision}"`)
      const body = route.request().postDataJSON() as {
        warnAfterSeconds: number
        expiresAfterSeconds: number
      }
      if (patches === 1) {
        waiting = { ...waiting, ...body, revision: waiting.revision + 1 }
        await route.abort('failed')
      } else if (patches === 2) {
        waiting = { ...waiting, warnAfterSeconds: 180, revision: waiting.revision + 1 }
        await route.fulfill(
          protocolResponse({
            status: 412,
            json: { code: 'PRECONDITION_FAILED', message: '设置已更新' },
          })
        )
      } else {
        waiting = { ...waiting, ...body, revision: waiting.revision + 1 }
        await route.fulfill(
          protocolResponse({
            status: 200,
            json: waiting,
            headers: { etag: `"${waiting.revision}"` },
          })
        )
      }
      return
    }
    const body =
      path === '/me'
        ? me()
        : path === '/search/providers/brave'
          ? searchCredential
          : path === '/task-policies/runtime'
            ? runtime
            : path === '/task-policies/waiting'
              ? waiting
              : { items: [], nextCursor: null, totalCount: null, snapshotAt: now }
    await route.fulfill(
      protocolResponse({
        status: 200,
        json: body,
        headers: 'revision' in body ? { etag: `"${body.revision}"` } : {},
      })
    )
  })
  await page.goto('/')
  await navigate(page, '运行设置')
  const runtimeNavigation = page.getByRole('navigation', { name: '运行设置分区' })
  await expect(runtimeNavigation.getByRole('tab', { name: '并发配置' })).toBeVisible()
  await expect(runtimeNavigation.getByRole('tab', { name: '联网搜索' })).toBeVisible()
  await expect(runtimeNavigation.getByRole('tab', { name: '人工等待期限' })).toBeVisible()
  await expect(runtimeNavigation.getByRole('tab', { name: '执行与扫描' })).toBeVisible()
  const searchLink = runtimeNavigation.getByRole('tab', { name: '联网搜索' })
  await runtimeNavigation.getByRole('tab', { name: '并发配置' }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(searchLink).toHaveAttribute('aria-selected', 'true')
  await page.getByRole('heading', { name: '联网搜索', exact: true }).focus()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('checkbox', { name: '启用 Brave 搜索' })).toBeFocused()
  await page.getByRole('tab', { name: '人工等待期限', exact: true }).click()
  const waitingPanel = page
    .getByRole('article')
    .filter({ has: page.getByRole('heading', { name: '人工等待期限' }) })
  const warning = waitingPanel.getByLabel('等待告警时间 秒')
  await expect(warning).toHaveValue('86400')
  await warning.focus()
  await expect(warning).toBeFocused()
  await warning.fill('120')
  await setLanguage(page, 'en-US')
  await expect(page.getByLabel('Wait warning threshold seconds')).toHaveValue('120')
  const fields = await page
    .getByRole('spinbutton', { name: /^Wait .* seconds$/ })
    .evaluateAll((inputs) =>
      inputs.map((input) => {
        const { y, height } = input.parentElement!.getBoundingClientRect()
        return { y, height }
      })
    )
  expect(fields).toHaveLength(2)
  expect(fields[0]).toEqual(fields[1])
  expect(fields[0].height).toBe(40)
  await captureLanguageLayouts(page, testInfo, 'runtime-waiting-en')
  await setLanguage(page, 'zh-CN')
  await expect(warning).toHaveValue('120')
  await waitingPanel.getByRole('button', { name: '保存等待期限' }).click()
  await expect(waitingPanel.getByRole('alert')).toContainText('保存结果尚未确认')
  await expect(waitingPanel.getByRole('button', { name: '保存等待期限' })).toBeDisabled()
  await waitingPanel.getByRole('button', { name: '核对保存结果' }).click()
  await expect(waitingPanel.getByRole('status')).toContainText('当前等待期限与发送内容一致')
  expect(patches).toBe(1)
  await warning.fill('150')
  await waitingPanel.getByRole('button', { name: '保存等待期限' }).click()
  await expect(waitingPanel.getByRole('alert')).toContainText('草稿已保留')
  await waitingPanel.getByRole('button', { name: '读取当前等待期限' }).click()
  await expect(warning).toHaveValue('150')
  await expect(waitingPanel.getByText('当前保存值：180')).toBeVisible()
  await waitingPanel.getByRole('button', { name: '保存等待期限' }).click()
  await expect(waitingPanel.getByRole('status')).toHaveText('等待期限已保存，仅影响新建任务。')
  await page.getByRole('tab', { name: '执行与扫描', exact: true }).click()
  const execution = page
    .getByRole('article')
    .filter({ has: page.getByRole('heading', { name: '执行与扫描' }) })
  await execution.getByLabel('执行心跳间隔 秒').fill('21')
  await execution.getByRole('button', { name: '保存运行参数' }).click()
  await expect(execution.getByRole('alert')).toContainText('至少容纳三次心跳')
  await execution.getByLabel('执行心跳间隔 秒').fill('10')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true
  )
  await page.evaluate(() => window.scrollTo(0, 0))
  for (const [width, height] of [
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
    [1440, 800],
  ]) {
    await page.setViewportSize({ width, height })
    await page.evaluate(() => window.scrollTo(0, 0))
    await expect(
      execution.getByRole('button', { name: '保存运行参数', exact: true })
    ).toBeInViewport({ ratio: 1 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({
      path: testInfo.outputPath(`runtime-settings-${width}x${height}.png`),
      fullPage: true,
    })
  }
})

test('运行只读权限隐藏保存动作', async ({ page }) => {
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    const body =
      path === '/me'
        ? me(false)
        : path === '/search/providers/brave'
          ? searchCredential
          : path === '/runtime-configs'
            ? {
                items: [
                  {
                    id: '00000000-0000-4000-8000-000000000070',
                    key: 'tasks.concurrency.platform',
                    revision: 1,
                    schemaVersion: 1,
                    value: { maxConcurrency: 8 },
                    scope: 'platform',
                    resourceKey: null,
                    occupancy: 2,
                  },
                ],
                nextCursor: null,
                totalCount: null,
                snapshotAt: now,
              }
            : path === '/task-policies/runtime'
              ? runtime
              : path === '/task-policies/waiting'
                ? {
                    revision: 1,
                    updatedAt: now,
                    warnAfterSeconds: 86400,
                    expiresAfterSeconds: 172800,
                  }
                : { items: [], nextCursor: null, totalCount: null, snapshotAt: now }
    await route.fulfill(protocolResponse({ status: 200, json: body, headers: { etag: '"1"' } }))
  })
  await page.goto('/')
  await navigate(page, '运行设置')
  await page.getByRole('tab', { name: '人工等待期限', exact: true }).click()
  await expect(page.getByLabel('等待告警时间 秒')).toHaveValue('86400')
  await expect(page.getByLabel('等待告警时间 秒')).toBeDisabled()
  await expect(page.getByRole('button', { name: '保存等待期限' })).toHaveCount(0)
  await page.getByRole('tab', { name: '并发配置', exact: true }).click()
  await expect(page.getByLabel('最大并发')).toBeDisabled()
  await expect(page.getByRole('button', { name: '保存并发' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '保存搜索配置' })).toHaveCount(0)
  await page.getByRole('tab', { name: '联网搜索', exact: true }).click()
  await expect(page.getByLabel('替换 API 密钥')).toBeDisabled()
})

test('搜索凭证替换、保留、清除，未知不重发且修订冲突先核对', async ({ page }, info) => {
  let state = { ...searchCredential, hint: null as string | null },
    mode: 'success' | 'unknown' | 'conflict' | 'denied' = 'success'
  const patches: Record<string, unknown>[] = []
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname.replace('/api/v1', '')
    if (path === '/search/providers/brave' && req.method() === 'PATCH') {
      const body = req.postDataJSON()
      expect(publicValidator.check('SearchCredentialPatch', body)).toEqual([])
      patches.push(body)
      expect(req.headers()['if-match']).toBe(`"${state.revision}"`)
      expect(req.headers()['x-csrf-token']).toBe('runtime-csrf')
      if (mode === 'denied') {
        await route.fulfill(
          protocolResponse({ status: 403, json: { code: 'FORBIDDEN', message: '已撤销配置权限' } })
        )
        return
      }
      if (mode === 'conflict') {
        state = { ...state, revision: state.revision + 1 }
        await route.fulfill(
          protocolResponse({
            status: 412,
            json: { code: 'PRECONDITION_FAILED', message: '配置已更新' },
          })
        )
        return
      }
      state = {
        ...state,
        enabled: body.enabled,
        revision: state.revision + 1,
        ...(body.apiKey === null
          ? { configured: false, hint: null }
          : typeof body.apiKey === 'string'
            ? { configured: true, hint: '…1234' }
            : {}),
      }
      if (mode === 'unknown') {
        await route.abort()
        return
      }
    }
    const data =
      path === '/me'
        ? me()
        : path === '/search/providers/brave'
          ? state
          : path === '/task-policies/runtime'
            ? runtime
            : path === '/task-policies/waiting'
              ? {
                  revision: 1,
                  updatedAt: now,
                  warnAfterSeconds: 86400,
                  expiresAfterSeconds: 172800,
                }
              : { items: [], nextCursor: null, totalCount: null, snapshotAt: now }
    await route.fulfill(
      protocolResponse({
        json: data,
        headers: 'revision' in data ? { etag: `"${data.revision}"` } : {},
      })
    )
  })
  await page.goto('/')
  await navigate(page, '运行设置')
  await page.getByRole('tab', { name: '联网搜索', exact: true }).click()
  const panel = page
      .getByRole('article')
      .filter({ has: page.getByRole('heading', { name: '联网搜索', exact: true }) }),
    key = panel.getByLabel('替换 API 密钥'),
    save = panel.getByRole('button', { name: '保存搜索配置' }),
    read = panel.getByRole('button', { name: '读取当前搜索配置' })
  await expect(key).toHaveValue('')
  await key.focus()
  await expect(key).toBeFocused()
  await key.fill('test-only-1234')
  await panel.getByLabel('启用 Brave 搜索').check()
  await save.click()
  await expect(panel.getByText('搜索配置已保存。', { exact: true })).toBeVisible()
  await expect(key).toHaveValue('')
  await expect(panel.getByText(/凭证：已配置/)).toBeVisible()
  await save.click()
  await expect.poll(() => patches.length).toBe(2)
  expect(patches[1]).toEqual({ enabled: true })
  await expect(save).toBeEnabled()
  await panel.getByLabel('清除现有凭证').check()
  await save.click()
  await expect.poll(() => state.configured).toBe(false)
  expect(patches[2]).toEqual({ enabled: true, apiKey: null })
  await expect(save).toBeEnabled()
  mode = 'unknown'
  await key.fill('test-unknown-1234')
  await save.click()
  await expect(panel.getByRole('alert')).toContainText('保存结果尚未确认')
  await expect(save).toBeDisabled()
  await expect(key).toHaveValue('')
  await panel.getByRole('button', { name: '核对保存结果' }).click()
  await expect(panel.getByRole('status')).toContainText('无法据此确认上次替换是否成功')
  expect(patches).toHaveLength(4)
  mode = 'conflict'
  await key.fill('test-conflict-1234')
  await save.click()
  await expect(panel.getByRole('alert')).toContainText('搜索配置已更新')
  await expect(save).toBeDisabled()
  await expect(key).toHaveValue('')
  await read.click()
  await expect(save).toBeEnabled()
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await panel.screenshot({ path: info.outputPath(`search-credentials-${width}.png`) })
  }
  expect(
    await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))
  ).not.toContain('test-')
  mode = 'denied'
  await key.fill('test-denied-1234')
  await save.click()
  await expect(panel.getByRole('alert')).toContainText('已撤销配置权限')
  await expect(key).toHaveCount(0)
})
