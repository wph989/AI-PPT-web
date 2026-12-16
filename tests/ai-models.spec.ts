import { protocolResponse } from './protocol-fixture'
import { setLanguage, captureLanguageLayouts } from './language'
import { expect, test } from '@playwright/test'
import type { AiModel, AiProvider, Task, AiTest } from '@aippt/protocol/types'
import { chooseSelectOption, navigate } from './navigation'

const now = '2026-10-10T00:00:00Z'
const owner = '00000000-0000-4000-8000-000000000001'
const team = '00000000-0000-4000-8000-000000000003'
const providerId = '00000000-0000-4000-8000-000000000004'
const teamActions = [
  'workspace.read',
  'workspace.manage',
  'workspace.members.manage',
  'workspace.roles.assign',
  'ai.use',
  'ai.manage',
]
const provider = (): AiProvider => ({
  id: providerId,
  revision: 1,
  name: '中文模型服务',
  ownerId: owner,
  scope: 'personal',
  workspaceId: null,
  visibility: 'private',
  protocol: 'openai_compatible',
  baseUrl: 'https://api.example.com/v1',
  authMode: 'api_key',
  enabled: true,
  credentialState: 'configured',
  credentialRevision: 1,
  apiKeyHint: '…1234',
  apiKeyUpdatedAt: now,
  lastTest: null,
  deletedAt: null,
  createdAt: now,
  updatedAt: now,
  deletionImpact: {
    bindingCount: 0,
    indexCount: 0,
    references: [],
    referencesTruncated: false,
    evaluatedAt: now,
  },
})
function me(actions: string[], userId = owner) {
  return {
    user: { id: userId, displayName: '供应商管理用户' },
    csrfToken: 'providers-csrf',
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
const list = (items: AiProvider[]) => ({
  items: items.map((item) => ({ ...item, deletionImpact: null })),
  nextCursor: null,
  totalCount: null,
  snapshotAt: now,
})
async function enter(page: import('@playwright/test').Page) {
  await page.goto('/')
  await navigate(page, 'AI 管理')
  await expect(page.getByRole('heading', { name: '供应商', exact: true })).toBeVisible()
  await page
    .getByRole('navigation', { name: 'AI 管理模块' })
    .getByRole('tab', { name: '模型', exact: true })
    .click()
  await expect(page.getByRole('heading', { name: '模型', exact: true })).toBeVisible()
}

const modelId = '00000000-0000-4000-8000-000000000005'
const model = (): AiModel => ({
  id: modelId,
  revision: 1,
  providerId,
  providerName: '中文模型服务',
  protocol: 'openai_compatible',
  ownerId: owner,
  scope: 'personal',
  workspaceId: null,
  visibility: 'private',
  access: 'owned',
  modelKey: 'actual-model-id',
  displayName: '中文业务语言模型',
  kind: 'language',
  apiMode: 'chat_completions',
  capabilities: ['text_input', 'text_output', 'image_input', 'structured_output'],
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
  deletionImpact: provider().deletionImpact,
})
const modelList = (items: AiModel[]) => ({
  items: items.map((item) => ({ ...item, deletionImpact: null })),
  nextCursor: null,
  totalCount: null,
  snapshotAt: now,
})

test('模型筛选按种类显示，更多条件可键盘展开且切换种类不残留向量筛选', async ({ page }, info) => {
  const requests: string[] = []
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url())
    const path = url.pathname.replace('/api/v1', '')
    if (path === '/ai/models') requests.push(url.search)
    await route.fulfill(
      protocolResponse({
        json:
          path === '/me'
            ? me(['ai.use', 'ai.manage'])
            : path === '/ai/models'
              ? modelList([])
              : list([]),
      })
    )
  })
  await enter(page)
  const filters = page.getByRole('group', { name: '模型筛选', exact: true })
  await expect(filters).toBeVisible()
  const embedding = filters.getByRole('combobox', { name: 'Embedding 输入类型', exact: true })
  await expect(embedding).toHaveCount(0)
  await chooseSelectOption(page, filters, '模型种类', '向量模型')
  await expect(embedding).toBeEnabled()
  await chooseSelectOption(page, filters, 'Embedding 输入类型', '文本与图片')
  await expect.poll(() => requests.at(-1)).toContain('embeddingInputType=multimodal')
  await chooseSelectOption(page, filters, '模型种类', '语言模型')
  await expect.poll(() => requests.at(-1)).toContain('kind=language')
  expect(requests.at(-1)).not.toContain('embeddingInputType')
  await expect(embedding).toHaveCount(0)
  await chooseSelectOption(page, filters, '模型种类', '向量模型')
  await chooseSelectOption(page, filters, 'Embedding 输入类型', '文本与图片')
  await expect.poll(() => requests.at(-1)).toContain('embeddingInputType=multimodal')
  await chooseSelectOption(page, filters, '模型种类', '全部类型')
  await expect.poll(() => requests.at(-1)).not.toContain('embeddingInputType')
  expect(requests.at(-1)).not.toContain('kind=')
  await expect(embedding).toHaveCount(0)
  await filters.getByRole('button', { name: /更多筛选/ }).click()
  await chooseSelectOption(page, filters, '创建者关系', '本人创建')
  await expect.poll(() => requests.at(-1)).toContain('access=owned')
  for (const [width, height] of [
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
    [1440, 800],
  ]) {
    await page.setViewportSize({ width, height })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({
      path: info.outputPath(`model-filters-${width}x${height}.png`),
      animations: 'disabled',
    })
  }
})

