import { navigate } from './navigation'
import { expect, test, type Page, type Route } from '@playwright/test'
import { checkDesktopDialog } from './desktop-dialog'

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const now = '2026-10-08T00:00:00Z'
const team = {
  id: id(2),
  name: '产品团队',
  revision: 1,
  actions: ['workspace.read', 'workspace.members.manage', 'workspace.roles.assign'],
}
const role = {
  id: id(3),
  code: 'reader',
  name: '阅读者',
  scope: 'business',
  system: false,
  revision: 1,
  permissionIds: [id(4)],
}
const platformRole = {
  ...role,
  id: id(5),
  code: 'manager',
  name: '平台管理员',
  scope: 'platform',
  system: true,
  permissionIds: [],
}
const member = {
  userId: id(1),
  workspaceId: team.id,
  status: 'active',
  revision: 1,
  roleIds: [role.id],
}
const list = (items: unknown[], nextCursor: string | null = null) => ({
  items,
  nextCursor,
  totalCount: null,
  snapshotAt: now,
})
const platformActions = [
  'platform.identity.read',
  'platform.identity.manage',
  'platform.users.manage',
  'platform.roles.manage',
]

async function reply(route: Route, data: unknown, status = 200, revision = 1) {
  await route.fulfill({
    status,
    contentType: 'application/json',
    headers: { etag: `"${revision}"` },
    body: JSON.stringify(data),
  })
}
async function fixture(page: Page, handle: (route: Route, path: string) => Promise<boolean>) {
  // 仅核验客户端状态机；最后管理员保护与实时授权另由真实数据库/HTTP测试验证。
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    if (await handle(route, path)) return
    const bodies: Record<string, unknown> = {
      '/me': {
        user: { id: id(1), displayName: '测试管理员' },
        csrfToken: 'csrf',
        platformActions,
        personalActions: ['workspace.create'],
        session: {
          createdAt: now,
          idleExpiresAt: now,
          absoluteExpiresAt: now,
          authorizationRevision: 1,
          identityCheckedAt: now,
        },
      },
      '/workspaces': list([team]),
      '/platform/users': list([
        {
          id: id(1),
          displayName: '测试管理员',
          status: 'active',
          revision: 1,
          authorizationRevision: 1,
          roleIds: [],
          platformActions,
        },
      ]),
      '/roles': { items: [role, platformRole], nextCursor: null },
      '/permissions': {
        items: [
          {
            id: id(4),
            code: 'workspace.read',
            name: '读取团队',
            scope: 'business',
            description: '读取授权团队',
          },
        ],
        nextCursor: null,
      },
      [`/workspaces/${team.id}`]: team,
      [`/workspaces/${team.id}/members`]: list([member]),
      [`/workspaces/${team.id}/assignable-roles`]: { items: [role], nextCursor: null },
    }
    await reply(
      route,
      bodies[path] ?? { code: 'NOT_FOUND', message: '未登记夹具' },
      bodies[path] ? 200 : 404
    )
  })
  await page.goto('/')
  await navigate(page, '管理设置')
  await expect(page.getByRole('heading', { name: '管理设置' })).toBeVisible()
}

test('创建响应丢失后使用原内容和幂等键，禁止另建或切换团队', async ({ page }) => {
  const requests: { key: string | undefined; body: unknown }[] = []
  await fixture(page, async (route, path) => {
    if (path !== '/workspaces' || route.request().method() !== 'POST') return false
    requests.push({
      key: route.request().headers()['idempotency-key'],
      body: route.request().postDataJSON(),
    })
    if (requests.length === 1) await route.abort('failed')
    else await reply(route, { ...team, name: '新团队' }, 201)
    return true
  })
  await page.getByText('新建团队', { exact: true }).click()
  await page.getByRole('textbox', { name: '团队名称' }).fill('新团队')
  await page.getByRole('button', { name: '创建团队', exact: true }).click()
  await expect(page.getByRole('button', { name: '重试原创建请求' })).toBeVisible()
  await expect(page.getByRole('button', { name: '创建团队', exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: '产品团队 查看成员 →' })).toBeDisabled()
  await page.getByRole('textbox', { name: '团队名称' }).fill('不能改变原命令')
  await page.getByRole('button', { name: '重试原创建请求' }).click()
  await expect(page.getByText('团队已创建', { exact: true })).toBeVisible()
  expect(requests).toHaveLength(2)
  expect(requests[0].key).toBeTruthy()
  expect(requests[1]).toEqual(requests[0])
})

