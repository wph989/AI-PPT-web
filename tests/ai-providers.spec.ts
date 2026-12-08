import { protocolResponse } from './protocol-fixture'
import { expect, test, type Page } from '@playwright/test'
import type { AiProvider } from '@aippt/protocol/types'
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
async function enter(page: Page) {
  await page.goto('/')
  await navigate(page, 'AI 管理')
  await expect(page.getByRole('heading', { name: '供应商', exact: true })).toBeVisible()
}

test('缓存返回团队AI管理核对权限，撤权只读且失败重试保留编辑草稿', async ({ page }, info) => {
  let currentActions = [...teamActions]
  let teamReads = 0
  let failed = false
  const resource = {
    ...provider(),
    scope: 'workspace' as const,
    visibility: 'workspace' as const,
    workspaceId: team,
    ownerId: '00000000-0000-4000-8000-000000000002',
  }
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    const workspace = { id: team, name: '设计团队', revision: 1, actions: currentActions }
    if (path === `/workspaces/${team}`) {
      teamReads++
      if (failed)
        return route.fulfill(
          protocolResponse({
            status: 503,
            json: { code: 'UNAVAILABLE', message: '团队权限暂不可读，请重试。' },
          })
        )
    }
    await route.fulfill(
      protocolResponse({
        json:
          path === '/me'
            ? me(['ai.use'])
            : path === '/workspaces'
              ? { ...list([]), items: [workspace] }
              : path === `/workspaces/${team}`
                ? workspace
                : path === `/ai/providers/${providerId}`
                  ? resource
                  : path.startsWith('/ai/providers')
                    ? list([resource])
                    : list([]),
      })
    )
  })
  await enter(page)
  await chooseSelectOption(page, page, '管理范围', '团队 · 设计团队')
  await expect(page.getByRole('button', { name: '编辑配置', exact: true })).toBeVisible()
  const initialReads = teamReads
  await navigate(page, '创作工作台')
  currentActions = ['workspace.read', 'ai.use']
  await navigate(page, 'AI 管理')
  await expect(page.getByRole('button', { name: '查看配置', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '编辑配置', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '＋ 新增供应商', exact: true })).toBeDisabled()
  expect(teamReads).toBeGreaterThan(initialReads)
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`ai-readonly-${width}.png`), fullPage: true })
  }
  await chooseSelectOption(page, page, '管理范围', '个人空间')
  currentActions = [...teamActions]
  await chooseSelectOption(page, page, '管理范围', '团队 · 设计团队')
  await page.getByRole('button', { name: '＋ 新增供应商', exact: true }).click()
  await page.getByLabel('供应商名称', { exact: true }).fill('保留我的供应商草稿')
  await page.goBack()
  failed = true
  await navigate(page, 'AI 管理')
  const retry = page.getByRole('button', { name: '重新核对权限', exact: true })
  await expect(retry).toBeVisible()
  await expect(page.locator('.ai-resource-workspace')).toBeHidden()
  await expect(page.locator('.ai-resource-workspace')).toHaveAttribute('inert', '')
  await expect(page.getByLabel('供应商名称', { exact: true })).toBeHidden()
  failed = false
  await retry.focus()
  await retry.press('Enter')
  await expect(page.getByLabel('供应商名称', { exact: true })).toHaveValue('保留我的供应商草稿')
  await expect(page.getByLabel('供应商名称', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '关闭供应商编辑', exact: true }).click()
})

test('供应商首次读取失败后重试初始化字段，后续读取保留草稿', async ({ page }) => {
  const resource = provider()
  let reads = 0
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    if (path === `/ai/providers/${providerId}` && ++reads === 1) {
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
            : path === `/ai/providers/${providerId}`
              ? resource
              : path === '/ai/providers'
                ? list([resource])
                : list([]),
        headers: { etag: '"1"' },
      })
    )
  })
  await enter(page)
  await page.getByRole('button', { name: '编辑配置', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('首次读取失败')
  await page.getByRole('button', { name: '读取当前供应商并保留草稿' }).click()
  await expect(page.getByLabel('供应商名称', { exact: true })).toHaveValue(resource.name)
  await expect(page.getByLabel('API 根地址', { exact: true })).toHaveValue(resource.baseUrl)
  await expect(page.getByLabel('替换 API 密钥（留空保留）')).toHaveValue('')
  await page.getByLabel('供应商名称', { exact: true }).fill('保留我的草稿')
  await page.getByRole('button', { name: '读取当前供应商并保留草稿' }).click()
  await expect(page.getByLabel('供应商名称', { exact: true })).toHaveValue('保留我的草稿')
})