test('模型编辑中浏览器后退保留抽屉和草稿，关闭后恢复页签导航', async ({ page }, info) => {
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    const bodies: Record<string, unknown> = {
      '/me': me(['deck.read', 'ai.use', 'ai.manage']),
      '/workspaces': list([]),
      '/ai/providers': list([provider()]),
      [`/ai/providers/${providerId}`]: provider(),
      '/ai/models': modelList([model()]),
      [`/ai/models/${modelId}`]: model(),
    }
    await route.fulfill(
      protocolResponse({ json: bodies[path] ?? list([]), headers: { etag: '"1"' } })
    )
  })
  await enter(page)
  await page.getByRole('button', { name: '编辑配置', exact: true }).click()
  const drawer = page.locator('.ai-model-editor')
  const name = drawer.getByLabel('展示名称', { exact: true })
  await name.fill('后退时保留的模型草稿')
  await page.goBack()
  await expect(page).toHaveURL(/#\/ai-models$/)
  await expect(drawer).toBeVisible()
  await expect(name).toHaveValue('后退时保留的模型草稿')
  await setLanguage(page, 'en-US')
  await expect(drawer.getByLabel('Display name', { exact: true })).toHaveValue(
    '后退时保留的模型草稿'
  )
  await expect(drawer.getByRole('combobox', { name: 'Model kind', exact: true })).toContainText(
    'Language model'
  )
  await captureLanguageLayouts(page, info, 'model-editor-en')
  await setLanguage(page, 'zh-CN')
  await expect(name).toHaveValue('后退时保留的模型草稿')
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    await page.screenshot({
      path: info.outputPath(`model-history-draft-${width}.png`),
      animations: 'disabled',
    })
  }
  await drawer.getByRole('button', { name: '关闭模型编辑', exact: true }).click()
  await page.goBack()
  await expect(page).toHaveURL(/#\/ai$/)
  await expect(page.getByRole('heading', { name: '供应商', exact: true })).toBeVisible()
  await page.getByRole('tab', { name: '模型', exact: true }).click()
  await expect(page.getByRole('heading', { name: '模型', exact: true })).toBeVisible()
  await page.goBack()
  await page.goForward()
  await expect(page).toHaveURL(/#\/ai-models$/)
})

