import { protocolResponse } from './protocol-fixture'
import { expect, test, type Page } from '@playwright/test'
import type { AiFeature, AiModel } from '@aippt/protocol/types'
import { chooseSelectOption, navigate } from './navigation'
const now = '2026-10-10T00:00:00Z'
const owner = '00000000-0000-4000-8000-000000000001'
const member = '00000000-0000-4000-8000-000000000002'
const team = '00000000-0000-4000-8000-000000000003'
const ids = ['00000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000006']
const adminActions = [
  'workspace.read',
  'workspace.manage',
  'workspace.members.manage',
  'workspace.roles.assign',
  'ai.use',
  'ai.manage',
]
const names: [AiFeature['key'], string][] = [
  ['conversation', '创作 Agent'],
  ['content_review', '内容检查'],
  ['document_understanding', '资料理解'],
  ['embedding', '向量检索'],
  ['rerank', '检索重排'],
]
const features = (): AiFeature[] =>
  names.map(([key, name]) => ({
    key,
    name,
    description: '按当前范围维护候选顺序与调用上限。',
    ownerId: owner,
    workspaceId: null,
    scope: 'personal',
    revision: 1,
    failoverLimit: 3,
    maxTotalRequests: 6,
    bindings: [],
  }))
const model = (i: number): AiModel => ({
  id: ids[i],
  revision: 1,
  providerId: '00000000-0000-4000-8000-000000000004',
  providerName: '中文模型服务',
  protocol: 'openai_compatible',
  ownerId: owner,
  scope: 'personal',
  workspaceId: null,
  visibility: 'private',
  access: 'owned',
  modelKey: `model-${i}`,
  displayName: ['主模型', '备选模型'][i],
  kind: 'language',
  apiMode: 'chat_completions',
  capabilities: ['text_input', 'text_output', 'tool_calling'],
  timeoutSeconds: 90,
  temperature: null,
  maxTokens: null,
  extraRetries: 1,
  parameters: {},
  contextWindowTokens: null,
  tokenCountingMode: 'conservative_estimate',
  embeddingSpaceId: null,
  embeddingCompatibility: 'not_applicable',
  embeddingInputType: null,
  enabled: true,
  availability: 'available',
  supportedParameters: ['temperature', 'maxTokens', 'topP'],
  lastTest: null,
  createdAt: now,
  updatedAt: now,
  deletedAt: null,
  deletionImpact: null,
})
function me(actions: string[], userId = owner) {
  return {
    user: { id: userId, displayName: '功能管理用户' },
    csrfToken: 'features-csrf',
    personalActions: actions,
    platformActions: [],
    session: {
      createdAt: now,
      idleExpiresAt: now,
      absoluteExpiresAt: now,
      authorizationRevision: 1,
      identityCheckedAt: now,
    },
  }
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
  await page
    .getByRole('navigation', { name: 'AI 管理模块' })
    .getByRole('tab', { name: '功能绑定', exact: true })
    .click()
  await expect(page.getByRole('heading', { name: '功能绑定', exact: true })).toBeVisible()
}
const row = (page: Page, name = '创作 Agent') =>
  page.locator('[data-feature-key]').filter({ has: page.getByText(name, { exact: true }) })
const panel = (page: Page) => page.getByRole('region', { name: '创作 Agent', exact: true })