for (const responseStatus of [0, 408, 429])
  test(`供应商创建${responseStatus || '丢响应'}复用原键和正文，按现有P35布局恢复焦点及宽屏截图`, async ({
    page,
  }, info) => {
    let resource: AiProvider | null = null
    const creates: { key: string; body: unknown }[] = []
    await page.route('**/api/v1/**', async (route) => {
      const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
      if (path === '/ai/providers' && route.request().method() === 'POST') {
        creates.push({
          key: route.request().headers()['idempotency-key'],
          body: route.request().postDataJSON(),
        })
        expect(route.request().headers()['x-csrf-token']).toBe('providers-csrf')
        resource = { ...provider(), name: route.request().postDataJSON().name }
        if (creates.length === 1) {
          if (responseStatus)
            await route.fulfill(
              protocolResponse({
                status: responseStatus,
                json: { code: 'RECEIPT_UNAVAILABLE', message: '原创建回执暂时不可读' },
              })
            )
          else await route.abort('failed')
        } else if (creates.length === 2)
          await route.fulfill(
            protocolResponse({
              status: 403,
              json: { code: 'PERMISSION_DENIED', message: '当前权限已撤销' },
            })
          )
        else
          await route.fulfill(
            protocolResponse({ status: 201, json: resource, headers: { etag: '"1"' } })
          )
        return
      }
      const json =
        path === '/me'
          ? me(['ai.use', 'ai.manage'])
          : path === `/ai/providers/${providerId}`
            ? resource
            : path === '/workspaces'
              ? list([])
              : list(resource ? [resource] : [])
      await route.fulfill(protocolResponse({ json, headers: { etag: '"1"' } }))
    })
    await enter(page)
    await page.getByRole('button', { name: '＋ 新增供应商' }).click()
    const dialog = page.getByRole('dialog', { name: '新增供应商', exact: true })
    await expect(dialog).toBeVisible()
    // 焦点循环和居中位置必须在真实浏览器验证，避免仅换外观却仍可操作遮罩后的页面。
    await expect(dialog.getByRole('heading')).toBeFocused()
    await dialog.getByRole('button', { name: '创建供应商', exact: true }).focus()
    // Chrome先经过浏览器自身的焦点位置，再回到模态框，不能误判为页面背景获得焦点。
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    expect(await dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true)
    for (const width of [1440, 1920, 2560]) {
      await page.setViewportSize({ width, height: 1000 })
      await expect
        .poll(async () => {
          const box = (await dialog.boundingBox())!
          return Math.abs(box.x + box.width - width)
        })
        .toBeLessThanOrEqual(1)
      const box = (await dialog.boundingBox())!
      expect(box.y).toBe(0)
      await page.screenshot({
        path: info.outputPath(`provider-create-${width}.png`),
        fullPage: true,
      })
    }
    await page.setViewportSize({ width: 1440, height: 1000 })
    await page.getByLabel('供应商名称', { exact: true }).fill('真实配置测试')
    await page.getByLabel('API 根地址', { exact: true }).fill('https://api.example.com/v1')
    await page.getByLabel('API 密钥（可稍后配置）', { exact: true }).fill('private-test-key-1234')
    await page.getByRole('button', { name: '创建供应商', exact: true }).click()
    await expect(page.getByRole('button', { name: '关闭供应商编辑' })).toBeDisabled()
    await expect(page.getByLabel('管理范围')).toBeDisabled()
    await expect(
      page.locator('nav[aria-label="AI 管理模块"] [role="tab"]', { hasText: '模型' })
    ).toBeDisabled()
    // 原型中的模态框必须阻止背景导航；未知写入仍在原弹窗按原键核对。
    await expect(page.locator('.ai-provider-editor')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('.ai-provider-editor')).toBeVisible()
    await page.getByRole('button', { name: '核对创建结果' }).click()
    await expect(page.getByRole('alert')).toContainText('原创建结果仍未知')
    await expect(page.getByRole('button', { name: '关闭供应商编辑' })).toBeDisabled()
    await page.getByRole('button', { name: '核对创建结果' }).click()
    await expect(page.getByRole('button', { name: '关闭供应商编辑' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: '＋ 新增供应商' })).toBeFocused()
    expect(creates).toHaveLength(3)
    expect(creates[0]).toEqual(creates[1])
    expect(creates[0]).toEqual(creates[2])
    await expect(page.getByText('真实配置测试', { exact: true })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath('providers-1440.png'), fullPage: true })
    await page.getByRole('button', { name: '编辑配置', exact: true }).click()
    await expect(page.getByRole('heading', { name: '真实配置测试', exact: true })).toBeFocused()
    await expect(page.getByLabel('替换 API 密钥（留空保留）')).toHaveValue('')
    await page.screenshot({ path: info.outputPath('provider-editor-1440.png'), fullPage: true })
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: '编辑配置', exact: true })).toBeFocused()
    for (const width of [1920, 2560]) {
      await page.setViewportSize({ width, height: 1000 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true
      )
      await page.screenshot({ path: info.outputPath(`providers-${width}.png`), fullPage: true })
    }
  })