for (const responseStatus of [0, 408, 429])
  test(`能力测试${responseStatus || '丢响应'}核对原键、读取专用修订、保留编辑草稿和宽屏布局`, async ({
    page,
  }, info) => {
    const taskId = '00000000-0000-4000-8000-000000000008'
    const validity: AiTest['validity'] = {
      configFingerprint: 'a'.repeat(64),
      adapterVersion: 'openai_compatible-chat_completions-test-v1',
      policyRevision: 1,
      validForSeconds: 604800,
      state: 'valid',
      validFrom: now,
      expiresAt: '2026-10-17T00:00:00Z',
      invalidatedAt: null,
      reasons: [],
    }
    const testResult: AiTest = {
      id: taskId,
      scope: 'personal',
      workspaceId: null,
      providerId,
      modelId,
      capability: 'text',
      status: 'succeeded',
      configRevision: 1,
      credentialRevision: 1,
      stale: false,
      callLogId: null,
      previewAssetId: null,
      error: null,
      createdAt: now,
      finishedAt: now,
      statusUrl: `/api/v1/tasks/${taskId}`,
      validity,
    }
    const task: Task = {
      id: taskId,
      workspaceId: null,
      deckId: null,
      ownerId: owner,
      scope: 'personal',
      capability: 'ai.model.test',
      state: 'succeeded',
      revision: 3,
      planVersion: 1,
      attemptNumber: 1,
      progress: {
        phase: 'succeeded',
        completedUnits: 1,
        totalUnits: 1,
        message: '测试已完成',
        pageProgress: null,
      },
      waitReason: null,
      checkpoint: null,
      allowedActions: [],
      resultResourceUrl: null,
      eventCursor: 'complete',
      error: null,
      createdAt: now,
      updatedAt: now,
      controlEpoch: 1,
      runtimeEpoch: 1,
      handlerVersion: 'ai-test-v1',
      inputSchemaVersion: 1,
      waitEpisode: null,
      stepsUrl: `/api/v1/tasks/${taskId}/steps`,
      result: testResult,
      controlReceipts: [],
    }
    const commands: { key: string; etag: string; body: unknown }[] = []
    await page.route('**/api/v1/**', async (route) => {
      const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
      if (path === `/ai/models/${modelId}/tests`) {
        commands.push({
          key: route.request().headers()['idempotency-key'],
          etag: route.request().headers()['if-match'],
          body: route.request().postDataJSON(),
        })
        expect(route.request().headers()['x-csrf-token']).toBe('providers-csrf')
        if (commands.length === 1) {
          if (responseStatus)
            await route.fulfill(
              protocolResponse({
                status: responseStatus,
                json: { code: 'RECEIPT_UNAVAILABLE', message: '原受理回执暂时不可读' },
              })
            )
          else await route.abort('failed')
        } else
          await route.fulfill(
            protocolResponse({
              status: 202,
              json: {
                requestId: taskId,
                resourceId: taskId,
                taskId,
                statusUrl: `/api/v1/tasks/${taskId}`,
                resourceUrl: `/api/v1/tasks/${taskId}`,
              },
            })
          )
        return
      }
      await route.fulfill(
        protocolResponse({
          json:
            path === '/me'
              ? me(['ai.use', 'ai.manage', 'ai.test'])
              : path === `/ai/models/${modelId}`
                ? model()
                : path === '/ai/models'
                  ? modelList([model()])
                  : path === `/tasks/${taskId}`
                    ? task
                    : list([]),
          headers: { etag: path === `/ai/models/${modelId}` ? '"1"' : '"99"' },
        })
      )
    })
    await enter(page)
    await page.getByRole('button', { name: '编辑配置', exact: true }).click()
    await page.getByLabel('展示名称', { exact: true }).fill('保留未保存草稿')
    await page.getByRole('button', { name: '测试已保存模型' }).click()
    await expect(page.getByRole('button', { name: '关闭模型编辑' })).toBeDisabled()
    await expect(page.getByRole('button', { name: '测试已保存模型' })).toBeDisabled()
    expect(commands).toHaveLength(1)
    await expect(page.getByRole('button', { name: '核对测试受理结果' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('status')).toContainText('测试通过')
    expect(commands).toHaveLength(2)
    expect(commands[1]).toEqual(commands[0])
    expect(commands[0].etag).toBe('"1"')
    expect(commands[0].body).toEqual({ capability: 'text' })
    await expect(page.getByLabel('展示名称', { exact: true })).toHaveValue('保留未保存草稿')
    await expect(page.getByRole('button', { name: '关闭模型编辑' })).toBeEnabled()
    for (const width of [1440, 1920, 2560]) {
      await page.setViewportSize({ width, height: 1000 })
      await page.getByRole('region', { name: '连接与能力测试' }).scrollIntoViewIfNeeded()
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true
      )
      await page.screenshot({ path: info.outputPath(`formal-ai-tests-${width}.png`) })
    }
  })

test('无ai.test权限不发起收费测试', async ({ page }) => {
  let writes = 0
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    if (route.request().method() === 'POST') writes++
    await route.fulfill(
      protocolResponse({
        json:
          path === '/me'
            ? me(['ai.use'])
            : path === `/ai/models/${modelId}`
              ? model()
              : path === '/ai/models'
                ? modelList([model()])
                : list([]),
        headers: { etag: '"1"' },
      })
    )
  })
  await enter(page)
  const testAction = page.getByRole('button', { name: '测试', exact: true })
  await expect(testAction).toBeDisabled()
  await expect(testAction).toHaveAttribute('title', '需要模型测试权限')
  const deleteAction = page.getByRole('button', { name: '删除', exact: true })
  await expect(deleteAction).toBeDisabled()
  await expect(deleteAction).toHaveAttribute('title', '需要模型管理权限才能删除')
  await page.getByRole('button', { name: '查看配置', exact: true }).click()
  await expect(page.getByText('当前没有模型测试权限。')).toBeVisible()
  await expect(page.getByRole('button', { name: '测试已保存模型' })).toHaveCount(0)
  expect(writes).toBe(0)
})

