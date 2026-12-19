import { protocolResponse, unloadFixturePage } from './protocol-fixture'
import { expect, test } from '@playwright/test'
import { draftFixture, draftIds, draftNow } from './page-draft-fixture'
import { chooseSelectOption, navigate, openConversation } from './navigation'

test.afterEach(unloadFixturePage)

test('等待浏览器转换的任务可直接打开关联文稿', async ({ page }, info) => {
  const { task, workspace } = draftFixture()
  const list = (items: unknown[]) => ({
    items,
    nextCursor: null,
    totalCount: items.length,
    snapshotAt: draftNow,
  })
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    if (path.endsWith('/events'))
      return route.fulfill(protocolResponse({ contentType: 'text/event-stream', body: '' }))
    const data =
      path === '/me'
        ? {
            user: { id: draftIds.deck, displayName: '任务交接' },
            csrfToken: 'fixture',
            personalActions: ['task.read', 'deck.read', 'authoring.read'],
            platformActions: [],
            session: {
              createdAt: draftNow,
              idleExpiresAt: draftNow,
              absoluteExpiresAt: draftNow,
              authorizationRevision: 1,
              identityCheckedAt: draftNow,
            },
          }
        : path === '/tasks'
          ? list([task])
          : path === `/tasks/${task.id}`
            ? task
            : path.endsWith('/workspace')
              ? workspace
              : path === '/decks'
                ? list([workspace.deck])
                : list([])
    await route.fulfill(protocolResponse({ json: data }))
  })
  await page.goto('/#/tasks')
  await page.getByRole('button', { name: /详情$/ }).first().click()
  for (const width of [1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 })
    await page.getByRole('button', { name: '打开关联文稿', exact: true }).scrollIntoViewIfNeeded()
    await page.screenshot({ path: info.outputPath(`task-handoff-${width}.png`) })
  }
  await page.getByRole('button', { name: '打开关联文稿', exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`#/authoring\\?deck=${workspace.deck.id}`))
  await expect(page.getByRole('heading', { name: workspace.deck.title, exact: true })).toBeVisible()
})

test('文稿筛选和游标分页在刷新、前后退后恢复', async ({ page }) => {
  const { workspace } = draftFixture()
  const reads: string[] = []
  const list = (items: unknown[], nextCursor: string | null = null) => ({
    items,
    nextCursor,
    totalCount: 21,
    snapshotAt: draftNow,
  })
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url()),
      path = url.pathname.replace('/api/v1', '')
    if (path === '/decks') reads.push(url.search)
    const data =
      path === '/me'
        ? {
            user: { id: draftIds.deck, displayName: '列表测试' },
            csrfToken: 'fixture',
            personalActions: ['deck.read', 'authoring.read'],
            platformActions: [],
            session: {
              createdAt: draftNow,
              idleExpiresAt: draftNow,
              absoluteExpiresAt: draftNow,
              authorizationRevision: 1,
              identityCheckedAt: draftNow,
            },
          }
        : path === '/decks'
          ? list(
              [
                {
                  ...workspace.deck,
                  title: url.searchParams.has('cursor') ? '季度汇报第二页' : '季度汇报第一页',
                },
              ],
              url.searchParams.has('cursor') ? null : 'fixture-next'
            )
          : path.endsWith('/workspace')
            ? workspace
            : list([])
    await route.fulfill(protocolResponse({ json: data }))
  })
  await page.goto('/#/library')
  await page.getByLabel('搜索文稿').fill('季度汇报')
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  await expect(page).toHaveURL(/q=/)
  await page.getByRole('button', { name: '下一页', exact: true }).click()
  await expect(page).toHaveURL(/cursor=fixture-next/)
  await page.reload()
  await expect(page.getByLabel('搜索文稿')).toHaveValue('季度汇报')
  await expect(page.getByRole('button', { name: '上一页', exact: true })).toBeEnabled()
  await expect.poll(() => reads.at(-1)).toContain('cursor=fixture-next')
  await page.goBack()
  await expect(page).not.toHaveURL(/cursor=/)
  await expect.poll(() => reads.at(-1)).not.toContain('cursor=')
  await page.goForward()
  await expect(page).toHaveURL(/cursor=fixture-next/)
  await expect.poll(() => reads.at(-1)).toContain('cursor=fixture-next')
})