test('供应商修改先核对未知结果，CAS冲突保留草稿，显式清除凭证和删除', async ({ page }) => {
  let resource = provider(),
    patches = 0,
    deletes = 0
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    if (path === `/ai/providers/${providerId}` && route.request().method() === 'PATCH') {
      patches++
      const body = route.request().postDataJSON()
      if (patches === 1) {
        resource = { ...resource, ...body, revision: 2 }
        await route.abort('failed')
      } else if (patches === 2) {
        resource = { ...resource, name: '另一窗口的修改', revision: 3 }
        await route.fulfill(
          protocolResponse({
            status: 412,
            json: { code: 'PRECONDITION_FAILED', message: '配置已更新' },
          })
        )
      } else {
        expect(route.request().headers()['if-match']).toBe('"3"')
        expect(body.clearApiKey).toBe(true)
        expect(body.apiKey).toBeUndefined()
        resource = {
          ...resource,
          name: body.name,
          revision: 4,
          credentialRevision: 2,
          credentialState: 'not_configured',
          apiKeyHint: null,
          apiKeyUpdatedAt: now,
        }
        await route.fulfill(protocolResponse({ json: resource, headers: { etag: '"4"' } }))
      }
      return
    }
    if (route.request().method() === 'DELETE') {
      deletes++
      expect(route.request().headers()['if-match']).toBe('"4"')
      resource = { ...resource, deletedAt: now }
      await route.fulfill(protocolResponse({ json: { id: providerId, deletedAt: now } }))
      return
    }
    await route.fulfill(
      protocolResponse({
        json:
          path === '/me'
            ? me(['ai.use', 'ai.manage'])
            : path === `/ai/providers/${providerId}`
              ? resource
              : path === '/workspaces'
                ? list([])
                : list(resource.deletedAt ? [] : [resource]),
        headers: { etag: `"${resource.revision}"` },
      })
    )
  })
  await enter(page)
  await page.getByRole('button', { name: '编辑配置', exact: true }).click()
  await page.getByLabel('供应商名称', { exact: true }).fill('第一个修改')
  await page.getByRole('button', { name: '保存供应商', exact: true }).click()
  await expect(page.getByRole('button', { name: '保存供应商', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: '核对变更结果' }).click()
  await expect(page.getByLabel('供应商名称', { exact: true })).toHaveValue('第一个修改')
  await page.getByLabel('供应商名称', { exact: true }).fill('保留我的草稿')
  await page.getByRole('button', { name: '保存供应商', exact: true }).click()
  await page.getByRole('button', { name: '读取当前供应商并保留草稿' }).click()
  await expect(page.getByLabel('供应商名称', { exact: true })).toHaveValue('保留我的草稿')
  await page.getByText('比较当前保存配置', { exact: true }).click()
  await expect(page.getByText('名称：另一窗口的修改', { exact: false })).toBeVisible()
  await page.getByLabel('清除当前密钥', { exact: true }).check()
  await page.getByRole('button', { name: '保存供应商', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('供应商已保存')
  await page.getByRole('button', { name: '关闭供应商编辑' }).click()
  await page.getByRole('button', { name: '删除', exact: true }).click()
  await page.getByRole('button', { name: '确认删除供应商', exact: true }).click()
  await expect(page.getByRole('button', { name: '关闭供应商编辑' })).toHaveCount(0)
  expect(patches).toBe(3)
  expect(deletes).toBe(1)
})

test('列表测试入口打开独立弹窗，明确确认前不提交测试请求', async ({ page }) => {
  let writes = 0
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    if (route.request().method() !== 'GET') writes++
    await route.fulfill(
      protocolResponse({
        headers: { etag: '"1"' },
        json:
          path === '/me'
            ? me(['ai.use', 'ai.test', 'ai.manage'])
            : path === `/ai/providers/${providerId}`
              ? provider()
              : list(path === '/ai/providers' ? [provider()] : []),
      })
    )
  })
  await enter(page)
  const trigger = page.getByRole('button', { name: '测试', exact: true })
  await trigger.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: '连接测试' })).toBeVisible()
  await expect(dialog.getByRole('button', { name: '开始测试' })).toBeVisible()
  await expect(dialog.getByLabel('供应商名称', { exact: true })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(trigger).toBeFocused()
  expect(writes).toBe(0)
})

