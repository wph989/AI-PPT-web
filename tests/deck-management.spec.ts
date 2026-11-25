import { protocolResponse } from './protocol-fixture'
import { expect, test, type Page } from '@playwright/test'
import { navigate } from './navigation'

const ownerId = '00000000-0000-4000-8000-000000000001'
const deckId = '00000000-0000-4000-8000-000000000002'
const now = '2026-10-15T00:00:00Z'
async function fixture(
  page: Page,
  options: {
    denied?: boolean
    createUnknown?: '503' | 'invalid'
    patchMode?: 'conflict' | 'unknown'
    unknownStatus?: number
  } = {}
) {
  let deck = {
    id: deckId,
    ownerId,
    workspaceId: null,
    title: '经营汇报',
    revision: 1,
    status: 'draft',
    currentVersionId: null,
    templateVersionId: null,
    favorite: false,
    updatedAt: now,
    trashedAt: null,
  }
  const creates: { key: string; body: unknown }[] = [],
    patches: { etag: string; body: Record<string, unknown> }[] = []
  let committed = false
  const list = (items: unknown[]) => ({
    items,
    nextCursor: null,
    totalCount: items.length,
    snapshotAt: now,
  })
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request(),
      url = new URL(request.url()),
      path = url.pathname.replace('/api/v1', '')
    let status = 200,
      data: unknown
    if (path === '/me')
      data = {
        user: { id: ownerId, displayName: '文稿管理用户' },
        csrfToken: 'test-csrf',
        personalActions: options.denied
          ? ['deck.read']
          : ['deck.read', 'deck.create', 'deck.manage'],
        platformActions: [],
        session: {
          createdAt: now,
          idleExpiresAt: now,
          absoluteExpiresAt: now,
          authorizationRevision: 1,
          identityCheckedAt: now,
        },
      }
    else if (path === '/workspaces') data = list([])
    else if (path === '/auth/logout') data = { localSessionRevoked: true, endSessionUrl: null }
    else if (path === '/decks' && request.method() === 'POST') {
      creates.push({ key: request.headers()['idempotency-key'], body: request.postDataJSON() })
      if (!committed) {
        deck = { ...deck, title: request.postDataJSON().title }
        committed = true
      }
      data = { deck, initializationTaskId: null }
      status = 201
      if (creates.length === 1 && options.createUnknown === '503') {
        status = 503
        data = { code: 'UNAVAILABLE', message: '创建响应丢失' }
      }
      if (creates.length === 1 && options.createUnknown === 'invalid') data = { accepted: true }
    } else if (path === '/decks')
      data = list(
        !url.searchParams.get('status') || url.searchParams.get('status') === deck.status
          ? [deck]
          : []
      )
    else if (path === `/decks/${deckId}` && request.method() === 'PATCH') {
      const body = request.postDataJSON()
      patches.push({ etag: request.headers()['if-match'], body })
      if (options.patchMode === 'conflict' && patches.length === 1) {
        deck = { ...deck, title: '另一窗口标题', revision: 2 }
        status = 412
        data = { code: 'REVISION_CONFLICT', message: '文稿已被其他窗口修改' }
      } else {
        deck = {
          ...deck,
          ...(body.title !== undefined ? { title: body.title } : {}),
          ...(body.favorite !== undefined ? { favorite: body.favorite } : {}),
          ...(body.archived !== undefined ? { status: body.archived ? 'archived' : 'draft' } : {}),
          revision: deck.revision + 1,
        }
        data = deck
        if (options.patchMode === 'unknown') {
          status = options.unknownStatus ?? 503
          data = { code: 'UNAVAILABLE', message: '保存响应丢失' }
        }
      }
    } else if (path === `/decks/${deckId}`) data = deck
    else {
      status = 404
      data = { code: 'NOT_FOUND', message: '无夹具' }
    }
    await route.fulfill(protocolResponse({ status, json: data }))
  })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '创作工作台' })).toBeVisible()
  return { creates, patches }
}
async function selectAction(page: Page, label: string) {
  const card = page.locator('.deck-card').first()
  await card.locator('.row-menu-trigger').click()
  await page.getByRole('menuitem', { name: label, exact: true }).click()
}
async function action(page: Page, label: string) {
  await selectAction(page, label)
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('button', { name: '确认' + label, exact: true })).toBeEnabled()
  return dialog
}
for (const mode of ['503', 'invalid'] as const) {
  test(`新建${mode}响应保留原请求，刷新后核对不重复创建`, async ({ page }) => {
    const f = await fixture(page, { createUnknown: mode })
    await navigate(page, '我的演示文稿')
    await page.getByRole('button', { name: '＋ 新建演示文稿', exact: true }).click()
    await page.getByRole('menuitem', { name: '空白文稿', exact: true }).click()
    await page.getByLabel('文稿名称').fill('新季度计划')
    await page.getByRole('button', { name: '创建空白文稿', exact: true }).click()
    await expect(page.getByRole('button', { name: '核对上次创建', exact: true })).toBeEnabled()
    await expect(page.getByLabel('文稿名称')).toBeDisabled()
    await page.reload()
    await navigate(page, '我的演示文稿')
    await page.getByRole('button', { name: '＋ 新建演示文稿', exact: true }).click()
    await page.getByRole('menuitem', { name: '空白文稿', exact: true }).click()
    await expect(page.getByLabel('文稿名称')).toHaveValue('新季度计划')
    await page.getByRole('button', { name: '核对上次创建', exact: true }).click()
    await expect(page.getByRole('heading', { name: '我的演示文稿' })).toBeVisible()
    await expect(page.getByRole('heading', { name: '新季度计划', exact: true })).toBeVisible()
    expect(f.creates).toHaveLength(2)
    expect(f.creates[1]).toEqual(f.creates[0])
    expect(f.creates[0].body).toEqual({ title: '新季度计划', origin: 'blank' })
    expect(
      await page.evaluate(() =>
        sessionStorage.getItem(
          'aippt:0.5.1:document-rules.v1:00000000-0000-4000-8000-000000000099:aippt:deck-create:' +
            '00000000-0000-4000-8000-000000000001'
        )
      )
    ).toBeNull()
  })
}
test('重命名、收藏及归档使用当前修订并刷新目录', async ({ page }) => {
  const f = await fixture(page)
  await navigate(page, '我的演示文稿')
  const dialog = await action(page, '重命名')
  await dialog.getByLabel('新名称').fill('保存后的名称')
  await dialog.getByRole('button', { name: '确认重命名', exact: true }).click()
  await expect(page.getByRole('heading', { name: '保存后的名称', exact: true })).toBeVisible()
  await selectAction(page, '收藏')
  await expect(page.getByText('已收藏', { exact: true })).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.deck-card .row-menu-trigger')).toBeFocused()
  await selectAction(page, '归档')
  await expect(page.getByRole('status').filter({ hasText: '已归档。' })).toBeVisible()
  await selectAction(page, '取消归档')
  await expect(page.getByRole('status').filter({ hasText: '已取消归档。' })).toBeVisible()
  expect(f.patches.map((p) => p.etag)).toEqual(['"1"', '"2"', '"3"', '"4"'])
})

