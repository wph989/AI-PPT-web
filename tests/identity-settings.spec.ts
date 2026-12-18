import { protocolResponse } from './protocol-fixture'
import { setLanguage, captureLanguageLayouts } from './language'
import { checkWorkspaceFrame, chooseSelectOption, navigate } from './navigation'
import { expect, test } from '@playwright/test'

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
test('权限设置按允许动作展示，桌面团队成员表与分区', async ({ page }, testInfo) => {
  const session = {
    createdAt: '2026-10-07T00:00:00Z',
    idleExpiresAt: '2026-10-08T00:00:00Z',
    absoluteExpiresAt: '2026-10-08T00:00:00Z',
    authorizationRevision: 1,
    identityCheckedAt: '2026-10-07T00:00:00Z',
  }
  const team = {
    id: id(2),
    name: '产品团队',
    revision: 1,
    actions: ['workspace.read', 'workspace.members.manage', 'workspace.roles.assign'],
  }
  const platformActions = [
    'platform.identity.read',
    'platform.identity.manage',
    'platform.roles.manage',
  ]
  const role = {
    id: id(3),
    code: 'team-reader',
    name: '团队阅读者',
    scope: 'business',
    system: false,
    revision: 1,
    permissionIds: [id(4)],
  }
  const now = '2026-10-07T00:00:00Z'
  const list = (items: unknown[]) => ({
    items,
    nextCursor: null,
    totalCount: null,
    snapshotAt: now,
  })
  // 契约夹具只核验UI状态，真实权限和事务由后端数据库/HTTP测试覆盖。
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    const bodies: Record<string, unknown> = {
      '/me': {
        user: { id: id(1), displayName: '测试管理员' },
        csrfToken: 'test-csrf',
        platformActions,
        personalActions: ['workspace.create'],
        session,
      },
      '/workspaces': list([team]),
      '/platform/users': list([
        {
          id: id(1),
          displayName: '测试管理员',
          status: 'active',
          revision: 1,
          authorizationRevision: 1,
          roleIds: [id(3)],
          platformActions,
        },
      ]),
      '/roles': { items: [role], nextCursor: null },
      '/permissions': {
        items: [
          {
            id: id(4),
            code: 'workspace.read',
            name: '读取团队',
            scope: 'business',
            description: '读取当前团队的授权资源',
          },
        ],
        nextCursor: null,
      },
      [`/workspaces/${id(2)}/assignable-roles`]: { items: [role], nextCursor: null },
      [`/workspaces/${id(2)}/members`]: list([
        { userId: id(1), workspaceId: id(2), status: 'active', revision: 1, roleIds: [id(3)] },
      ]),
    }
    await route.fulfill(
      protocolResponse({
        status: bodies[path] ? 200 : 404,
        contentType: 'application/json',
        body: JSON.stringify(bodies[path] ?? { code: 'NOT_FOUND', message: '未登记夹具' }),
      })
    )
  })
  await page.goto('/')
  await navigate(page, '管理设置')
  await expect(page.getByRole('heading', { name: '团队成员', exact: true })).toBeVisible()
  await page.locator('#application-language').evaluate((element: HTMLSelectElement) => {
    element.value = 'en-US'
    element.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await expect(page.getByRole('heading', { name: 'Team members', exact: true })).toBeVisible()
  await expect(
    page.getByRole('tablist', { name: 'Organization management sections' }).getByRole('tab', {
      name: 'System accounts',
      exact: true,
    })
  ).toBeVisible()
  await page.locator('#application-language').evaluate((element: HTMLSelectElement) => {
    element.value = 'zh-CN'
    element.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await page
    .getByRole('tablist', { name: '组织管理分区' })
    .getByRole('tab', { name: '系统账号', exact: true })
    .click()
  await expect(page.getByRole('heading', { name: '系统账号', level: 2 })).toBeVisible()
  await page.getByLabel('筛选已加载账号').fill('不存在的账号')
  await expect(page.getByText('暂无符合条件的已加载账号。')).toBeVisible()
  await page.getByLabel('筛选已加载账号').fill('测试管理员')
  await setLanguage(page, 'en-US')
  await expect(page.getByLabel('Filter loaded accounts')).toHaveValue('测试管理员')
  await captureLanguageLayouts(page, testInfo, 'identity-users-en')
  await setLanguage(page, 'zh-CN')
  await expect(
    page.getByRole('region', { name: '账号列表' }).getByText('测试管理员', { exact: true })
  ).toBeVisible()
  await expect(page.getByRole('button', { name: '分配角色', exact: true })).toHaveCount(0)
  await page.screenshot({ path: testInfo.outputPath('identity-users.png'), fullPage: true })
  await page
    .getByRole('tablist', { name: '组织管理分区' })
    .getByRole('tab', { name: '角色与权限', exact: true })
    .click()
  await expect(page.getByRole('heading', { name: '角色与权限', level: 2 })).toBeVisible()
  await page.getByRole('button', { name: '创建自定义角色', exact: true }).click()
  await page.getByRole('textbox', { name: '角色代码', exact: true }).fill('draft-role')
  await page.getByRole('textbox', { name: '角色名称', exact: true }).fill('未提交草稿')
  await setLanguage(page, 'en-US')
  await expect(page.getByRole('textbox', { name: 'Role code', exact: true })).toHaveValue(
    'draft-role'
  )
  await expect(page.getByRole('textbox', { name: 'Role name', exact: true })).toHaveValue(
    '未提交草稿'
  )
  await captureLanguageLayouts(page, testInfo, 'identity-roles-en')
  await setLanguage(page, 'zh-CN')
  await page
    .getByRole('tablist', { name: '组织管理分区' })
    .getByRole('tab', { name: '团队成员', exact: true })
    .click()
  await expect(page.locator('.system-console aside')).toHaveCount(0)
  await expect(page.getByRole('combobox', { name: '切换团队' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: '产品团队 · 成员' })).toBeVisible()
  await expect(page.getByRole('textbox', { name: '已有账号的用户 ID' })).toBeHidden()
  await page.getByLabel('筛选已加载成员').fill('不存在的成员')
  await expect(page.getByText('暂无符合条件的已加载成员。')).toBeVisible()
  await page.getByLabel('筛选已加载成员').fill('团队阅读者')
  await expect(
    page.getByRole('tabpanel', { name: '团队成员' }).getByText('匹配 1 项，共加载 1 项')
  ).toBeVisible()
  const search = page.getByLabel('筛选已加载成员')
  await search.press('Escape')
  await expect(search).toHaveValue('')
  await expect(search).toBeFocused()
  const memberTable = page.getByRole('region', { name: '团队成员，可横向滚动查看' })
  await expect(memberTable.getByText(id(1), { exact: true })).toBeVisible()
  for (const [width, height] of [
    [1440, 800],
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
  ]) {
    await page.setViewportSize({ width, height })
    await checkWorkspaceFrame(page)
    const field = await search.boundingBox()
    const count = await page.getByText('已加载 1 位成员', { exact: true }).boundingBox()
    expect(Math.abs(count!.y + count!.height / 2 - field!.y - field!.height / 2)).toBeLessThan(3)
    expect(count!.x - field!.x - field!.width).toBeLessThan(32)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await expect(memberTable).toBeInViewport()
    await page.screenshot({ path: testInfo.outputPath(`identity-teams-${width}x${height}.png`) })
  }
  await memberTable.focus()
  await expect(memberTable).toBeFocused()
  await page
    .getByRole('tablist', { name: '组织管理分区' })
    .getByRole('tab', { name: '角色与权限', exact: true })
    .click()
  await chooseSelectOption(page, page, '角色范围', '平台')
  await expect(page.getByText('暂无符合条件的已加载角色。')).toBeVisible()
  await chooseSelectOption(page, page, '角色范围', '业务')
  await page.getByLabel('筛选已加载角色').fill('team-reader')
  await expect(page.getByRole('row').filter({ hasText: '团队阅读者' })).toBeVisible()
  await expect(page.getByRole('tab', { name: '角色与权限', selected: true })).toBeInViewport()
  await expect(page.getByRole('heading', { name: '角色列表', level: 2 })).toBeInViewport()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true
  )
  await page.evaluate(() => window.scrollTo(0, 0))
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    // 跨模块核对共享卡片的实际样式，避免通过类型检查却被全局重置覆盖。
    const surface = page.getByRole('region', { name: '角色列表', exact: true })
    const metrics = await surface.evaluate((element) => {
      const style = getComputedStyle(element)
      return {
        padding: style.paddingLeft,
        radius: style.borderRadius,
        border: style.borderLeftWidth,
      }
    })
    expect(metrics).toEqual({ padding: '24px', radius: '12px', border: '1px' })
    await page.screenshot({
      path: testInfo.outputPath(`foundations-identity-${width}.png`),
      fullPage: true,
    })
  }
})

