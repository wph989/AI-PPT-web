import { protocolResponse } from './protocol-fixture'
import { expect, test, type Page } from '@playwright/test'
import type { AiImportInput, AiModel, AiProvider } from '@aippt/protocol/types'
import { chooseSelectOption, navigate } from './navigation'
const now = '2026-10-10T00:00:00Z',
  owner = '00000000-0000-4000-8000-000000000001',
  providerId = '00000000-0000-4000-8000-000000000004'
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
  apiKeyHint: null,
  apiKeyUpdatedAt: null,
  lastTest: null,
  deletedAt: null,
  createdAt: now,
  updatedAt: now,
  deletionImpact: null,
})
const me = (actions: string[]) => ({
  user: { id: owner, displayName: '目录管理员' },
  csrfToken: 'catalog-csrf',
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
const list = (items: unknown[], nextCursor: string | null = null) => ({
  items,
  nextCursor,
  totalCount: null,
  snapshotAt: now,
})
const model = (body: AiImportInput['models'][number]): AiModel => ({
  id: '00000000-0000-4000-8000-000000000005',
  revision: 1,
  providerId,
  providerName: '中文模型服务',
  protocol: 'openai_compatible',
  ownerId: owner,
  scope: 'personal',
  workspaceId: null,
  visibility: 'private',
  access: 'owned',
  ...body,
  kind: body.kind,
  apiMode: body.apiMode,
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
  enabled: false,
  availability: 'disabled',
  supportedParameters: ['temperature', 'maxTokens', 'topP'],
  lastTest: null,
  createdAt: now,
  updatedAt: now,
  deletedAt: null,
  deletionImpact: null,
})
async function enter(page: Page, cacheModels = false) {
  await page.goto('/')
  await navigate(page, 'AI 管理')
  if (cacheModels) {
    const nav = page.getByRole('navigation', { name: 'AI 管理模块' })
    await nav.getByRole('tab', { name: '模型', exact: true }).click()
    await expect(page.getByText('当前范围暂无模型，请先配置供应商，再登记模型。')).toBeVisible()
    await nav.getByRole('tab', { name: '供应商', exact: true }).click()
  }
  await page.getByRole('button', { name: '拉取模型', exact: true }).click()
  await expect(page.getByRole('heading', { name: '中文模型服务', exact: true })).toBeVisible()
}
async function configure(page: Page, key: string) {
  const draft = page
    .locator('.catalog-config')
    .filter({ has: page.getByText(key, { exact: true }) })
  await chooseSelectOption(page, draft, '模型种类', '语言模型')
  await chooseSelectOption(page, draft, 'API 模式', 'chat_completions')
  await draft.getByRole('checkbox', { name: '文本输入', exact: true }).check()
  await draft.getByRole('checkbox', { name: '文本输出', exact: true }).check()
  return draft
}

for (const responseStatus of [0, 408, 429])
  test(`目录分页与显式配置，默认停用导入${responseStatus || '丢响应'}原键核对，保持草稿与焦点`, async ({
    page,
  }, info) => {
    let writes = 0,
      firstBody: unknown,
      firstKey = '',
      reads = 0,
      modelReads = 0
    let imported: AiModel[] = []
    await page.route('**/api/v1/**', async (route) => {
      const req = route.request(),
        url = new URL(req.url()),
        path = url.pathname.replace('/api/v1', '')
      if (path.endsWith('/imports')) {
        writes++
        expect(req.headers()['if-match']).toBe('"1"')
        expect(req.headers()['x-csrf-token']).toBe('catalog-csrf')
        const body = req.postDataJSON() as AiImportInput
        if (writes === 1) {
          firstBody = body
          firstKey = req.headers()['idempotency-key']
          if (responseStatus)
            await route.fulfill(
              protocolResponse({
                status: responseStatus,
                json: { code: 'RECEIPT_UNAVAILABLE', message: '原导入回执暂时不可读' },
              })
            )
          else await route.abort('failed')
          return
        }
        expect(body).toEqual(firstBody)
        expect(req.headers()['idempotency-key']).toBe(firstKey)
        imported = body.models.map((draft, index) => ({
          ...model(draft),
          id: `00000000-0000-4000-8000-${String(index + 5).padStart(12, '0')}`,
        }))
        await route.fulfill(protocolResponse({ json: { created: imported, skippedModelKeys: [] } }))
        return
      }
      let body: unknown = list([])
      if (path === '/me') body = me(['ai.use', 'ai.manage'])
      if (path === '/ai/providers') body = list([provider()])
      if (path === `/ai/providers/${providerId}`) body = provider()
      if (path === '/ai/models') {
        modelReads++
        body = list(imported)
      }
      if (path.endsWith('/remote-models')) {
        reads++
        body = list(
          url.searchParams.has('cursor')
            ? [{ modelKey: '__proto__', displayName: '第二页候选', suggestedKind: null }]
            : [{ modelKey: 'actual-model-id', displayName: '中文远端模型', suggestedKind: null }],
          'next-page'
        )
        if (reads === 2) (body as { nextCursor: string | null }).nextCursor = null
      }
      await route.fulfill(protocolResponse({ json: body, headers: { etag: '"1"' } }))
    })
    await enter(page, true)
    expect(modelReads).toBe(1)
    const editor = page.getByRole('dialog', { name: '中文模型服务' })
    await expect.poll(() => reads).toBe(1)
    await editor.getByRole('button', { name: '拉取更多' }).click()
    await editor.getByRole('checkbox', { name: '中文远端模型 actual-model-id' }).check()
    await editor.getByRole('checkbox', { name: '第二页候选 __proto__' }).check()
    const choice = editor.locator('.catalog-candidates .catalog-choice').first()
    const checkboxBox = (await choice.getByRole('checkbox').boundingBox())!
    const nameBox = (await choice.locator('.choice-title').boundingBox())!
    expect(checkboxBox.x + checkboxBox.width).toBeLessThanOrEqual(nameBox.x)
    expect(Math.abs(checkboxBox.y - nameBox.y)).toBeLessThan(8)
    const first = await configure(page, 'actual-model-id')
    const firstKind = first.getByLabel('模型种类', { exact: true })
    await firstKind.focus()
    await firstKind.press('ArrowDown')
    await expect(page.getByRole('option', { name: '生图模型' })).toHaveCount(0)
    await page.keyboard.press('Escape')
    await configure(page, '__proto__')
    await editor.getByRole('checkbox', { name: '已核对所选模型的种类、API 模式和允许能力' }).check()
    for (const width of [1440, 1920, 2560]) {
      await page.setViewportSize({ width, height: 1000 })
      await first.getByLabel('API 模式').focus()
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true
      )
      await page.screenshot({ path: info.outputPath(`ai-catalog-${width}.png`), fullPage: true })
    }
    await page.setViewportSize({ width: 1440, height: 1000 })
    await editor.getByRole('button', { name: '重新拉取' }).focus()
    await page.screenshot({
      path: info.outputPath('ai-catalog-directory-1440.png'),
      fullPage: true,
    })
    await editor.getByRole('button', { name: '导入所选模型（默认停用）' }).click()
    await expect(editor.getByRole('button', { name: '核对原导入结果' })).toBeVisible()
    await expect(editor.getByRole('button', { name: '关闭供应商编辑' })).toBeDisabled()
    await expect(editor.getByRole('button', { name: '保存供应商', exact: true })).toHaveCount(0)
    await expect(page.getByLabel('管理范围')).toBeDisabled()
    await page.keyboard.press('Escape')
    await expect(editor).toBeVisible()
    await editor.getByRole('button', { name: '核对原导入结果' }).click()
    await expect(editor.getByRole('status')).toContainText('新建 2 个停用模型')
    expect(writes).toBe(2)
    expect(reads).toBe(2)
    await editor.getByRole('button', { name: '关闭供应商编辑' }).focus()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: '拉取模型', exact: true })).toBeFocused()
    // 验证真实跨模块导入路径，返回缓存的模型页后无需用户再手动刷新。
    await page
      .getByRole('navigation', { name: 'AI 管理模块' })
      .getByRole('tab', { name: '模型', exact: true })
      .click()
    await expect(page.getByText('中文远端模型', { exact: true })).toBeVisible()
    await expect(page.getByText('第二页候选', { exact: true })).toBeVisible()
    expect(modelReads).toBe(2)
  })