test('模型首次读取失败后重试初始化字段，后续读取保留草稿', async ({ page }) => {
  const resource = { ...model(), timeoutSeconds: 120, maxTokens: 2048 }
  let reads = 0
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    if (path === `/ai/models/${modelId}` && ++reads === 1) {
      await route.fulfill(
        protocolResponse({ status: 503, json: { code: 'TEMPORARY', message: '首次读取失败' } })
      )
      return
    }
    await route.fulfill(
      protocolResponse({
        json:
          path === '/me'
            ? me(['ai.use', 'ai.manage'])
            : path === `/ai/models/${modelId}`
              ? resource
              : path === '/ai/models'
                ? modelList([resource])
                : list([]),
        headers: { etag: '"1"' },
      })
    )
  })
  await enter(page)
  await page.getByRole('button', { name: '编辑配置', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('首次读取失败')
  await page.getByRole('button', { name: '读取当前模型并保留草稿' }).click()
  await expect(page.getByLabel('展示名称', { exact: true })).toHaveValue(resource.displayName)
  await expect(page.getByLabel('模型标识', { exact: true })).toHaveValue(resource.modelKey)
  await expect(page.getByLabel('单次超时（秒）')).toHaveValue('120')
  await page.getByLabel('展示名称', { exact: true }).fill('保留我的草稿')
  await page.getByRole('button', { name: '读取当前模型并保留草稿' }).click()
  await expect(page.getByLabel('展示名称', { exact: true })).toHaveValue('保留我的草稿')
})