test('团队乱序响应不能串组，加载期间不可添加或移除成员', async ({ page }, testInfo) => {
  const now = '2026-10-08T00:00:00Z'
  const actions = ['workspace.read', 'workspace.members.manage', 'workspace.roles.assign']
  const teamA = { id: id(12), name: '团队A', revision: 1, actions }
  const teamB = { id: id(13), name: '团队B', revision: 1, actions }
  const initialTeam = { id: id(19), name: '初始团队', revision: 1, actions }
  const roleA = {
    id: id(14),
    code: 'reader-a',
    name: 'A阅读者',
    scope: 'business',
    system: false,
    revision: 1,
    permissionIds: [],
  }
  const roleB = { ...roleA, id: id(15), code: 'reader-b', name: 'B阅读者' }
  const memberA = {
    userId: id(16),
    workspaceId: teamA.id,
    status: 'active',
    revision: 1,
    roleIds: [roleA.id],
  }
  const memberB = { ...memberA, userId: id(17), workspaceId: teamB.id, roleIds: [roleB.id] }
  const list = (items: unknown[]) => ({
    items,
    nextCursor: null,
    totalCount: null,
    snapshotAt: now,
  })
  let releaseA!: () => void, releaseB!: () => void
  const gateA = new Promise<void>((resolve) => {
    releaseA = resolve
  })
  const gateB = new Promise<void>((resolve) => {
    releaseB = resolve
  })
  let writes = 0
  let sawA!: () => void, sawB!: () => void, finishedA!: () => void
  const requestedA = new Promise<void>((resolve) => {
    sawA = resolve
  })
  const requestedB = new Promise<void>((resolve) => {
    sawB = resolve
  })
  const returnedA = new Promise<void>((resolve) => {
    finishedA = resolve
  })
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname.replace('/api/v1', '')
    if (request.method() !== 'GET') writes += 1
    if (path === `/workspaces/${teamA.id}/members`) {
      sawA()
      await gateA
    }
    if (path === `/workspaces/${teamB.id}/members`) {
      sawB()
      await gateB
    }
    const bodies: Record<string, unknown> = {
      '/me': {
        user: { id: id(11), displayName: '切换测试' },
        csrfToken: 'test-csrf',
        platformActions: [],
        personalActions: [],
        session: {
          createdAt: now,
          idleExpiresAt: now,
          absoluteExpiresAt: now,
          authorizationRevision: 1,
          identityCheckedAt: now,
        },
      },
      '/workspaces': list([initialTeam, teamA, teamB]),
      [`/workspaces/${initialTeam.id}/members`]: list([
        { ...memberA, workspaceId: initialTeam.id },
      ]),
      [`/workspaces/${initialTeam.id}/assignable-roles`]: { items: [roleA], nextCursor: null },
      [`/workspaces/${teamA.id}/members`]: list([memberA]),
      [`/workspaces/${teamB.id}/members`]: list([memberB]),
      [`/workspaces/${teamA.id}/assignable-roles`]: { items: [roleA], nextCursor: null },
      [`/workspaces/${teamB.id}/assignable-roles`]: { items: [roleB], nextCursor: null },
      [`/workspaces/${initialTeam.id}/member-candidates`]: list([
        { userId: id(18), displayName: '候选成员' },
      ]),
    }
    await route.fulfill(
      protocolResponse({
        status: bodies[path] ? 200 : 404,
        contentType: 'application/json',
        body: JSON.stringify(bodies[path] ?? {}),
      })
    )
    if (path === `/workspaces/${teamA.id}/members`) finishedA()
  })
  try {
    await page.goto('/')
    await navigate(page, '管理设置')
    await expect(page.getByRole('combobox', { name: '切换团队' })).toHaveText('初始团队')
    await page.getByRole('button', { name: '＋ 添加团队成员', exact: true }).click()
    await expect(page.getByRole('button', { name: '添加成员', exact: true })).toBeEnabled()
    await page.getByRole('checkbox', { name: 'A阅读者' }).check()
    // 通过正式候选查询选择账号，继续验证切换团队时清空旧选择和角色。
    await page.getByLabel('查找账号').fill('候选')
    await page.getByRole('button', { name: '查找', exact: true }).click()
    await chooseSelectOption(page, page, '选择已有账号', /^候选成员 ·/)
    await chooseSelectOption(page, page, '切换团队', '团队A')
    await requestedA
    await expect(page.getByRole('checkbox', { name: 'A阅读者' })).toHaveCount(0)
    // 读取中“团队成员尚未读取完成”：添加表单要么收起，要么提交保持禁用。
    await expect
      .poll(() =>
        page
          .getByRole('button', { name: '添加成员', exact: true })
          .evaluateAll(
            (nodes) => nodes.filter((node) => !(node as HTMLButtonElement).disabled).length
          )
      )
      .toBe(0)
    await expect(page.getByRole('button', { name: '移除', exact: true })).toHaveCount(0)
    await chooseSelectOption(page, page, '切换团队', '团队B')
    await requestedB
    await expect(page.getByRole('heading', { name: '团队B · 成员' })).toBeVisible()
    await expect
      .poll(() =>
        page
          .getByRole('button', { name: '添加成员', exact: true })
          .evaluateAll(
            (nodes) => nodes.filter((node) => !(node as HTMLButtonElement).disabled).length
          )
      )
      .toBe(0)
    releaseB()
    // 切到团队B后添加表单随团队重挂载收起，重新展开核对角色勾选已清空。
    await page.getByRole('button', { name: '＋ 添加团队成员', exact: true }).click()
    const memberIdentity = page.getByRole('region', { name: '团队成员，可横向滚动查看' })
    await expect(memberIdentity.getByText(memberB.userId, { exact: true })).toBeVisible()
    await expect(memberIdentity).toContainText(memberB.userId)
    await expect(page.getByRole('checkbox', { name: 'B阅读者' })).not.toBeChecked()
    const oldResponse = page.waitForResponse((response) =>
      response.url().endsWith(`/workspaces/${teamA.id}/members`)
    )
    releaseA()
    await oldResponse
    await returnedA
    // 等待浏览器处理晚到fetch及Vue更新后，再核对当前团队和可操作的成员。
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        )
    )
    await expect(memberIdentity).not.toContainText(memberA.userId)
    await expect(memberIdentity).toContainText(memberB.userId)
    await expect(page.getByRole('checkbox', { name: 'A阅读者' })).toHaveCount(0)
    await expect(page.getByRole('combobox', { name: '选择已有账号' })).toHaveText('请选择账号')
    await expect(page.getByRole('button', { name: '添加成员', exact: true })).toBeEnabled()
    expect(writes).toBe(0)
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({ path: testInfo.outputPath('team-switch.png'), fullPage: true })
  } finally {
    releaseA()
    releaseB()
  }
})