test('位置在刷新及前后退后恢复，并按新会话重新读取授权文稿', async ({ page }) => {
  const { workspace } = draftFixture()
  const reads: string[] = []
  const list = (items: unknown[]) => ({
    items,
    nextCursor: null,
    totalCount: items.length,
    snapshotAt: draftNow,
  })
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url()),
      path = url.pathname.replace('/api/v1', '')
    if (path.endsWith('/workspace')) reads.push(path)
    const data =
      path === '/me'
        ? {
            user: { id: draftIds.deck, displayName: '位置测试' },
            csrfToken: 'fixture',
            personalActions: ['deck.read', 'authoring.read'],
            platformActions: [],
            session: {
              createdAt: draftNow,
              idleExpiresAt: draftNow,
              absoluteExpiresAt: draftNow,
              authorizationRevision: 1,
              identityCheckedAt: draftNow,
            },
          }
        : path === '/decks'
          ? list([workspace.deck])
          : path.endsWith('/workspace')
            ? workspace
            : list([])
    await route.fulfill(protocolResponse({ json: data }))
  })
  await page.goto('/')
  await navigate(page, '创作台')
  await expect(page).toHaveURL(/#\/home/)
  await openConversation(page)
  await expect(page).toHaveURL(new RegExp(`#/authoring\\?deck=${draftIds.deck}`))
  await expect(page.getByRole('heading', { name: workspace.deck.title, exact: true })).toBeVisible()
  await expect(page).toHaveTitle(`${workspace.deck.title} - 页序`)
  const before = reads.length
  await page.reload()
  await expect(page.getByRole('heading', { name: workspace.deck.title, exact: true })).toBeVisible()
  expect(reads.length).toBeGreaterThan(before)
  await page.goBack()
  await expect(page.getByRole('heading', { name: '创建演示文稿' })).toBeVisible()
  await page.goForward()
  await expect(page.getByRole('heading', { name: workspace.deck.title, exact: true })).toBeVisible()
})

test('团队管理员按名称检索候选，跨团队迟到响应不能回填', async ({ page }, info) => {
  const team = {
    id: draftIds.slide,
    name: '产品团队',
    revision: 1,
    actions: ['workspace.read', 'workspace.members.manage', 'workspace.roles.assign'],
  }
  const other = { ...team, id: draftIds.shape, name: '另一个团队' }
  const candidate = { userId: draftIds.task, displayName: '候选成员甲' }
  const list = (items: unknown[]) => ({
    items,
    nextCursor: null,
    totalCount: items.length,
    snapshotAt: draftNow,
  })
  let release = () => {},
    hold = false
  let gate = Promise.resolve()
  const requests: string[] = []
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url()),
      path = url.pathname.replace('/api/v1', '')
    if (path.includes('/member-candidates')) {
      requests.push(path)
      expect(route.request().headers()['x-workspace-id']).toBe(path.split('/')[2])
      expect(url.searchParams.get('q')).toBe('候选')
      if (hold) await gate
      return route.fulfill(protocolResponse({ json: list([candidate]) }))
    }
    if (path.endsWith('/assignable-roles') || path === '/roles')
      return route.fulfill(protocolResponse({ json: { items: [], nextCursor: null } }))
    const data =
      path === '/me'
        ? {
            user: { id: draftIds.deck, displayName: '团队管理员' },
            csrfToken: 'fixture',
            personalActions: [],
            platformActions: [],
            session: {
              createdAt: draftNow,
              idleExpiresAt: draftNow,
              absoluteExpiresAt: draftNow,
              authorizationRevision: 1,
              identityCheckedAt: draftNow,
            },
          }
        : path === '/workspaces'
          ? list([team, other])
          : path === `/workspaces/${team.id}`
            ? team
            : path === `/workspaces/${other.id}`
              ? other
              : list([])
    await route.fulfill(protocolResponse({ json: data }))
  })
  await page.goto('/')
  await navigate(page, '管理设置')
  await expect(page.getByRole('heading', { name: '产品团队 · 成员' })).toBeVisible()
  await page.getByRole('button', { name: '＋ 添加团队成员', exact: true }).click()
  await page.getByLabel('查找账号').fill('候选')
  await page.getByRole('button', { name: '查找', exact: true }).click()
  await chooseSelectOption(page, page, '选择已有账号', /候选成员甲/)
  await expect(page.getByRole('alert')).toHaveCount(0)
  for (const width of [1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`members-${width}.png`), fullPage: true })
  }
  hold = true
  gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.getByRole('button', { name: '查找', exact: true }).click()
  await expect.poll(() => requests.length).toBe(2)
  await chooseSelectOption(page, page, '切换团队', /^另一个团队/)
  release()
  await page.getByRole('button', { name: '＋ 添加团队成员', exact: true }).click()
  await expect(page.getByRole('combobox', { name: '选择已有账号' })).toContainText('请选择账号')
  await page.getByRole('combobox', { name: '选择已有账号' }).click()
  await expect(page.getByRole('option', { name: /候选成员甲/ })).toHaveCount(0)
})