for (const responseStatus of [0, 408, 429])
  test(`模型创建${responseStatus || '丢响应'}保持原键和正文，供应商分页，焦点及桌面宽屏布局`, async ({
    page,
  }, info) => {
    let resource: AiModel | null = null
    const commands: { key: string; body: unknown }[] = []
    await page.route('**/api/v1/**', async (route) => {
      const url = new URL(route.request().url()),
        path = url.pathname.replace('/api/v1', '')
      if (path === '/ai/models' && route.request().method() === 'POST') {
        commands.push({
          key: route.request().headers()['idempotency-key'],
          body: route.request().postDataJSON(),
        })
        expect(route.request().headers()['x-csrf-token']).toBe('providers-csrf')
        resource = { ...model(), ...route.request().postDataJSON() }
        if (commands.length === 1) {
          if (responseStatus)
            await route.fulfill(
              protocolResponse({
                status: responseStatus,
                json: { code: 'RECEIPT_UNAVAILABLE', message: '原创建回执暂时不可读' },
              })
            )
          else await route.abort('failed')
        } else if (commands.length === 2)
          await route.fulfill(
            protocolResponse({
              status: 403,
              json: { code: 'PERMISSION_DENIED', message: '当前授权已撤销' },
            })
          )
        else
          await route.fulfill(
            protocolResponse({ status: 201, json: resource, headers: { etag: '"1"' } })
          )
        return
      }
      if (path === '/ai/providers') {
        const result = list(
          url.searchParams.get('cursor')
            ? [{ ...provider(), id: '00000000-0000-4000-8000-000000000006', name: '第二页供应商' }]
            : [provider()]
        )
        await route.fulfill(
          protocolResponse({
            json: {
              ...result,
              nextCursor: url.searchParams.has('cursor') ? null : 'fixture-next-cursor',
            },
          })
        )
        return
      }
      await route.fulfill(
        protocolResponse({
          json:
            path === '/me'
              ? me(['ai.use', 'ai.manage'])
              : path === `/ai/models/${modelId}`
                ? resource
                : path === '/ai/models'
                  ? modelList(resource ? [resource] : [])
                  : list([]),
          headers: { etag: '"1"' },
        })
      )
    })
    await enter(page)
    await page.getByRole('button', { name: '＋ 新增模型' }).click()
    await expect(page.getByRole('heading', { name: '新增模型', exact: true })).toBeFocused()
    const kindSelect = page.locator('.ai-model-editor').getByLabel('模型种类', { exact: true })
    await kindSelect.focus()
    await kindSelect.press('ArrowDown')
    await expect(page.getByRole('option', { name: '生图模型' })).toHaveCount(0)
    await page.keyboard.press('Escape')
    const modeSelect = page.locator('.ai-model-editor').getByLabel('API 模式', { exact: true })
    await modeSelect.focus()
    await modeSelect.press('ArrowDown')
    await expect(page.getByRole('option', { name: 'image_generation' })).toHaveCount(0)
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: '读取更多供应商' }).click()
    const providerSelect = page.getByRole('combobox', { name: '供应商', exact: true })
    await providerSelect.focus()
    await providerSelect.press('ArrowDown')
    await expect(page.getByRole('option', { name: /第二页供应商/ })).toHaveCount(1)
    await page.getByRole('option', { name: '中文模型服务 · openai_compatible' }).click()
    await page.getByLabel('模型标识', { exact: true }).fill('actual-model-id')
    await page.getByLabel('展示名称', { exact: true }).fill('中文业务语言模型')
    await page.getByRole('button', { name: '创建模型', exact: true }).click()
    await expect(page.getByRole('button', { name: '关闭模型编辑' })).toBeDisabled()
    await expect(page.getByLabel('管理范围')).toBeDisabled()
    const editor = page.getByRole('dialog', { name: '新增模型', exact: true })
    await expect(editor).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(editor).toBeVisible()
    // 模态窗口隔离背景导航；未知结果只能在原窗口用原请求身份核对。
    await expect(editor).toHaveAttribute('aria-modal', 'true')
    await page.getByRole('button', { name: '核对创建结果' }).click()
    await expect(page.getByRole('alert')).toContainText('原创建结果仍未知')
    await page.getByRole('button', { name: '核对创建结果' }).click()
    await expect(page.getByRole('button', { name: '关闭模型编辑' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: '＋ 新增模型' })).toBeFocused()
    expect(commands).toHaveLength(3)
    expect(commands[0]).toEqual(commands[1])
    expect(commands[0]).toEqual(commands[2])
    await expect(page.getByText('中文业务语言模型', { exact: true })).toBeVisible()
    for (const width of [1440, 1920, 2560]) {
      await page.setViewportSize({ width, height: 1000 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true
      )
      await page.screenshot({ path: info.outputPath(`models-${width}.png`), fullPage: true })
    }
    await page.setViewportSize({ width: 1440, height: 1000 })
    await page.getByRole('button', { name: '编辑配置', exact: true }).click()
    await expect(page.getByLabel('模型标识', { exact: true })).toBeDisabled()
    for (const width of [1440, 1920, 2560]) {
      await page.setViewportSize({ width, height: 1000 })
      // 抽屉带滑入动画，等贴住右侧后再核对。
      await expect
        .poll(async () => {
          const box = await page.getByRole('dialog').boundingBox()
          return box ? Math.abs(box.x + box.width - width) : Number.POSITIVE_INFINITY
        })
        .toBeLessThanOrEqual(2)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true
      )
      await page.screenshot({ path: info.outputPath(`model-editor-${width}.png`), fullPage: true })
    }
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: '编辑配置', exact: true })).toBeFocused()
    expect(await page.pageErrors()).toEqual([])
  })

