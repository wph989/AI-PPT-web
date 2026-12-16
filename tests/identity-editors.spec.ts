import { protocolResponse, unloadFixturePage } from './protocol-fixture'
import { chooseSelectOption, navigate } from './navigation'
import { expect, test, type Page, type Route } from '@playwright/test'
import { checkDesktopDialog } from './desktop-dialog'
import { publicValidator } from '@aippt/protocol/validate'

test.afterEach(unloadFixturePage)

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
  displayName: '团队成员甲',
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

test('本地账号创建响应丢失时保留同键请求，关闭和Escape不丢失核对内容', async ({ page }) => {
  const requests: { key: string | undefined; body: unknown }[] = []
  await fixture(page, async (route, path) => {
    if (path !== '/platform/users' || route.request().method() !== 'POST') return false
    requests.push({
      key: route.request().headers()['idempotency-key'],
      body: route.request().postDataJSON(),
    })
    expect(publicValidator.check('LocalAccountInput', requests.at(-1)!.body)).toEqual([])
    if (requests.length === 1) await route.abort('failed')
    else
      await reply(
        route,
        {
          id: id(8),
          displayName: '本地成员',
          status: 'active',
          revision: 1,
          authorizationRevision: 1,
          roleIds: [],
          platformActions: [],
        },
        201
      )
    return true
  })
  await navigate(page, '系统账号')
  await page.getByRole('button', { name: '创建本地账号', exact: true }).click()
  const drawer = page.getByRole('dialog')
  await drawer.getByLabel('姓名', { exact: true }).fill('本地成员')
  await drawer.getByLabel('登录账号', { exact: true }).fill('local-member')
  await drawer.getByLabel('密码', { exact: true }).fill('Local-password-2026')
  await drawer.getByRole('button', { name: '创建账号', exact: true }).click()
  await expect(drawer.getByRole('button', { name: '重试原创建请求', exact: true })).toBeEnabled()
  await expect(drawer.getByRole('button', { name: '关闭', exact: true })).toBeDisabled()
  await expect(drawer.getByLabel('登录账号', { exact: true })).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(drawer).toBeVisible()
  await drawer.getByRole('button', { name: '重试原创建请求', exact: true }).click()
  await expect(drawer).not.toBeVisible()
  expect(requests).toHaveLength(2)
  expect(requests[0].key).toBeTruthy()
  expect(requests[1]).toEqual(requests[0])
})