test('团队范围重新读权限，普通成员能使用但不能管理其他创建者的供应商', async ({ page }) => {
  const resource = {
    ...provider(),
    scope: 'workspace' as const,
    visibility: 'workspace' as const,
    workspaceId: team,
    apiKeyHint: null,
    apiKeyUpdatedAt: null,
    deletionImpact: null,
  }
  const actions = ['workspace.read', 'ai.use', 'ai.manage']
  let teamReads = 0
  let finishList!: () => void
  const listGate = new Promise<void>((resolve) => {
    finishList = resolve
  })
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    if (path === `/workspaces/${team}`) {
      teamReads++
      expect(route.request().headers()['x-workspace-id']).toBe(team)
    }
    if (path.startsWith('/ai/providers'))
      expect(route.request().headers()['x-workspace-id']).toBe(team)
    if (path === '/ai/providers') await listGate
    await route.fulfill(
      protocolResponse({
        headers: { etag: '"1"' },
        json:
          path === '/me'
            ? me([], '00000000-0000-4000-8000-000000000002')
            : path === '/workspaces'
              ? { ...list([]), items: [{ id: team, name: '设计团队', revision: 1, actions }] }
              : path === `/workspaces/${team}`
                ? { id: team, name: '设计团队', revision: 1, actions }
                : path === `/ai/providers/${providerId}`
                  ? resource
                  : list([resource]),
      })
    )
  })
  await enter(page)
  await chooseSelectOption(page, page, '管理范围', '团队 · 设计团队')
  await expect(page.getByLabel('管理范围')).toBeDisabled()
  finishList()
  await expect(page.getByRole('button', { name: '查看配置', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '查看配置', exact: true }).click()
  await expect(page.getByLabel('供应商名称', { exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: '保存供应商', exact: true })).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: '＋ 新增供应商', exact: true, includeHidden: true })
  ).toHaveAttribute('title', '请先关闭当前供应商编辑器')
  // 模态编辑期间所有行操作都被锁定，悬停说明必须给出同一业务原因。
  for (const name of ['查看配置', '测试', '拉取模型', '删除']) {
    const action = page.getByRole('button', { name, exact: true, includeHidden: true })
    await expect(action).toBeDisabled()
    await expect(action).toHaveAttribute('title', '请先关闭当前供应商编辑器')
  }
  await expect(page.getByText('当前密钥：', { exact: false })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '删除供应商', exact: true })).toHaveCount(0)
  expect(teamReads).toBe(1)
  // 不能编辑他人的共享配置，不代表不能在当前团队创建自己的配置。
  await page.getByRole('button', { name: '关闭供应商编辑' }).click()
  await expect(page.getByRole('button', { name: '＋ 新增供应商', exact: true })).toBeEnabled()
  const testAction = page.getByRole('button', { name: '测试', exact: true })
  await expect(testAction).toBeDisabled()
  await expect(testAction).toHaveAttribute('title', '需要测试权限')
  const deleteAction = page.getByRole('button', { name: '删除', exact: true })
  await expect(deleteAction).toBeDisabled()
  await expect(deleteAction).toHaveAttribute(
    'title',
    '只能管理本人创建的供应商，团队共享供应商需团队管理员操作'
  )
})