test('目录异常、导入冲突保留确认草稿及只读禁止导入', async ({ page }) => {
  let actions = ['ai.use', 'ai.manage'],
    revision = 1,
    writes = 0,
    reads = 0
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname.replace('/api/v1', '')
    if (path.endsWith('/remote-models')) {
      reads++
      if (reads === 1) {
        await route.fulfill(
          protocolResponse({
            status: 502,
            json: { code: 'AI_CATALOG_FAILED', message: '目录暂不可用' },
          })
        )
        return
      }
      await route.fulfill(
        protocolResponse({
          json: list([{ modelKey: 'a', displayName: null, suggestedKind: null }]),
        })
      )
      return
    }
    if (path.endsWith('/imports')) {
      writes++
      revision = 2
      await route.fulfill(
        protocolResponse({
          status: 412,
          json: { code: 'PRECONDITION_FAILED', message: '配置变化' },
        })
      )
      return
    }
    await route.fulfill(
      protocolResponse({
        json:
          path === '/me'
            ? me(actions)
            : path === '/ai/providers'
              ? list([{ ...provider(), revision }])
              : path === `/ai/providers/${providerId}`
                ? { ...provider(), revision }
                : list([]),
        headers: { etag: `"${revision}"` },
      })
    )
  })
  await enter(page)
  const editor = page.getByRole('dialog', { name: '中文模型服务' })
  await expect(editor.getByRole('alert')).toContainText('目录暂不可用')
  await editor.getByRole('button', { name: '拉取模型' }).click()
  await editor.locator('.catalog-choice').filter({ hasText: 'a' }).getByRole('checkbox').check()
  const draft = await configure(page, 'a')
  await draft.getByLabel('展示名称').fill('确认后的名称')
  await editor.getByRole('checkbox', { name: '已核对所选模型的种类、API 模式和允许能力' }).check()
  await editor.getByRole('button', { name: '导入所选模型（默认停用）' }).click()
  await editor.getByRole('button', { name: '读取供应商并保留勾选' }).click()
  await expect(draft.getByLabel('展示名称')).toHaveValue('确认后的名称')
  await expect(editor.getByRole('button', { name: '导入所选模型（默认停用）' })).toBeDisabled()
  expect(writes).toBe(1)
  actions = ['ai.use']
  await enter(page)
  await expect(editor.locator('.catalog-choice').getByRole('checkbox')).toBeDisabled()
  await expect(editor.getByRole('button', { name: '导入所选模型（默认停用）' })).toHaveCount(0)
})
