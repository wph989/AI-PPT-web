import { fixtureRecoveryKey, protocolResponse } from './protocol-fixture'
import { expect, test, type Page } from '@playwright/test'
import { chooseSelectOption, navigate } from './navigation'

const id = (n: number) => `40000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const now = '2026-11-07T00:00:00Z'
const reader = ['workspace.read', 'knowledge.read', 'source.read', 'asset.read']
const manager = [
  ...reader,
  'workspace.manage',
  'workspace.members.manage',
  'workspace.roles.assign',
  'knowledge.create',
  'knowledge.manage',
  'source.manage',
]
async function fixture(page: Page, owned = false) {
  let actions = manager,
    status = 200,
    teamReads = 0,
    writes = 0
  let releaseTeam = () => {},
    releaseSource = () => {}
  let teamGate = Promise.resolve(),
    sourceGate = Promise.resolve()
  const knowledge = {
    id: id(2),
    name: '角色边界资料库',
    description: '团队共享原件',
    ownerId: owned ? id(1) : id(9),
    workspaceId: id(3),
    visibility: 'workspace',
    revision: 1,
    documentCount: 1,
    enabledDocumentCount: 1,
  }
  const source = {
    id: id(4),
    knowledgeBaseId: id(2),
    title: '角色边界原件',
    revision: 1,
    status: 'available',
    currentVersionId: null,
    indexGeneration: 0,
    activeTaskId: null,
    enabled: true,
    assetName: '原件.txt',
    updatedAt: now,
    pendingVersionId: null,
    failedStage: null,
    failureCode: null,
    permissionVersion: 1,
    deletionRevision: 0,
    excerptPolicy: null,
    cleanupTaskId: null,
  }
  const list = (items: unknown[]) => ({
    items,
    totalCount: items.length,
    nextCursor: null,
    snapshotAt: now,
  })
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname.replace('/api/v1', '')
    if (request.method() !== 'GET') writes++
    if (path === `/knowledge-bases/${id(2)}/document-actions`) {
      if (writes === 1)
        return route.fulfill(
          protocolResponse({ status: 503, json: { message: '原批量结果待核对' } })
        )
      source.enabled = false
      return route.fulfill(
        protocolResponse({
          json: {
            requestId: id(7),
            items: [{ sourceId: id(4), status: 'updated', code: null, taskId: null }],
          },
        })
      )
    }
    if (path === `/workspaces/${id(3)}`) {
      teamReads++
      const reply = { id: id(3), name: '角色边界团队', revision: teamReads, actions: [...actions] }
      const replyStatus = status
      await teamGate
      return route.fulfill(
        protocolResponse({
          status: replyStatus,
          json:
            replyStatus === 200 ? reply : { code: 'AUTH_UNAVAILABLE', message: '团队授权暂不可读' },
        })
      )
    }
    if (path === `/source-documents/${id(4)}`) await sourceGate
    return route.fulfill(
      protocolResponse({
        headers: { etag: '"1"' },
        json:
          path === '/me'
            ? {
                user: { id: id(1), displayName: '角色边界用户' },
                csrfToken: 'csrf',
                personalActions: [],
                platformActions: [],
                session: {
                  createdAt: now,
                  idleExpiresAt: now,
                  absoluteExpiresAt: now,
                  authorizationRevision: 1,
                  identityCheckedAt: now,
                },
              }
            : path === '/workspaces'
              ? list([{ id: id(3), name: '角色边界团队', revision: 1, actions }])
              : path === '/knowledge-bases'
                ? list([knowledge])
                : path === `/knowledge-bases/${id(2)}`
                  ? knowledge
                  : path === `/knowledge-bases/${id(2)}/documents`
                    ? list([source])
                    : path === `/source-documents/${id(4)}`
                      ? source
                      : list([]),
      })
    )
  })
  await page.goto('/')
  await navigate(page, '我的知识库')
  await chooseSelectOption(page, page, '知识库范围', '角色边界团队')
  await expect(page.locator('#sources-title')).toHaveText('角色边界资料库')
  await expect(page.getByRole('button', { name: '重命名', exact: true })).toBeEnabled()
  return {
    setRole: (value: string[], responseStatus = 200) => {
      actions = value
      status = responseStatus
    },
    holdTeam: () => {
      teamGate = new Promise<void>((resolve) => {
        releaseTeam = resolve
      })
    },
    holdSource: () => {
      sourceGate = new Promise<void>((resolve) => {
        releaseSource = resolve
      })
    },
    releaseTeam: () => releaseTeam(),
    releaseSource: () => releaseSource(),
    reads: () => teamReads,
    writes: () => writes,
  }
}

test('搜索结果在重命名期间返回，解锁后清除不在结果中的资料操作', async ({ page }) => {
  const f = await fixture(page)
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const path = '**/api/v1/knowledge-bases?**'
  await page.route(path, async (route) => {
    await gate
    await route.fulfill(
      protocolResponse({
        json: { items: [], totalCount: 0, nextCursor: null, snapshotAt: now },
      })
    )
  })
  const search = page.getByLabel('搜索知识库', { exact: true })
  await search.fill('不存在')
  const requested = page.waitForRequest(path)
  await search.press('Enter')
  const name = page.getByLabel('新的资料名称')
  try {
    await requested
    await page.getByRole('button', { name: '重命名', exact: true }).click()
    await name.fill('保留草稿')
    await expect(search).toBeDisabled()
  } finally {
    release()
  }
  await expect(page.locator('[data-knowledge-id]')).toHaveCount(0)
  await expect(name).toHaveValue('保留草稿')
  await page.getByRole('button', { name: '取消重命名' }).click()
  await expect(search).toBeEditable()
  await expect(page.locator('#sources-title')).toHaveCount(0)
  await expect(page.locator('.catalog-empty')).toBeVisible()
  expect(f.writes()).toBe(0)
})

test('缓存期间切换到个人空间，取消资料重命名后退出原团队', async ({ page }) => {
  const f = await fixture(page)
  await page.getByRole('button', { name: '重命名', exact: true }).click()
  const name = page.getByLabel('新的资料名称')
  await name.fill('尚未保存')
  await navigate(page, '创作工作台')
  await page.getByRole('button', { name: '切换工作空间范围' }).click()
  await page.getByRole('menuitem', { name: /个人工作空间/ }).click()
  await navigate(page, '我的知识库')
  await expect(name).toHaveValue('尚未保存')
  await page.getByRole('button', { name: '取消重命名' }).click()
  await expect(page.getByRole('combobox', { name: '知识库范围' })).toHaveText('我的知识库')
  await expect(page.locator('#sources-title')).toHaveCount(0)
  expect(f.writes()).toBe(0)
})

test('缓存返回重新核对团队权限，普通成员只读并保留资料工作区', async ({ page }) => {
  const f = await fixture(page)
  await navigate(page, '创作工作台')
  // 保留manage动作但移除团队管理员资格，验证创建者规则与动作授权须同时满足。
  f.setRole([...reader, 'knowledge.manage', 'source.manage'])
  await navigate(page, '我的知识库')
  await expect(page.getByRole('button', { name: '重命名', exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: '＋ 添加文档', exact: true })).toBeDisabled()
  await expect(page.getByRole('region', { name: '批量资料操作' })).toHaveCount(0)
  await expect(page.getByRole('cell', { name: /角色边界原件/ })).toBeVisible()
  expect(f.reads()).toBe(2)
  expect(f.writes()).toBe(0)
})

for (const [name, actions] of [
  ['资料读取', ['workspace.read', 'knowledge.read']],
  ['知识库读取', ['workspace.read']],
] as const)
  test(`缓存返回失去${name}时清除旧工作区`, async ({ page }) => {
    const f = await fixture(page)
    await navigate(page, '创作工作台')
    f.setRole([...actions])
    await navigate(page, '我的知识库')
    await expect(page.locator('#sources-title')).toHaveCount(0)
    await expect(page.getByText('角色边界原件', { exact: true })).toHaveCount(0)
    expect(f.reads()).toBe(2)
    expect(f.writes()).toBe(0)
  })

for (const status of [403, 503])
  test(`缓存返回授权${status}清除旧权限，显式重试恢复`, async ({ page }) => {
    const f = await fixture(page)
    await navigate(page, '创作工作台')
    f.setRole(reader, status)
    await navigate(page, '我的知识库')
    await expect(page.getByRole('alert')).toContainText('团队授权暂不可读')
    await expect(page.locator('#sources-title')).toHaveCount(0)
    f.setRole(reader)
    await page.getByRole('button', { name: '重新核对团队权限', exact: true }).click()
    await expect(page.locator('#sources-title')).toHaveText('角色边界资料库')
    await expect(page.getByRole('button', { name: '重命名', exact: true })).toBeDisabled()
    expect(f.writes()).toBe(0)
  })

test('降权关闭缓存中的重命名草稿，旧读取返回不能重新打开或写入', async ({ page }) => {
  const f = await fixture(page)
  f.holdSource()
  await page.getByRole('button', { name: '重命名', exact: true }).click()
  await expect(page.getByLabel('新的资料名称')).toBeVisible()
  await navigate(page, '创作工作台')
  f.setRole(reader)
  await navigate(page, '我的知识库')
  try {
    await expect(page.getByLabel('新的资料名称')).toHaveCount(0)
    f.releaseSource()
    await expect(page.getByRole('button', { name: '重命名', exact: true })).toBeDisabled()
    await expect(page.locator('[data-knowledge-id]')).toBeEnabled()
    expect(f.writes()).toBe(0)
  } finally {
    f.releaseSource()
  }
})

test('离开页面后旧授权迟到不覆盖新一轮权限，核对期间禁止操作缓存工作区', async ({ page }) => {
  const f = await fixture(page)
  await navigate(page, '创作工作台')
  f.holdTeam()
  await navigate(page, '我的知识库')
  try {
    // 重新核对团队权限时，目录和资料详情必须一起禁止操作。
    await expect(page.locator('.knowledge-studio')).toHaveAttribute('inert', '')
    await page
      .getByRole('navigation', { name: '主工作区' })
      .getByRole('button', { name: '工作台', exact: true })
      .click()
    f.setRole(reader)
    await navigate(page, '我的知识库')
    await expect.poll(f.reads).toBe(3)
    f.releaseTeam()
    await expect(page.getByRole('button', { name: '重命名', exact: true })).toBeDisabled()
    expect(f.writes()).toBe(0)
  } finally {
    f.releaseTeam()
  }
})

test('创建者保留管理动作时无需团队管理员资格即可维护自己的资料', async ({ page }) => {
  const f = await fixture(page, true)
  await navigate(page, '创作工作台')
  f.setRole([...reader, 'knowledge.manage', 'source.manage'])
  await navigate(page, '我的知识库')
  await expect(page.getByRole('button', { name: '重命名', exact: true })).toBeEnabled()
  await expect(page.getByRole('region', { name: '批量资料操作' })).toBeVisible()
  expect(f.reads()).toBe(2)
  expect(f.writes()).toBe(0)
})

test('缓存返回权限保持时继续核对原批量请求，不自动重发或丢失身份', async ({ page }) => {
  const f = await fixture(page)
  await page.getByRole('checkbox', { name: '选择资料：角色边界原件', exact: true }).check()
  await page.getByRole('button', { name: '执行批量操作', exact: true }).click()
  await expect(page.getByRole('button', { name: '核对批量原请求' })).toBeVisible()
  const original = await page.evaluate(
    (storageKey) => Object.entries(sessionStorage).find(([key]) => key.startsWith(storageKey)),
    fixtureRecoveryKey('aippt:knowledge-command:')
  )
  await navigate(page, '创作工作台')
  await navigate(page, '我的知识库')
  await expect.poll(f.reads).toBe(2)
  await expect(page.getByRole('button', { name: '核对批量原请求' })).toBeEnabled()
  expect(
    await page.evaluate(
      (storageKey) => Object.entries(sessionStorage).find(([key]) => key.startsWith(storageKey)),
      fixtureRecoveryKey('aippt:knowledge-command:')
    )
  ).toEqual(original)
  expect(f.writes()).toBe(1)
  await page.getByRole('button', { name: '核对批量原请求' }).click()
  await expect(page.getByLabel('批量逐项结果')).toContainText('已更新')
  expect(f.writes()).toBe(2)
})