test('共享变更丢响应按目标范围核对，不把原范围404当作失败', async ({ page }) => {
  let resource = provider(),
    reads = 0
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    if (path === `/ai/providers/${providerId}` && route.request().method() === 'PATCH') {
      const body = route.request().postDataJSON()
      expect(body.workspaceId).toBe(team)
      resource = {
        ...resource,
        workspaceId: team,
        visibility: 'workspace',
        scope: 'workspace',
        revision: 2,
      }
      await route.abort('failed')
      return
    }
    if (path === `/ai/providers/${providerId}`) {
      reads++
      if (resource.workspaceId && !route.request().headers()['x-workspace-id']) {
        await route.fulfill(
          protocolResponse({
            status: 404,
            json: { code: 'RESOURCE_NOT_FOUND', message: '不可访问' },
          })
        )
        return
      }
    }
    await route.fulfill(
      protocolResponse({
        headers: { etag: `"${resource.revision}"` },
        json:
          path === '/me'
            ? me(['ai.use', 'ai.manage'])
            : path === '/workspaces'
              ? {
                  ...list([]),
                  items: [{ id: team, name: '设计团队', revision: 1, actions: teamActions }],
                }
              : path === `/ai/providers/${providerId}`
                ? resource
                : list(resource.workspaceId ? [] : [resource]),
      })
    )
  })
  await enter(page)
  await page.getByRole('button', { name: '编辑配置', exact: true }).click()
  await chooseSelectOption(page, page, '共享范围', '团队 · 设计团队')
  await page.getByRole('button', { name: '保存供应商', exact: true }).click()
  await page.getByRole('button', { name: '核对变更结果' }).click()
  await expect(page.getByRole('button', { name: '关闭供应商编辑' })).toHaveCount(0)
  expect(reads).toBe(3)
})
test('供应商超长名称、地址和行操作在桌面宽度内不溢出', async ({ page }, info) => {
  const resource = {
    ...provider(),
    name: '跨区域多模态模型服务'.repeat(9),
    baseUrl: `https://gateway.example.com/${'enterprise-model-routing/'.repeat(7)}v1`,
    apiKeyHint: `…${'8'.repeat(31)}`,
  }
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    await route.fulfill(
      protocolResponse({
        headers: { etag: '"1"' },
        json:
          path === '/me'
            ? me(['ai.use', 'ai.manage'])
            : path === `/ai/providers/${providerId}`
              ? resource
              : path === '/ai/providers'
                ? list([resource])
                : list([]),
      })
    )
  })
  await enter(page)
  await expect(page.getByText(resource.name, { exact: true })).toBeVisible()
  const panel = page.locator('.ai-table-panel')
  const name = page.locator('.design-table strong').first()
  const endpoint = page.locator('.provider-endpoint')
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await panel.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    expect(await name.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
    expect(await endpoint.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
    const contained = await panel.evaluate((node) => {
      const bounds = node.getBoundingClientRect()
      return [...node.querySelectorAll('td, .provider-row-actions button')].every((child) => {
        const rect = child.getBoundingClientRect()
        return rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1
      })
    })
    expect(contained).toBe(true)
    await page.screenshot({ path: info.outputPath(`providers-long-${width}.png`), fullPage: true })
  }
})