test('首页主题框保留 Enter 换行并支持 Ctrl+Enter 提交，任务详情复制按钮可写入剪贴板', async ({
  page,
}) => {
  const { task } = draftFixture()
  const failedTask = {
    ...task,
    state: 'failed',
    waitReason: null,
    error: {
      code: 'PROVIDER_TIMEOUT',
      message: '上游服务暂时超时',
      requestId: draftIds.task,
      retryable: true,
    },
  }
  const creates: Array<{ title?: string }> = []
  await page.addInitScript(() => {
    const writes: string[] = []
    ;(window as unknown as { __copiedTexts?: string[] }).__copiedTexts = writes
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (value: string) => {
          writes.push(value)
        },
      },
    })
  })
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname.replace('/api/v1', '')
    if (path.endsWith('/events'))
      return route.fulfill(protocolResponse({ contentType: 'text/event-stream', body: '' }))
    if (req.method() === 'POST' && path === '/decks') {
      const body = req.postDataJSON() as { topic?: string; title?: string }
      creates.push(body)
      return route.fulfill(
        protocolResponse({
          json: {
            deckId: draftIds.deck,
            taskId: failedTask.id,
            status: 'created',
          },
        })
      )
    }
    const data =
      path === '/me'
        ? {
            user: { id: draftIds.deck, displayName: '快捷交互测试' },
            csrfToken: 'fixture',
            personalActions: [
              'task.read',
              'deck.create',
              'deck.read',
              'authoring.read',
              'authoring.write',
              'ai.use',
            ],
            platformActions: [],
            session: {
              createdAt: draftNow,
              idleExpiresAt: draftNow,
              absoluteExpiresAt: draftNow,
              authorizationRevision: 1,
              identityCheckedAt: draftNow,
            },
          }
        : path === '/tasks'
          ? {
              items: [failedTask],
              nextCursor: null,
              totalCount: 1,
              snapshotAt: draftNow,
            }
          : path === `/tasks/${failedTask.id}`
            ? failedTask
            : { items: [], nextCursor: null, totalCount: 0, snapshotAt: draftNow }
    await route.fulfill(protocolResponse({ json: data }))
  })

  await page.setViewportSize({ width: 2560, height: 1000 })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '创建演示文稿' })).toBeVisible()
  const title = (await page.locator('#workbench-title').boundingBox())!
  const home = (await page.locator('.workbench-home').boundingBox())!
  const main = (await page.locator('#workspace-content').boundingBox())!
  const padding = await page
    .locator('.workbench-home')
    .evaluate((node) => parseFloat(getComputedStyle(node).paddingLeft))
  expect(title.x).toBeCloseTo(home.x + padding, 1)
  expect(home.x + home.width / 2).toBeCloseTo(main.x + main.width / 2, 0)

  await page.setViewportSize({ width: 1440, height: 800 })
  const topicInput = page.getByLabel('演示主题')
  await topicInput.click()
  await topicInput.fill('第一行大纲')
  await topicInput.press('Enter')
  await topicInput.type('第二行补充')
  expect(creates).toHaveLength(0)
  await expect(topicInput).toHaveValue('第一行大纲\n第二行补充')

  await topicInput.press('Control+Enter')
  await expect.poll(() => creates.length).toBe(1)

  await page.goto('/#/tasks')
  await page.getByRole('button', { name: /详情$/ }).first().click()
  const copyButton = page.getByRole('button', { name: '复制内容', exact: true }).first()
  await expect(copyButton).toBeVisible()
  await copyButton.click()
  await expect(page.locator('.copy-tip', { hasText: '已复制' }).first()).toBeVisible()
  const copied = await page.evaluate(
    () => (window as unknown as { __copiedTexts?: string[] }).__copiedTexts
  )
  expect(copied).toEqual(['上游服务暂时超时'])
})