test('刷新会话撤销当前分区权限后回到团队分区', async ({ page }) => {
  const now = '2026-10-28T00:00:00Z'
  const team = {
    id: id(30),
    name: '保留团队',
    revision: 1,
    actions: ['workspace.read'],
  }
  const session = {
    createdAt: now,
    idleExpiresAt: now,
    absoluteExpiresAt: now,
    authorizationRevision: 1,
    identityCheckedAt: now,
  }
  let fullAccess = true
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    const platformActions = fullAccess ? ['platform.identity.read', 'platform.roles.manage'] : []
    const body =
      path === '/me'
        ? {
            user: { id: id(31), displayName: '权限变化测试' },
            csrfToken: 'test-csrf',
            platformActions,
            personalActions: [],
            session,
          }
        : path === '/workspaces'
          ? { items: [team], nextCursor: null, totalCount: null, snapshotAt: now }
          : path === `/workspaces/${team.id}`
            ? team
            : path === '/platform/users' || path === `/workspaces/${team.id}/members`
              ? { items: [], nextCursor: null, totalCount: null, snapshotAt: now }
              : path === '/roles'
                ? { items: [], nextCursor: null }
                : path === '/permissions'
                  ? { items: [], nextCursor: null }
                  : { code: 'NOT_FOUND', message: '未登记夹具' }
    await route.fulfill(
      protocolResponse({
        status: 'code' in body && body.code === 'NOT_FOUND' ? 404 : 200,
        contentType: 'application/json',
        body: JSON.stringify(body),
      })
    )
  })
  await page.goto('/')
  await navigate(page, '管理设置')
  await page
    .getByRole('tablist', { name: '组织管理分区' })
    .getByRole('tab', { name: '角色与权限', exact: true })
    .click()
  await expect(page.getByRole('heading', { name: '角色与权限', level: 2 })).toBeVisible()
  fullAccess = false
  await page.getByRole('button', { name: '刷新', exact: true }).click()
  await expect(page.getByRole('heading', { name: '保留团队 · 成员' })).toBeVisible()
  await expect(page.getByRole('tablist', { name: '组织管理分区' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: '角色与权限', level: 2 })).toBeHidden()
})