test('功能首次读取失败后重试初始化绑定和预算，后续读取保留草稿', async ({ page }) => {
  const current = features()[0]
  current.failoverLimit = 2
  current.maxTotalRequests = 4
  current.bindings = [
    {
      modelId: ids[0],
      priority: 1,
      modelName: '主模型',
      providerName: '中文模型服务',
      extraRetries: 1,
      source: 'workspace',
      availability: 'available',
    },
  ]
  let reads = 0
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    if (
      path === '/ai/features/conversation' &&
      route.request().method() === 'GET' &&
      ++reads === 1
    ) {
      await route.fulfill(
        protocolResponse({ status: 503, json: { code: 'TEMPORARY', message: '首次读取失败' } })
      )
      return
    }
    if (route.request().method() === 'PUT') {
      expect(route.request().postDataJSON()).toEqual({
        bindings: [{ modelId: ids[0], priority: 1 }],
      })
      current.revision++
    }
    await route.fulfill(
      protocolResponse({
        json:
          path === '/me'
            ? me(['ai.use', 'ai.manage'])
            : path === '/ai/features'
              ? { items: [current] }
              : path.startsWith('/ai/features/conversation')
                ? current
                : list([]),
        headers: { etag: `"${current.revision}"` },
      })
    )
  })
  await enter(page)
  await row(page)
    .getByRole('button', { name: /编辑功能绑定：/ })
    .click()
  await expect(page.getByRole('alert')).toContainText('首次读取失败')
  await page.getByRole('button', { name: '读取当前功能并保留草稿' }).click()
  await expect(panel(page).getByRole('button', { name: '移除 主模型' })).toBeVisible()
  await expect(panel(page).getByLabel('最多尝试不同可用候选')).toHaveValue('2')
  await expect(panel(page).getByLabel('逻辑调用请求总上限')).toHaveCount(0)
  await expect(panel(page)).toContainText('更改用于新任务。')
  await panel(page).getByRole('button', { name: '保存完整绑定顺序' }).click()
  await expect(panel(page).getByRole('status')).toContainText('完整绑定顺序已保存')
  // 最新快照撤销模型授权后，草稿行必须同步服务端元数据。
  current.bindings[0].availability = 'authorization_revoked'
  current.bindings[0].extraRetries = 0
  current.revision++
  await page.getByRole('button', { name: '读取当前功能并保留草稿' }).click()
  await expect(panel(page).getByText('授权已撤销', { exact: true })).toBeVisible()
  await expect(panel(page).locator('.request-cards > .surface-card')).toHaveCount(0)
  await panel(page).getByLabel('最多尝试不同可用候选').fill('5')
  await panel(page).getByRole('button', { name: '移除 主模型' }).click()
  await page.getByRole('button', { name: '读取当前功能并保留草稿' }).click()
  await expect(panel(page).getByLabel('最多尝试不同可用候选')).toHaveValue('5')
  await expect(panel(page).getByText('当前草稿没有候选模型。')).toBeVisible()
})

test('重新读取绑定更新模型元数据，同时保留候选排序和预算草稿', async ({ page }) => {
  const current = features()[0]
  current.bindings = ids.map((modelId, index) => ({
    modelId,
    priority: index + 1,
    modelName: model(index).displayName,
    providerName: '中文模型服务',
    extraRetries: 1,
    source: 'workspace',
    availability: 'available',
  }))
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    await route.fulfill(
      protocolResponse({
        headers: { etag: `"${current.revision}"` },
        json:
          path === '/me'
            ? me(['ai.use', 'ai.manage'])
            : path === '/ai/features'
              ? { items: [current] }
              : path === '/ai/features/conversation'
                ? current
                : list([]),
      })
    )
  })
  await enter(page)
  await expect(panel(page).locator('.binding-draft > li')).toHaveCount(2)
  await panel(page).getByRole('button', { name: '上移 备选模型', exact: true }).click()
  await panel(page).getByLabel('最多尝试不同可用候选').fill('5')
  current.revision++
  current.bindings[0].modelName = '主模型新名称'
  current.bindings[0].providerName = '新供应商名称'
  current.bindings[0].availability = 'authorization_revoked'
  current.bindings[0].extraRetries = 0
  current.bindings[1].extraRetries = 0
  await panel(page).getByRole('button', { name: '读取当前功能并保留草稿' }).click()
  const draft = panel(page).locator('.binding-draft > li')
  await expect(draft.locator('strong')).toHaveText(['备选模型', '主模型新名称'])
  await expect(draft.nth(1)).toContainText('新供应商名称')
  await expect(draft.nth(1)).toContainText('授权已撤销')
  await expect(draft.nth(1)).toContainText('额外重试 0 次')
  await expect(draft.nth(0)).toContainText('额外重试 0 次')
  await expect(panel(page).getByLabel('最多尝试不同可用候选')).toHaveValue('5')
  await expect(panel(page).getByLabel('逻辑调用请求总上限')).toHaveCount(0)
})