test('本地凭据读取失败可重读，写入修订冲突后核对并清空密码再继续', async ({ page }, info) => {
  let reads = 0
  const writes: { etag: string | undefined; body: Record<string, unknown> }[] = []
  await fixture(page, async (route, path) => {
    if (path !== `/platform/users/${id(1)}/local-login`) return false
    if (route.request().method() === 'GET') {
      reads++
      if (reads === 1) await reply(route, { code: 'UNAVAILABLE', message: '读取暂不可用' }, 503)
      else
        await reply(
          route,
          { userId: id(1), loginName: 'local-admin', enabled: true, revision: reads - 1 },
          200,
          reads - 1
        )
    } else {
      writes.push({
        etag: route.request().headers()['if-match'],
        body: route.request().postDataJSON(),
      })
      if (writes.length === 1)
        await reply(route, { code: 'REVISION_CONFLICT', message: '请核对当前修订' }, 412)
      else
        await reply(
          route,
          { userId: id(1), loginName: 'local-admin', enabled: true, revision: 3 },
          200,
          3
        )
    }
    return true
  })
  await navigate(page, '系统账号')
  await page.getByRole('button', { name: '本地登录', exact: true }).click()
  const drawer = page.getByRole('dialog')
  await expect(drawer).toContainText('可恢复该用户的登录身份，并以该身份访问其资料')
  for (const viewport of [
    { width: 1440, height: 1000 },
    { width: 1920, height: 1000 },
    { width: 2560, height: 1000 },
    { width: 1440, height: 800 },
  ]) {
    await page.setViewportSize(viewport)
    // 等待抽屉入场定位完成，避免把过渡动画截成控件被裁切的证据。
    await expect
      .poll(async () => {
        const box = await drawer.boundingBox()
        return box ? Math.abs(box.x + box.width - viewport.width) : Infinity
      })
      .toBeLessThanOrEqual(1)
    await page.screenshot({
      path: info.outputPath(`identity-recovery-${viewport.width}x${viewport.height}.png`),
    })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  await expect(drawer.getByRole('alert')).toHaveText('读取暂不可用')
  await drawer.getByRole('button', { name: '重新读取登录设置', exact: true }).click()
  await expect(drawer.getByLabel('登录账号', { exact: true })).toHaveValue('local-admin')
  await drawer.getByLabel('设置新密码', { exact: true }).fill('Local-password-2026')
  await drawer.getByRole('button', { name: '保存登录设置', exact: true }).click()
  await expect(drawer.getByRole('button', { name: '核对登录设置', exact: true })).toBeVisible()
  await expect(drawer.getByRole('button', { name: '保存登录设置', exact: true })).toBeDisabled()
  await drawer.getByRole('button', { name: '核对登录设置', exact: true }).click()
  await expect(drawer.getByLabel('设置新密码', { exact: true })).toHaveValue('')
  await drawer.getByRole('button', { name: '保存登录设置', exact: true }).click()
  await expect(drawer).not.toBeVisible()
  expect(writes[0].etag).toBe('"1"')
  expect(writes[1].etag).toBe('"2"')
  expect(writes[1].body).not.toHaveProperty('password')
})

test('权限树整组选中只提交注册权限 ID，创建后保留角色作用域', async ({ page }) => {
  const writes: { permissionIds: string[]; scope: string }[] = []
  await fixture(page, async (route, path) => {
    if (path !== '/roles' || route.request().method() !== 'POST') return false
    const body = route.request().postDataJSON()
    expect(publicValidator.check('RoleInput', body)).toEqual([])
    writes.push(body)
    await reply(route, { ...role, ...body, id: id(8) }, 201)
    return true
  })
  await navigate(page, '角色与权限')
  await page.getByText('创建自定义角色', { exact: true }).click()
  await page.getByRole('textbox', { name: '角色代码', exact: true }).fill('knowledge_reader')
  await page.getByRole('textbox', { name: '角色名称', exact: true }).fill('知识库阅读者')
  const tree = page.getByRole('tree')
  await tree.getByRole('checkbox').first().click()
  await expect(tree.getByRole('checkbox').first()).toBeChecked()
  await expect(page.getByText('已选择 1 项权限', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '创建角色', exact: true }).click()
  await expect.poll(() => writes.length).toBe(1)
  expect(writes[0]?.permissionIds).toEqual([id(4)])
  expect(writes[0]?.scope).toBe('business')
})

async function reply(route: Route, data: unknown, status = 200, revision = 1) {
  await route.fulfill(
    protocolResponse({
      status,
      contentType: 'application/json',
      headers: { etag: `"${revision}"` },
      body: JSON.stringify(data),
    })
  )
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
  await expect(page.getByRole('heading', { name: '团队成员', exact: true })).toBeVisible()
}

test('创建响应丢失后使用原内容和幂等键，禁止另建或切换团队', async ({ page }) => {
  const requests: { key: string | undefined; body: unknown }[] = []
  await fixture(page, async (route, path) => {
    if (path === '/workspaces' && route.request().method() === 'GET') {
      await reply(route, list([team, { ...team, id: id(70), name: '其他团队' }]))
      return true
    }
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
  await expect(page.getByRole('combobox', { name: '切换团队' })).toBeDisabled()
  await page.getByRole('textbox', { name: '团队名称' }).fill('不能改变原命令')
  await navigate(page, '创作工作台')
  await navigate(page, '管理设置')
  await expect(page.getByRole('textbox', { name: '团队名称' })).toHaveValue('不能改变原命令')
  await expect(page.getByRole('button', { name: '重试原创建请求' })).toBeEnabled()
  expect(requests).toHaveLength(1)
  await page.getByRole('button', { name: '重试原创建请求' }).click()
  await expect(page.getByText('团队已创建', { exact: true })).toBeVisible()
  expect(requests).toHaveLength(2)
  expect(requests[0].key).toBeTruthy()
  expect(requests[1]).toEqual(requests[0])
})

test('缓存返回先隔离旧成员，再核对平台和团队撤权', async ({ page }, info) => {
  let revoked = false
  let teamReads = 0
  let release = () => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await fixture(page, async (route, path) => {
    if (revoked && path === '/me') {
      await gate
      await reply(route, {
        user: { id: id(1), displayName: '测试管理员' },
        csrfToken: 'csrf',
        platformActions: [],
        personalActions: [],
        session: {
          createdAt: now,
          idleExpiresAt: now,
          absoluteExpiresAt: now,
          authorizationRevision: 2,
          identityCheckedAt: now,
        },
      })
      return true
    }
    if (revoked && path === '/workspaces') {
      await reply(route, list([]))
      return true
    }
    if (path === `/workspaces/${team.id}`) {
      teamReads += 1
      if (revoked) {
        await reply(route, { code: 'FORBIDDEN', message: '团队访问权限已撤销' }, 403)
        return true
      }
    }
    return false
  })
  await expect(page.getByRole('heading', { name: '产品团队 · 成员' })).toBeVisible()
  await expect(page.getByText('团队成员甲', { exact: true })).toBeVisible()
  await navigate(page, '创作工作台')
  revoked = true
  await navigate(page, '管理设置')
  try {
    await expect(page.locator('.identity-settings .settings-layout')).toBeHidden()
    await expect(page.locator('.identity-settings .settings-layout')).toHaveAttribute('inert', '')
    for (const width of [1440, 1920, 2560]) {
      await page.setViewportSize({ width, height: 1000 })
      await expect(page.getByRole('status')).toContainText('正在核对当前权限')
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true
      )
      await page.screenshot({ path: info.outputPath(`identity-checking-${width}.png`) })
    }
  } finally {
    release()
  }
  await expect(page.locator('.identity-settings .settings-layout')).toBeVisible()
  expect(teamReads).toBe(1)
  await expect(page.getByText('团队成员甲', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('tab', { name: '角色与权限', exact: true })).toHaveCount(0)
  await expect(page.getByRole('tab', { name: '系统账号', exact: true })).toHaveCount(0)
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    await page.getByRole('button', { name: '刷新', exact: true }).focus()
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name: '刷新', exact: true })).toBeFocused()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`identity-revoked-${width}.png`) })
  }
})