test('工作台菜单保存成功后刷新最近文稿，并向新的菜单节点返回焦点', async ({ page }) => {
  const f = await fixture(page)
  const dialog = await action(page, '重命名')
  await dialog.getByLabel('新名称').fill('工作台更新后的标题')
  await dialog.getByRole('button', { name: '确认重命名', exact: true }).click()
  await expect(page.getByRole('heading', { name: '工作台更新后的标题', exact: true })).toBeVisible()
  await expect(page.locator('.recent-grid .row-menu-trigger')).toBeFocused()
  expect(f.patches[0].etag).toBe('"1"')
})

test('草稿筛选下归档后文稿离开当前页，焦点返回搜索框', async ({ page }) => {
  await fixture(page)
  await navigate(page, '我的演示文稿')
  await page.getByRole('tab', { name: '草稿', exact: true }).click()
  await selectAction(page, '归档')
  await expect(page.getByText('暂无草稿文稿', { exact: true })).toBeVisible()
  await expect(page.getByLabel('搜索文稿')).toBeFocused()
})
for (const label of ['重命名', '收藏'])
  test(`${label}修订冲突先核对，用户确认后才带新ETag保存`, async ({ page }) => {
    const f = await fixture(page, { patchMode: 'conflict' })
    await navigate(page, '我的演示文稿')
    const dialog = page.getByRole('dialog', { name: label, exact: true })
    if (label === '重命名') {
      await action(page, label)
      await dialog.getByLabel('新名称').fill('本窗口意图')
      await dialog.getByRole('button', { name: '确认重命名', exact: true }).click()
    } else {
      await selectAction(page, label)
    }
    await expect(dialog.getByRole('button', { name: '核对当前状态', exact: true })).toBeEnabled()
    expect(f.patches).toHaveLength(1)
    await dialog.getByRole('button', { name: '核对当前状态', exact: true }).click()
    await expect(dialog.getByText('另一窗口标题', { exact: true })).toBeVisible()
    expect(f.patches).toHaveLength(1)
    await dialog.getByRole('button', { name: '确认基于当前状态保存', exact: true }).click()
    if (label === '重命名')
      await expect(page.getByRole('heading', { name: '本窗口意图', exact: true })).toBeVisible()
    else {
      await expect(page.getByText('已收藏', { exact: true })).toBeVisible()
      await expect(page.getByRole('heading', { name: '另一窗口标题', exact: true })).toBeVisible()
    }
    expect(f.patches.map((p) => p.etag)).toEqual(['"1"', '"2"'])
  })