test('模型未知修改先读取核对，CAS保留草稿，引用拒绝删除及删除未知核对', async ({ page }) => {
  let resource = model(),
    patches = 0,
    deletes = 0
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    if (path === `/ai/models/${modelId}` && route.request().method() === 'PATCH') {
      patches++
      if (patches === 1) {
        resource = { ...resource, ...route.request().postDataJSON(), revision: 2 }
        await route.abort('failed')
      } else if (patches === 2) {
        resource = { ...resource, displayName: '另一个窗口的名称', revision: 3 }
        await route.fulfill(
          protocolResponse({
            status: 412,
            json: { code: 'PRECONDITION_FAILED', message: '配置已更新' },
          })
        )
      } else {
        expect(route.request().headers()['if-match']).toBe('"3"')
        resource = { ...resource, ...route.request().postDataJSON(), revision: 4 }
        await route.fulfill(protocolResponse({ json: resource, headers: { etag: '"4"' } }))
      }
      return
    }
    if (route.request().method() === 'DELETE') {
      deletes++
      if (deletes === 1)
        await route.fulfill(
          protocolResponse({
            status: 409,
            json: { code: 'AI_RESOURCE_REFERENCED', message: '仍有其他范围的引用' },
          })
        )
      else {
        resource = { ...resource, deletedAt: now, availability: 'deleted', revision: 5 }
        await route.abort('failed')
      }
      return
    }
    await route.fulfill(
      protocolResponse({
        json:
          path === '/me'
            ? me(['ai.use', 'ai.manage'])
            : path === `/ai/models/${modelId}`
              ? resource
              : path === '/ai/providers'
                ? list([provider()])
                : path === '/ai/models'
                  ? modelList(resource.deletedAt ? [] : [resource])
                  : list([]),
        headers: { etag: `"${resource.revision}"` },
      })
    )
  })
  await enter(page)
  await page.getByRole('button', { name: '编辑配置', exact: true }).click()
  await page.getByLabel('展示名称', { exact: true }).fill('我的修改')
  await page.getByRole('button', { name: '保存模型', exact: true }).click()
  await expect(page.getByRole('button', { name: '保存模型', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: '核对变更结果' }).click()
  await expect(page.getByLabel('展示名称', { exact: true })).toHaveValue('我的修改')
  await page.getByRole('button', { name: '保存模型', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('配置已被修改')
  await page.getByRole('button', { name: '读取当前模型并保留草稿' }).click()
  await expect(page.getByLabel('展示名称', { exact: true })).toHaveValue('我的修改')
  await page.getByRole('button', { name: '保存模型', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('模型已保存')
  // 删除入口在行操作里；编辑抽屉开着时删除按钮不可用，先关闭。
  await page.getByRole('button', { name: '关闭模型编辑' }).click()
  await page.getByRole('button', { name: '删除', exact: true }).click()
  await page.getByRole('button', { name: '确认删除模型', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('仍有其他范围的引用')
  await page.getByRole('button', { name: '确认删除模型', exact: true }).click()
  await page.getByRole('button', { name: '核对变更结果' }).click()
  await expect(page.getByRole('status').filter({ hasText: '模型已删除' })).toBeVisible()
  await expect(page.getByRole('button', { name: '确认删除模型', exact: true })).toHaveCount(0)
  expect(deletes).toBe(2)
})

test('共享模型管理员可编辑，普通成员只读，无权限不发起资源查询', async ({ page }) => {
  let actions = [...teamActions],
    reads = 0
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    const shared = {
      ...model(),
      scope: 'workspace',
      workspaceId: team,
      visibility: 'workspace',
      access: 'shared',
    }
    if (path === '/ai/models') reads++
    await route.fulfill(
      protocolResponse({
        json:
          path === '/me'
            ? {
                ...me(actions, '00000000-0000-4000-8000-000000000002'),
                platformActions: ['platform.ai.read'],
              }
            : path === '/workspaces'
              ? {
                  ...list([]),
                  items: [{ id: team, name: '共享团队', revision: 1, actions }],
                }
              : path === `/workspaces/${team}`
                ? {
                    id: team,
                    name: '共享团队',
                    revision: 1,
                    actions,
                  }
                : path === `/ai/models/${modelId}`
                  ? shared
                  : path === '/ai/models'
                    ? modelList([shared as AiModel])
                    : list([]),
        headers: { etag: '"1"' },
      })
    )
  })
  await enter(page)
  await chooseSelectOption(page, page, '管理范围', '团队 · 共享团队')
  await page.getByRole('button', { name: '编辑配置', exact: true }).click()
  await expect(page.getByRole('button', { name: '保存模型', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: '关闭模型编辑' }).click()
  actions = ['ai.use']
  await page.reload()
  await navigate(page, 'AI 管理')
  await page
    .getByRole('navigation', { name: 'AI 管理模块' })
    .getByRole('tab', { name: '模型', exact: true })
    .click()
  await chooseSelectOption(page, page, '管理范围', '团队 · 共享团队')
  await page.getByRole('button', { name: '查看配置', exact: true }).click()
  await expect(page.getByLabel('展示名称', { exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: '保存模型', exact: true })).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: '＋ 新增模型', exact: true, includeHidden: true })
  ).toHaveAttribute('title', '需要模型管理权限才能新增模型')
  actions = []
  const before = reads
  await page.reload()
  await navigate(page, 'AI 管理')
  await page
    .getByRole('navigation', { name: 'AI 管理模块' })
    .getByRole('tab', { name: '模型', exact: true })
    .click()
  await expect(page.getByText('当前范围没有读取模型的权限。')).toBeVisible()
  expect(reads).toBe(before)
})
test('模型超长展示名、标识和能力标签在桌面宽度内不溢出', async ({ page }, info) => {
  const resource: AiModel = {
    ...model(),
    displayName: '跨区域长上下文多模态业务模型'.repeat(6),
    providerName: '跨区域多模态模型服务'.repeat(8),
    modelKey: `enterprise/${'model-routing-segment-'.repeat(8)}v1`,
    capabilities: [
      'text_input',
      'image_input',
      'text_output',
      'image_output',
      'structured_output',
      'tool_calling',
      'streaming',
      'embedding',
      'rerank',
    ],
    availability: 'credential_unreadable',
  }
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    await route.fulfill(
      protocolResponse({
        headers: { etag: '"1"' },
        json:
          path === '/me'
            ? me(['ai.use', 'ai.manage'])
            : path === `/ai/models/${modelId}`
              ? resource
              : path === '/ai/models'
                ? modelList([resource])
                : list([]),
      })
    )
  })
  await enter(page)
  await expect(page.getByText(resource.displayName, { exact: true })).toBeVisible()
  const panel = page.locator('.ai-table-panel')
  const displayName = page.locator('.design-table strong').first()
  const modelKey = page.locator('.model-key')
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await panel.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    expect(await displayName.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
    expect(await modelKey.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
    const contained = await panel.evaluate((node) => {
      const bounds = node.getBoundingClientRect()
      return [...node.querySelectorAll('td, .provider-row-actions button')].every((child) => {
        const rect = child.getBoundingClientRect()
        return rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1
      })
    })
    expect(contained).toBe(true)
    await page.screenshot({ path: info.outputPath(`models-long-${width}.png`), fullPage: true })
  }
})