test('缓存返回保留未确认成员请求，团队核对失败可重试且不丢草稿', async ({ page }) => {
  let unavailable = false
  let writes = 0
  let current = { ...member }
  await fixture(page, async (route, path) => {
    const manageableTeam = { ...team, actions: [...team.actions, 'workspace.manage'] }
    if (path === '/workspaces') {
      await reply(route, list([manageableTeam]))
      return true
    }
    if (unavailable && path === `/workspaces/${team.id}`) {
      await reply(route, { code: 'UNAVAILABLE', message: '团队授权服务暂不可用' }, 503)
      return true
    }
    if (path === `/workspaces/${team.id}`) {
      await reply(route, manageableTeam)
      return true
    }
    if (path !== `/workspaces/${team.id}/members/${member.userId}`) return false
    if (route.request().method() === 'PATCH') {
      writes += 1
      current = { ...member, status: 'disabled', roleIds: [], revision: 2 }
      await route.abort('failed')
    } else await reply(route, current, 200, current.revision)
    return true
  })
  await expect(page.getByRole('heading', { name: '产品团队 · 成员' })).toBeVisible()
  await page.getByRole('button', { name: '团队信息', exact: true }).click()
  await page.getByRole('textbox', { name: '团队名称修改' }).fill('团队名称草稿')
  await page.getByRole('button', { name: '编辑成员', exact: true }).click()
  const editor = page.getByRole('region', { name: '编辑成员', exact: true })
  await chooseSelectOption(page, editor, '成员状态', '已停用')
  await editor.getByRole('button', { name: '保存成员', exact: true }).click()
  await expect(editor.getByRole('button', { name: '核对成员结果' })).toBeEnabled()
  await navigate(page, '创作工作台')
  unavailable = true
  await navigate(page, '管理设置')
  await expect(page.getByRole('alert')).toContainText('团队授权服务暂不可用')
  await expect(editor).toBeHidden()
  unavailable = false
  await page.getByRole('button', { name: '重新核对权限', exact: true }).press('Enter')
  await expect(editor).toBeVisible()
  await expect(page.getByRole('textbox', { name: '团队名称修改' })).toHaveValue('团队名称草稿')
  await expect(editor.getByRole('combobox', { name: '成员状态', exact: true })).toHaveText('已停用')
  await expect(editor.getByRole('button', { name: '保存成员', exact: true })).toBeDisabled()
  expect(writes).toBe(1)
  await editor.getByRole('button', { name: '核对成员结果' }).click()
  await expect(editor.getByRole('status')).toContainText('当前成员与发送内容一致')
  await expect(editor.getByRole('button', { name: '保存成员', exact: true })).toBeEnabled()
})