for (const responseStatus of [0, 408, 429])
  test(`统一Agent与资料绑定、搜索分页、排序${responseStatus || '丢响应'}核对、预算冲突与清空`, async ({
    page,
  }, info) => {
    const state = features()
    let putCount = 0,
      patchCount = 0
    const queries: string[] = []
    await page.route('**/api/v1/**', async (route) => {
      const url = new URL(route.request().url()),
        path = url.pathname.replace('/api/v1', '')
      const current = state[0]
      if (path === '/ai/features/conversation/bindings' && route.request().method() === 'PUT') {
        putCount++
        expect(route.request().headers()['if-match']).toBe(`"${current.revision}"`)
        expect(route.request().headers()['x-csrf-token']).toBe('features-csrf')
        const body = route.request().postDataJSON() as {
          bindings: { modelId: string; priority: number }[]
        }
        current.bindings = body.bindings.map((binding) => ({
          ...binding,
          modelName: model(ids.indexOf(binding.modelId)).displayName,
          providerName: '中文模型服务',
          extraRetries: 1,
          source: 'workspace',
          availability: 'available',
        }))
        current.revision++
        if (putCount === 1) {
          if (responseStatus)
            await route.fulfill(
              protocolResponse({
                status: responseStatus,
                json: { code: 'RECEIPT_UNAVAILABLE', message: '原变更回执暂时不可读' },
              })
            )
          else await route.abort('failed')
          return
        }
        await route.fulfill(
          protocolResponse({ json: current, headers: { etag: `"${current.revision}"` } })
        )
        return
      }
      if (path === '/ai/features/conversation' && route.request().method() === 'PATCH') {
        patchCount++
        expect(route.request().headers()['if-match']).toBe(`"${current.revision}"`)
        if (patchCount === 1) {
          current.maxTotalRequests = 8
          current.revision++
          await route.fulfill(
            protocolResponse({
              status: 412,
              json: { code: 'PRECONDITION_FAILED', message: '配置已更新' },
            })
          )
          return
        }
        Object.assign(current, route.request().postDataJSON())
        current.revision++
        if (patchCount === 2) {
          if (responseStatus)
            await route.fulfill(
              protocolResponse({
                status: responseStatus,
                json: { code: 'RECEIPT_UNAVAILABLE', message: '原变更回执暂时不可读' },
              })
            )
          else await route.abort('failed')
          return
        }
      }
      let body: unknown = list([])
      if (path === '/me') body = me(['ai.use', 'ai.manage'])
      if (path === '/ai/features') body = { items: state }
      if (path === '/ai/features/conversation') body = current
      if (path === '/ai/models') {
        queries.push(url.search)
        body = url.searchParams.has('cursor') ? list([model(1)]) : list([model(0)], 'next-page')
      }
      await route.fulfill(
        protocolResponse({ json: body, headers: { etag: `"${current.revision}"` } })
      )
    })
    await enter(page)
    await expect(page.locator('[data-feature-key]')).toHaveCount(5)
    const navigation = page.getByRole('navigation', { name: '选择AI功能' })
    for (const [, name] of names) {
      await expect(
        navigation.getByRole('button', { name: `编辑功能绑定：${name}`, exact: true })
      ).toBeVisible()
    }
    for (const width of [1440, 1920, 2560]) {
      await page.setViewportSize({ width, height: 1000 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true
      )
      await page.evaluate(() => window.scrollTo(0, 0))
      await page.screenshot({ path: info.outputPath(`ai-features-${width}.png`) })
    }
    await page.setViewportSize({ width: 1440, height: 1000 })
    const trigger = row(page).getByRole('button', { name: /编辑功能绑定：/ })
    await trigger.click()
    const editor = panel(page)
    await expect(editor.getByRole('heading', { name: '创作 Agent' })).toBeFocused()
    await editor.getByRole('button', { name: '读取更多模型' }).click()
    await expect(editor.getByRole('combobox')).toHaveCount(1)
    await chooseSelectOption(page, editor, '添加候选模型', '主模型 · 中文模型服务')
    await editor.getByRole('button', { name: '添加到候选末尾' }).click()
    await chooseSelectOption(page, editor, '添加候选模型', '备选模型 · 中文模型服务')
    await editor.getByRole('button', { name: '添加到候选末尾' }).click()
    await editor.getByRole('button', { name: '上移 备选模型' }).click()
    await editor.getByLabel('查询候选模型', { exact: true }).fill('中文')
    await editor.getByRole('button', { name: '查询模型', exact: true }).click()
    await expect.poll(() => queries.some((q) => q.includes('query=%E4%B8%AD%E6%96%87'))).toBe(true)
    expect(queries.some((q) => q.includes('cursor=next-page'))).toBe(true)
    await editor.getByLabel('最多尝试不同可用候选').fill('10')
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({ path: info.outputPath('ai-feature-editor-1440.png') })
    await editor.evaluate((element) => {
      element.scrollTop = 0
    })
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({ path: info.outputPath('ai-feature-editor-top-1440.png') })
    await editor.getByRole('button', { name: '保存完整绑定顺序' }).click()
    await expect(editor.getByRole('button', { name: '核对变更结果' })).toBeVisible()
    await expect(editor.getByRole('button', { name: '核对变更结果' })).toBeFocused()
    await expect(editor.getByRole('button', { name: '放弃未保存更改' })).toBeDisabled()
    await expect(page.getByLabel('管理范围')).toBeDisabled()
    await expect(
      page
        .getByRole('navigation', { name: 'AI 管理模块' })
        .getByRole('tab', { name: '模型', exact: true })
    ).toBeDisabled()
    await navigate(page, '创作工作台')
    await navigate(page, 'AI 管理')
    await expect(panel(page).getByRole('button', { name: '核对变更结果' })).toBeVisible()
    await editor.getByRole('button', { name: '核对变更结果' }).click()
    await expect(editor.getByRole('status')).toContainText('与本次请求一致')
    await expect(editor.getByRole('button', { name: '读取当前功能并保留草稿' })).toBeFocused()
    expect(putCount).toBe(1)
    expect(state[0].bindings.map((b) => b.modelId)).toEqual([ids[1], ids[0]])
    await expect(editor.getByLabel('最多尝试不同可用候选')).toHaveValue('10')
    await editor.getByRole('button', { name: '移除 主模型' }).click()
    await editor.getByRole('button', { name: '保存调用上限' }).click()
    await expect(editor.getByRole('alert')).toContainText('另一窗口')
    await editor.getByRole('button', { name: '读取当前功能并保留草稿' }).click()
    await expect(editor.getByLabel('最多尝试不同可用候选')).toHaveValue('10')
    await expect(editor.getByRole('button', { name: '移除 主模型' })).toHaveCount(0)
    await editor.getByRole('button', { name: '保存调用上限' }).click()
    await editor.getByRole('button', { name: '核对变更结果' }).click()
    await expect(editor.getByRole('status')).toContainText('与本次请求一致')
    expect(patchCount).toBe(2)
    await editor.getByRole('button', { name: '保存完整绑定顺序' }).click()
    await expect(editor.getByRole('status')).toContainText('完整绑定顺序已保存')
    await editor.getByRole('button', { name: '移除 备选模型' }).click()
    await editor.getByRole('button', { name: '保存完整绑定顺序' }).click()
    await expect(editor.getByRole('status')).toContainText('完整绑定顺序已保存')
    expect(state[0].bindings).toEqual([])
    await expect(editor.getByRole('button', { name: '关闭功能编辑' })).toHaveCount(0)
    await editor.getByRole('heading', { name: '创作 Agent', exact: true }).focus()
    await page.keyboard.press('Escape')
    await expect(trigger).toBeFocused()
  })

test('团队管理员可维护、成员只读及无权限不查功能；撤权显示原快照', async ({ page }) => {
  let actions = adminActions,
    reads = 0,
    modelReads = 0
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    const state = features().map((f) => ({ ...f, scope: 'workspace', workspaceId: team }))
    state[0].bindings = [
      {
        modelId: ids[0],
        priority: 1,
        modelName: '共享时名称',
        providerName: '共享时供应商',
        source: 'workspace',
        extraRetries: 1,
        availability: 'authorization_revoked',
      },
    ]
    if (path === '/ai/features') {
      reads++
      expect(route.request().headers()['x-workspace-id']).toBe(team)
    }
    if (path === '/ai/models') modelReads++
    await route.fulfill(
      protocolResponse({
        headers: { etag: '"1"' },
        json:
          path === '/me'
            ? { ...me([], member), platformActions: ['platform.ai.read'] }
            : path === '/workspaces'
              ? list([{ id: team, name: '功能团队', revision: 1, actions }])
              : path === `/workspaces/${team}`
                ? { id: team, name: '功能团队', revision: 1, actions }
                : path === '/ai/features'
                  ? { items: state }
                  : path === '/ai/features/conversation'
                    ? state[0]
                    : list([]),
      })
    )
  })
  await enter(page)
  await chooseSelectOption(page, page, '管理范围', '团队 · 功能团队')
  await row(page)
    .getByRole('button', { name: /编辑功能绑定：/ })
    .click()
  await expect(panel(page).getByRole('button', { name: '保存完整绑定顺序' })).toBeEnabled()
  await expect(
    panel(page).locator('.binding-draft').getByText('共享时名称', { exact: true })
  ).toBeVisible()
  await panel(page).getByRole('heading', { name: '创作 Agent', exact: true }).focus()
  await page.keyboard.press('Escape')
  actions = ['ai.use']
  const beforeModels = modelReads
  await enter(page)
  await chooseSelectOption(page, page, '管理范围', '团队 · 功能团队')
  await row(page)
    .getByRole('button', { name: /查看功能绑定：/ })
    .click()
  await expect(row(page).getByRole('button')).toHaveAccessibleName('查看功能绑定：创作 Agent')
  await expect(panel(page).getByRole('button', { name: '保存完整绑定顺序' })).toHaveCount(0)
  await expect(panel(page).getByLabel('最多尝试不同可用候选')).toBeDisabled()
  expect(modelReads).toBe(beforeModels)
  actions = []
  const before = reads
  await enter(page)
  await chooseSelectOption(page, page, '管理范围', '团队 · 功能团队')
  await expect(page.getByText('当前团队没有 AI 配置读取权限。')).toBeVisible()
  await expect(page.getByRole('button', { name: '重新核对权限', exact: true })).toBeEnabled()
  await expect(row(page)).toHaveCount(0)
  expect(reads).toBe(before)
})