for (const status of [503, 408, 429])
  test(`PATCH返回${status}时GET核对，不再次写入`, async ({ page }) => {
    const f = await fixture(page, { patchMode: 'unknown', unknownStatus: status })
    await navigate(page, '我的演示文稿')
    await selectAction(page, '收藏')
    const dialog = page.getByRole('dialog', { name: '收藏', exact: true })
    await dialog.getByRole('button', { name: '核对当前状态', exact: true }).click()
    await expect(page.getByText('已收藏', { exact: true })).toBeVisible()
    await expect(page.getByText('已核对，当前文稿已处于所选状态。', { exact: true })).toBeVisible()
    expect(f.patches).toHaveLength(1)
  })
test('只读权限禁止新建和元数据动作，退出清理待核对请求', async ({ page }) => {
  const f = await fixture(page, { denied: true })
  await navigate(page, '我的演示文稿')
  const createButton = page.getByRole('button', { name: '＋ 新建演示文稿', exact: true })
  await expect(createButton).toBeDisabled()
  await expect(createButton).toHaveAttribute('title', '需要创建文稿权限')
  await page.locator('.deck-card .row-menu-trigger').click()
  for (const name of ['重命名', '收藏', '归档'])
    await expect(page.getByRole('menuitem', { name, exact: true })).toBeDisabled()
  expect(f.creates).toHaveLength(0)
  expect(f.patches).toHaveLength(0)
  await page.evaluate(() =>
    sessionStorage.setItem(
      'aippt:0.5.1:document-rules.v1:00000000-0000-4000-8000-000000000099:aippt:deck-create:00000000-0000-4000-8000-000000000001',
      'private request'
    )
  )
  await page.getByRole('button', { name: '账号菜单', exact: true }).click()
  await page.getByRole('menuitem', { name: '退出登录', exact: true }).click()
  await expect(page.getByRole('button', { name: '使用组织账号登录', exact: true })).toBeVisible()
  expect(
    await page.evaluate(() =>
      sessionStorage.getItem(
        'aippt:0.5.1:document-rules.v1:00000000-0000-4000-8000-000000000099:aippt:deck-create:00000000-0000-4000-8000-000000000001'
      )
    )
  ).toBeNull()
})

test('新建菜单和文稿操作沿用桌面风格，四档布局与键盘焦点可用', async ({ page }, info) => {
  await fixture(page)
  await navigate(page, '我的演示文稿')
  for (const [width, height] of [
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
    [1440, 800],
  ]) {
    await page.setViewportSize({ width, height })
    const trigger = page.getByRole('button', { name: '＋ 新建演示文稿', exact: true })
    await trigger.click()
    const menu = page.getByRole('menu')
    await expect(menu.getByRole('menuitem')).toHaveCount(4)
    const menuRect = (await menu.boundingBox())!
    expect(menuRect.x).toBeGreaterThanOrEqual(0)
    expect(menuRect.y + menuRect.height).toBeLessThanOrEqual(height)
    await expect(page.locator('.el-dropdown__popper:visible')).toHaveCSS('opacity', '1')
    await page.screenshot({
      path: info.outputPath(`deck-create-menu-${width}x${height}.png`),
      animations: 'disabled',
    })
    await menu.getByRole('menuitem', { name: '使用模板', exact: true }).focus()
    await page.keyboard.press('Escape')
    await expect(trigger).toBeFocused()
    await expect(menu).toHaveCount(0)
    await trigger.press('Enter')
    await page.getByRole('menuitem', { name: '空白文稿', exact: true }).click()
    await expect(
      page
        .getByRole('dialog')
        .filter({ has: page.getByLabel('文稿名称') })
        .getByRole('heading', { name: '新建演示文稿', exact: true })
    ).toBeFocused()
    await page.getByLabel('文稿名称').fill('2026 年度经营复盘与增长计划')
    await page.screenshot({
      path: info.outputPath(`deck-create-${width}x${height}.png`),
      fullPage: true,
    })
    await page.keyboard.press('Escape')
    await expect(trigger).toBeFocused()
    const dialog = await action(page, '重命名')
    await dialog.getByLabel('新名称').fill('经营汇报 · 经核对后的名称')
    await page.screenshot({
      path: info.outputPath(`deck-rename-${width}x${height}.png`),
      fullPage: true,
    })
    const rect = await dialog.boundingBox()
    expect(rect!.x).toBeGreaterThanOrEqual(0)
    expect(rect!.x + rect!.width).toBeLessThanOrEqual(width)
    await page.keyboard.press('Escape')
    await expect(page.locator('.deck-card .row-menu-trigger')).toBeFocused()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
})