test('在途成员保存结束后仍执行缓存返回的授权核对', async ({ page }) => {
  let saving = false
  let readsAfterReturn = 0
  let release = () => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await fixture(page, async (route, path) => {
    if (saving && path === '/me') readsAfterReturn += 1
    if (path !== `/workspaces/${team.id}/members/${id(6)}`) {
      if (path === `/workspaces/${team.id}/members`) {
        await reply(route, list([{ ...member, userId: id(6) }]))
        return true
      }
      return false
    }
    if (route.request().method() === 'PATCH') {
      saving = true
      await gate
    }
    await reply(route, { ...member, userId: id(6) })
    return true
  })
  await expect(page.getByRole('heading', { name: '产品团队 · 成员' })).toBeVisible()
  await page.getByRole('button', { name: '编辑成员', exact: true }).click()
  await page.getByRole('button', { name: '保存成员', exact: true }).click()
  await expect.poll(() => saving).toBe(true)
  try {
    await navigate(page, '创作工作台')
    await navigate(page, '管理设置')
    await expect(page.locator('.identity-settings .settings-layout')).toBeHidden()
  } finally {
    release()
  }
  await expect.poll(() => readsAfterReturn).toBe(1)
  await expect(page.getByRole('region', { name: '编辑成员', exact: true })).toBeVisible()
})