test('功能工作区保持左导航和预算层级，干净配置可直接切换且草稿锁定范围', async ({ page }, info) => {
  const state = features()
  state[0].bindings = ids.map((modelId, index) => ({
    modelId,
    priority: index + 1,
    modelName: index ? '备选模型' : '主模型',
    providerName: '中文模型服务',
    extraRetries: 1,
    source: 'workspace',
    availability: 'available',
  }))
  state[0].bindings.push({
    modelId: '00000000-0000-4000-8000-000000000007',
    priority: 3,
    modelName: '不可用候选',
    providerName: '中文模型服务',
    extraRetries: 1,
    source: 'workspace',
    availability: 'provider_disabled',
  })
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    await route.fulfill(
      protocolResponse({
        headers: { etag: '"1"' },
        json:
          path === '/me'
            ? me(['ai.use', 'ai.manage'])
            : path === '/ai/features'
              ? { items: state }
              : path.startsWith('/ai/features/')
                ? state.find((item) => path.endsWith('/' + item.key))
                : list([]),
      })
    )
  })
  await enter(page)
  await expect(panel(page).getByLabel('最多尝试不同可用候选')).toHaveValue('3')
  await expect(page.getByLabel('筛选已加载功能')).toHaveCount(0)
  await expect(panel(page).locator('.feature-comparison')).toHaveCount(0)
  await expect(panel(page).getByRole('region', { name: '调用请求预算预览' })).toHaveCount(0)
  // 干净配置直接在候选行表达可用性，避免依赖已移除的重复对照提示。
  await expect(panel(page).locator('.binding-state.unavailable')).toHaveText('供应商停用')
  await expect(page.getByLabel('管理范围')).toBeEnabled()
  for (const viewport of [
    { width: 1440, height: 1000 },
    { width: 1920, height: 1000 },
    { width: 2560, height: 1000 },
    { width: 1440, height: 800 },
  ]) {
    await page.setViewportSize(viewport)
    await page.evaluate(() => window.scrollTo(0, 0))
    const nav = await page.getByRole('navigation', { name: '选择AI功能' }).boundingBox()
    const editor = await panel(page).boundingBox()
    const budget = await panel(page).locator('.feature-budget').boundingBox()
    const bindings = await panel(page).locator('.feature-bindings').boundingBox()
    expect(nav && editor && budget && bindings).toBeTruthy()
    // 编辑区放在卡片里，卡片自身的 24px 内边距让内容比左侧导航低 25px。
    expect(Math.abs(nav!.y + 25 - editor!.y)).toBeLessThanOrEqual(1)
    expect(nav!.x + nav!.width).toBeLessThan(editor!.x)
    expect(nav!.y + nav!.height).toBeLessThan(viewport.height)
    expect(bindings!.y + bindings!.height).toBeLessThanOrEqual(budget!.y)
    expect(bindings!.y).toBeLessThan(viewport.height - 180)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({
      path: info.outputPath(`feature-workspace-${viewport.width}x${viewport.height}.png`),
    })
    if (viewport.width === 1440 && viewport.height === 1000) {
      await panel(page).screenshot({ path: info.outputPath('feature-editor-content-1440.png') })
    }
    if (viewport.width === 1440) {
      const save = panel(page).getByRole('button', { name: '保存完整绑定顺序', exact: true })
      await save.scrollIntoViewIfNeeded()
      await save.focus()
      await expect(save).toBeInViewport()
      await expect(save).toBeFocused()
      await page.screenshot({
        path: info.outputPath(`feature-save-${viewport.width}x${viewport.height}.png`),
      })
    }
  }
  await row(page, '内容检查')
    .getByRole('button', { name: /编辑功能绑定：/ })
    .click()
  const outline = page.getByRole('region', { name: '内容检查', exact: true })
  const total = outline.getByLabel('逻辑调用请求总上限')
  await expect(total).toHaveValue('6')
  await total.fill('8')
  await expect(outline.locator('.feature-comparison')).toBeVisible()
  await expect(row(page).getByRole('button', { name: /编辑功能绑定：/ })).toBeDisabled()
  await expect(page.getByLabel('管理范围')).toBeDisabled()
  await outline.getByRole('button', { name: '读取当前功能并保留草稿' }).click()
  await expect(total).toHaveValue('8')
  await outline.getByRole('button', { name: '放弃未保存更改' }).click()
  // 放弃草稿只恢复当前保存的配置，编辑器留在原地并把焦点交回标题。
  await expect(page.locator('#feature-editor-title')).toBeFocused()
  await row(page, '内容检查').getByRole('button').click()
  await expect(
    page.getByRole('region', { name: '内容检查', exact: true }).getByLabel('逻辑调用请求总上限')
  ).toHaveValue('6')
  await total.fill('8')
  await total.fill('6')
  await expect(row(page).getByRole('button', { name: /编辑功能绑定：/ })).toBeEnabled()
  await expect(page.getByLabel('管理范围')).toBeEnabled()
  await row(page)
    .getByRole('button', { name: /编辑功能绑定：/ })
    .click()
  await expect(panel(page).getByLabel('逻辑调用请求总上限')).toHaveCount(0)
})