test('角色冲突保留草稿，读取新ETag后保存；已绑定角色禁止删除', async ({ page }, testInfo) => {
  let current = { ...role },
    attempts = 0
  await fixture(page, async (route, path) => {
    if (path !== `/roles/${role.id}`) return false
    if (route.request().method() === 'PATCH') {
      attempts += 1
      if (attempts === 1) {
        current = { ...current, name: '另一窗口的名称', revision: 2 }
        await reply(route, { code: 'REVISION_CONFLICT', message: '角色已更新' }, 412)
      } else {
        expect(route.request().headers()['if-match']).toBe('"2"')
        current = { ...current, ...route.request().postDataJSON(), revision: 3 }
        await reply(route, current, 200, 3)
      }
    } else if (route.request().method() === 'DELETE')
      await reply(route, { code: 'ROLE_IN_USE', message: '角色仍有绑定，不能删除' }, 409)
    else await reply(route, current, 200, current.revision)
    return true
  })
  await page
    .getByRole('navigation', { name: '身份管理分区' })
    .getByRole('button', { name: '角色与权限', exact: true })
    .click()
  await page
    .getByRole('row')
    .filter({ hasText: 'reader' })
    .getByRole('button', { name: '编辑角色' })
    .click()
  const editor = page.getByRole('dialog', { name: /编辑角色/ })
  await checkDesktopDialog(page, editor, testInfo, 'role-editor')
  await editor.getByLabel('筛选角色权限').fill('不存在的权限')
  await expect(editor.getByRole('checkbox')).toHaveCount(0)
  await editor.getByLabel('筛选角色权限').fill('workspace.read')
  await expect(editor.getByRole('checkbox')).toBeChecked()
  await editor.getByRole('textbox', { name: '角色名称' }).fill('我的名称')
  await editor.getByRole('button', { name: '保存名称' }).click()
  await expect(editor.getByRole('alert')).toContainText('草稿已保留')
  await expect(editor.getByRole('textbox', { name: '角色名称' })).toHaveValue('我的名称')
  await editor.getByRole('button', { name: '读取当前角色并保留草稿' }).click()
  await expect(editor.getByRole('status')).toContainText('另一窗口的名称')
  await editor.getByRole('button', { name: '保存名称' }).click()
  await expect(editor.getByRole('status')).toContainText('已保存')
  await editor.getByRole('button', { name: '删除角色', exact: true }).click()
  await editor.getByRole('button', { name: '确认删除', exact: true }).click()
  await expect(editor.getByRole('alert')).toContainText('不能删除')
  // 到达表单底部后，标题和关闭入口仍须完整位于可视弹窗内。
  await editor.evaluate((node) => {
    node.scrollTop = node.scrollHeight
  })
  const dialogBox = (await editor.boundingBox())!
  const headingBox = (await editor.getByRole('heading', { name: /编辑角色/ }).boundingBox())!
  const closeBox = (await editor.getByRole('button', { name: '关闭角色编辑' }).boundingBox())!
  expect(headingBox.y).toBeGreaterThanOrEqual(dialogBox.y)
  expect(closeBox.y).toBeGreaterThanOrEqual(dialogBox.y)
  expect(headingBox.x + headingBox.width).toBeLessThanOrEqual(closeBox.x)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true
  )
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: testInfo.outputPath('identity-role-editor.png'), fullPage: true })
  await editor.getByRole('button', { name: '返回', exact: true }).click()
  await editor.getByRole('button', { name: '关闭角色编辑', exact: true }).click()
  await expect(editor).toHaveCount(0)
  await expect(
    page
      .getByRole('row')
      .filter({ hasText: 'reader' })
      .getByRole('button', { name: '编辑角色', exact: true })
  ).toBeFocused()
})