test('离开中的旧授权响应不能释放再次返回的隔离状态', async ({ page }) => {
  let checking = false
  let revoked = false
  let teamReads = 0
  let release = () => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await fixture(page, async (route, path) => {
    if (path !== `/workspaces/${team.id}` || !checking) return false
    teamReads += 1
    if (teamReads === 1) {
      await gate
      await reply(route, team)
    } else {
      expect(revoked).toBe(true)
      await reply(route, { code: 'FORBIDDEN', message: '团队授权已撤销' }, 403)
    }
    return true
  })
  await expect(page.getByRole('heading', { name: '产品团队 · 成员' })).toBeVisible()
  await expect(page.getByText('团队成员甲', { exact: true })).toBeVisible()
  await navigate(page, '创作工作台')
  checking = true
  await navigate(page, '管理设置')
  await expect.poll(() => teamReads).toBe(1)
  try {
    await navigate(page, '创作工作台')
    revoked = true
    await navigate(page, '管理设置')
    await expect(page.locator('.identity-settings .settings-layout')).toBeHidden()
  } finally {
    release()
  }
  await expect.poll(() => teamReads).toBe(2)
  await expect(page.locator('.identity-settings .settings-layout')).toBeVisible()
  await expect(page.getByText('团队成员甲', { exact: true })).toHaveCount(0)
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
    .getByRole('tablist', { name: '组织管理分区' })
    .getByRole('tab', { name: '角色与权限', exact: true })
    .click()
  await page
    .getByRole('row')
    .filter({ hasText: 'reader' })
    .getByRole('button', { name: '编辑角色' })
    .click()
  const editor = page.getByRole('dialog', { name: /编辑角色/ })
  await checkDesktopDialog(page, editor, testInfo, 'role-editor')
  await editor.getByLabel('筛选角色权限').fill('不存在的权限')
  await expect(editor.getByRole('checkbox').filter({ visible: true })).toHaveCount(0)
  await editor.getByLabel('筛选角色权限').fill('workspace.read')
  await expect(
    editor
      .getByRole('treeitem', { name: '读取团队 workspace.read', exact: true })
      .getByRole('checkbox')
  ).toBeChecked()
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
    .getByRole('tablist', { name: '组织管理分区' })
    .getByRole('tab', { name: '系统账号', exact: true })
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
  await chooseSelectOption(page, editor, '绑定范围', '平台管理')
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

test('角色保存后的权限刷新尚未结束时关闭，完成后仍回到原账号操作', async ({ page }) => {
  let saved = false
  let releaseRefresh: (() => void) | undefined
  const refreshGate = new Promise<void>((resolve) => {
    releaseRefresh = resolve
  })
  await fixture(page, async (route, path) => {
    if (path === '/roles' && saved) {
      // 保持父页刷新未完成，复现真实HTTP延迟下列表按钮仍被禁用的窗口。
      await refreshGate
      await reply(route, { items: [role, platformRole], nextCursor: null })
      return true
    }
    if (path !== `/users/${id(1)}/roles`) return false
    if (route.request().method() === 'PUT') saved = true
    await reply(route, {
      userId: id(1),
      revision: saved ? 2 : 1,
      bindings: saved ? [{ roleId: role.id, scope: 'personal', workspaceId: null }] : [],
    })
    return true
  })
  await page
    .getByRole('tablist', { name: '组织管理分区' })
    .getByRole('tab', { name: '系统账号', exact: true })
    .click()
  const trigger = page.getByRole('button', { name: '分配角色', exact: true })
  await trigger.click()
  const editor = page.getByRole('dialog', { name: '分配角色', exact: true })
  await editor.getByRole('checkbox', { name: /阅读者/ }).check()
  await editor.getByRole('button', { name: '保存角色绑定' }).click()
  await expect(editor.getByRole('status')).toContainText('角色绑定已保存')
  await expect(
    page.getByRole('button', { name: '分配角色', exact: true, includeHidden: true })
  ).toBeDisabled()
  await editor.getByRole('button', { name: '关闭角色分配' }).click()
  await expect(editor).toHaveCount(0)
  releaseRefresh!()
  await expect(trigger).toBeEnabled()
  await expect(trigger).toBeFocused()
})

test('账号启停携带明确原因和当前ETag，空原因不能提交', async ({ page }, info) => {
  let status = 'active'
  let revision = 1
  const commands: unknown[] = []
  await fixture(page, async (route, path) => {
    if (path !== `/platform/users/${id(1)}`) return false
    if (route.request().method() === 'PATCH') {
      const body = route.request().postDataJSON()
      expect(body.reason).toBe('已核对账号生命周期')
      expect(route.request().headers()['if-match']).toBe(`"${revision}"`)
      commands.push(body)
      status = body.status
      revision += 1
    }
    await reply(
      route,
      {
        id: id(1),
        displayName: '测试管理员',
        status,
        revision,
        authorizationRevision: revision,
        roleIds: [],
        platformActions,
      },
      200,
      revision
    )
    return true
  })
  await page
    .getByRole('tablist', { name: '组织管理分区' })
    .getByRole('tab', { name: '系统账号', exact: true })
    .click()
  const disable = page.getByRole('button', { name: '停用', exact: true })
  const reason = page.getByRole('textbox', { name: '账号状态变更原因', exact: true })
  await expect(reason).toHaveCount(0)
  await disable.click()
  await expect(reason).toBeFocused()
  await reason.fill('取消本次变更')
  await reason.press('Escape')
  await expect(disable).toBeFocused()
  expect(commands).toHaveLength(0)
  for (const action of ['停用', '启用']) {
    await page.getByRole('button', { name: action, exact: true }).click()
    const dialog = page.getByRole('dialog', { name: `${action}账号` })
    await expect(dialog).toContainText('测试管理员')
    await expect(dialog).toContainText(id(1))
    await expect(reason).toHaveValue('')
    const submit = dialog.getByRole('button', { name: action, exact: true })
    await expect(submit).toBeDisabled()
    await reason.fill('   ')
    await expect(submit).toBeDisabled()
    await reason.fill(' 已核对账号生命周期 ')
    if (action === '停用')
      await page.screenshot({ path: info.outputPath('account-status.png'), animations: 'disabled' })
    await submit.click()
    await expect(dialog).toBeHidden()
  }
  await expect(disable).toBeFocused()
  expect(commands).toEqual([
    { status: 'disabled', reason: '已核对账号生命周期' },
    { status: 'active', reason: '已核对账号生命周期' },
  ])
})

for (const status of ['active', 'disabled'] as const)
  test(`保存自身${status === 'active' ? '空角色' : '停用'}后清除失权团队和管理入口`, async ({
    page,
  }) => {
    let changed = false
    await fixture(page, async (route, path) => {
      if (path === `/workspaces/${team.id}/members/${member.userId}`) {
        if (route.request().method() === 'PATCH') {
          changed = true
          await reply(route, { ...member, status, roleIds: [], revision: 2 }, 200, 2)
        } else await reply(route, member)
        return true
      }
      if (changed && path === '/workspaces') {
        await reply(route, list([]))
        return true
      }
      if (changed && path === `/workspaces/${team.id}`) {
        await reply(route, { code: 'FORBIDDEN', message: '当前账号已无团队访问权限' }, 403)
        return true
      }
      return false
    })
    await expect(page.getByRole('heading', { name: '产品团队 · 成员' })).toBeVisible()
    await page.getByRole('button', { name: '编辑成员', exact: true }).click()
    const editor = page.getByRole('region', { name: '编辑成员', exact: true })
    if (status === 'active')
      await editor.getByRole('checkbox', { name: '阅读者', exact: true }).uncheck()
    else await chooseSelectOption(page, editor, '成员状态', '已停用')
    await editor.getByRole('button', { name: '保存成员', exact: true }).click()
    await expect(page.getByRole('heading', { name: '产品团队 · 成员' })).toBeHidden()
    await expect(page.getByRole('button', { name: '＋ 添加团队成员', exact: true })).toBeHidden()
    await expect(page.getByRole('cell', { name: member.userId, exact: true })).toBeHidden()
    await expect(page.getByText('你还没有可访问的团队。')).toBeVisible()
    await expect(page.getByRole('status')).toContainText('成员已保存')
    await expect(page.getByRole('heading', { name: '团队成员', exact: true })).toBeFocused()
  })

test('自身变更确认后权限读取失败，清除旧成员且不误报写入未知，可刷新恢复', async ({ page }) => {
  let changed = false,
    recovered = false,
    writes = 0
  await fixture(page, async (route, path) => {
    if (path === `/workspaces/${team.id}/members/${member.userId}`) {
      if (route.request().method() === 'PATCH') {
        writes += 1
        changed = true
        await reply(route, { ...member, revision: 2 }, 200, 2)
      } else await reply(route, member)
      return true
    }
    if (changed && !recovered && path === `/workspaces/${team.id}`) {
      await reply(route, { code: 'UNAVAILABLE', message: '当前团队权限暂时不可读取' }, 503)
      return true
    }
    return false
  })
  await expect(page.getByRole('heading', { name: '产品团队 · 成员' })).toBeVisible()
  await page.getByRole('button', { name: '编辑成员', exact: true }).click()
  await page
    .getByRole('region', { name: '编辑成员', exact: true })
    .getByRole('button', { name: '保存成员', exact: true })
    .click()
  await expect(page.getByRole('heading', { name: '产品团队 · 成员' })).toBeHidden()
  await expect(page.getByRole('alert')).toContainText('当前团队权限暂时不可读取')
  await expect(page.getByRole('status')).toContainText('成员已保存')
  await expect(page.getByText('尚未确认成员变更，请核对当前成员。', { exact: true })).toBeHidden()
  recovered = true
  await page.getByRole('button', { name: '刷新', exact: true }).click()
  await expect(page.getByRole('heading', { name: '产品团队 · 成员' })).toBeVisible()
  expect(writes).toBe(1)
})

test('自身降为团队只读后保留可读成员，撤掉管理入口与编辑草稿', async ({ page }) => {
  let changed = false
  const readOnly = { ...team, actions: ['workspace.read'] }
  await fixture(page, async (route, path) => {
    if (path === `/workspaces/${team.id}/members/${member.userId}`) {
      if (route.request().method() === 'PATCH') changed = true
      await reply(route, { ...member, revision: changed ? 2 : 1 })
      return true
    }
    if (changed && (path === '/workspaces' || path === `/workspaces/${team.id}`)) {
      await reply(route, path === '/workspaces' ? list([readOnly]) : readOnly)
      return true
    }
    return false
  })
  await expect(page.getByRole('heading', { name: '产品团队 · 成员' })).toBeVisible()
  await page.getByRole('button', { name: '编辑成员', exact: true }).click()
  await page
    .getByRole('region', { name: '编辑成员', exact: true })
    .getByRole('button', { name: '保存成员', exact: true })
    .click()
  await expect(page.getByRole('heading', { name: '产品团队 · 成员' })).toBeVisible()
  await expect(page.getByRole('cell').filter({ hasText: member.displayName })).toBeVisible()
  await expect(page.getByRole('button', { name: '编辑成员', exact: true })).toBeHidden()
  await expect(page.getByRole('button', { name: '＋ 添加团队成员', exact: true })).toBeHidden()
  await expect(page.getByRole('region', { name: '编辑成员', exact: true })).toBeHidden()
})

test('移除自己后清除团队成员和编辑入口，焦点回到团队分区', async ({ page }) => {
  let removed = false
  await fixture(page, async (route, path) => {
    if (path === `/workspaces/${team.id}/members/${member.userId}`) {
      if (route.request().method() === 'DELETE') {
        removed = true
        await route.fulfill(protocolResponse({ status: 204 }))
      } else await reply(route, member)
      return true
    }
    if (removed && path === '/workspaces') {
      await reply(route, list([]))
      return true
    }
    if (removed && path === `/workspaces/${team.id}`) {
      await reply(route, { code: 'FORBIDDEN', message: '当前账号已不属于此团队' }, 403)
      return true
    }
    return false
  })
  await expect(page.getByRole('heading', { name: '产品团队 · 成员' })).toBeVisible()
  await page.getByRole('button', { name: '移除', exact: true }).click()
  await expect(page.getByRole('heading', { name: '产品团队 · 成员' })).toBeHidden()
  await expect(page.getByText('你还没有可访问的团队。')).toBeVisible()
  await expect(page.getByRole('status')).toContainText('成员已移除')
  await expect(page.getByRole('heading', { name: '团队成员', exact: true })).toBeFocused()
})

test('停用成员只提交状态并清空角色，最后管理员拒绝时保留草稿', async ({ page }, testInfo) => {
  let current = { ...member, userId: id(6) },
    reject = false
  await fixture(page, async (route, path) => {
    if (path === `/workspaces/${team.id}/members`) {
      await reply(route, list([current]))
      return true
    }
    if (path !== `/workspaces/${team.id}/members/${current.userId}`) return false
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
  await expect(page.getByRole('heading', { name: '产品团队 · 成员' })).toBeVisible()
  await page.getByRole('button', { name: '编辑成员', exact: true }).click()
  const editor = page.getByRole('region', { name: /编辑成员/ })
  await chooseSelectOption(page, editor, '成员状态', '已停用')
  await editor.getByRole('button', { name: '保存成员', exact: true }).click()
  await expect(editor.getByRole('status')).toContainText('成员已保存')
  await expect(editor.getByRole('checkbox')).not.toBeChecked()
  await chooseSelectOption(page, editor, '成员状态', '已启用')
  await editor.getByRole('checkbox').check()
  await editor.getByRole('button', { name: '保存成员', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('最后一名管理员')
  await expect(editor.getByRole('combobox', { name: '成员状态', exact: true })).toHaveText('已启用')
  await expect(editor.getByRole('checkbox')).toBeChecked()
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: testInfo.outputPath('identity-member-editor.png'), fullPage: true })
})