test('个人和平台绑定分别保存，响应未知时禁止关闭并先核对', async ({ page }, testInfo) => {
  const assignments: Record<string, string[]> = { personal: [], platform: [] }
  let revision = 1,
    lost = false
  await fixture(page, async (route, path) => {
    if (path !== `/users/${id(1)}/roles`) return false
    let scope = new URL(route.request().url()).searchParams.get('scope') ?? 'personal'
    if (route.request().method() === 'PUT') {
      const body = route.request().postDataJSON()
      scope = body.scope
      assignments[scope] = body.roleIds
      revision += 1
      if (!lost) {
        lost = true
        await route.abort('failed')
        return true
      }
    }
    await reply(
      route,
      {
        userId: id(1),
        revision,
        bindings: assignments[scope].map((roleId) => ({ roleId, scope, workspaceId: null })),
      },
      200,
      revision
    )
    return true
  })
  await page
    .getByRole('navigation', { name: '身份管理分区' })
    .getByRole('button', { name: '系统账号', exact: true })
    .click()
  await page.getByRole('button', { name: '分配角色', exact: true }).click()
  const editor = page.getByRole('dialog', { name: /分配角色/ })
  await checkDesktopDialog(page, editor, testInfo, 'role-bindings')
  await editor.getByRole('checkbox', { name: /阅读者/ }).check()
  await editor.getByRole('button', { name: '保存角色绑定' }).click()
  await expect(editor.getByRole('button', { name: '关闭角色分配' })).toBeDisabled()
  await expect(editor.getByRole('combobox', { name: '绑定范围' })).toBeDisabled()
  await editor.getByRole('heading').focus()
  await page.keyboard.press('Escape')
  await expect(editor).toBeVisible()
  await editor.getByRole('button', { name: '核对绑定结果' }).click()
  await expect(editor.getByRole('status')).toContainText('当前绑定与发送内容一致')
  await editor.getByRole('combobox', { name: '绑定范围' }).selectOption('platform')
  await editor.getByRole('checkbox', { name: /平台管理员/ }).check()
  await editor.getByRole('button', { name: '保存角色绑定' }).click()
  await expect(editor.getByRole('status')).toContainText('角色绑定已保存')
  expect(assignments).toEqual({ personal: [role.id], platform: [platformRole.id] })
  await page.screenshot({
    path: testInfo.outputPath('identity-binding-editor.png'),
    fullPage: true,
  })
  await editor.getByRole('heading').focus()
  await page.keyboard.press('Escape')
  await expect(editor).toHaveCount(0)
  await expect(page.getByRole('button', { name: '分配角色', exact: true })).toBeFocused()
})

test('停用成员只提交状态并清空角色，最后管理员拒绝时保留草稿', async ({ page }, testInfo) => {
  let current = { ...member },
    reject = false
  await fixture(page, async (route, path) => {
    if (path !== `/workspaces/${team.id}/members/${member.userId}`) return false
    if (route.request().method() === 'PATCH') {
      if (reject) {
        await reply(route, { code: 'LAST_ADMINISTRATOR', message: '不能停用最后一名管理员' }, 409)
        return true
      }
      expect(route.request().postDataJSON()).toEqual({ status: 'disabled' })
      current = { ...current, status: 'disabled', roleIds: [], revision: 2 }
      reject = true
    }
    await reply(route, current, 200, current.revision)
    return true
  })
  await page.getByRole('button', { name: '产品团队 查看成员 →' }).click()
  await page.getByRole('button', { name: '编辑成员', exact: true }).click()
  const editor = page.getByRole('region', { name: /编辑成员/ })
  await editor.getByRole('combobox', { name: '成员状态' }).selectOption('disabled')
  await editor.getByRole('button', { name: '保存成员', exact: true }).click()
  await expect(editor.getByRole('status')).toContainText('成员已保存')
  await expect(editor.getByRole('checkbox')).not.toBeChecked()
  await editor.getByRole('combobox', { name: '成员状态' }).selectOption('active')
  await editor.getByRole('checkbox').check()
  await editor.getByRole('button', { name: '保存成员', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('最后一名管理员')
  await expect(editor.getByRole('combobox')).toHaveValue('active')
  await expect(editor.getByRole('checkbox')).toBeChecked()
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: testInfo.outputPath('identity-member-editor.png'), fullPage: true })
})
