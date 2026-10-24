import { expect, test, type Page } from '@playwright/test'
import { navigate } from './navigation'

const now = '2026-10-09T00:00:00Z'
const id = '00000000-0000-4000-8000-000000000001'
const deck = {
  id,
  ownerId: id,
  workspaceId: null,
  title: '接口返回的文稿',
  revision: 1,
  status: 'draft',
  currentVersionId: null,
  templateVersionId: null,
  favorite: false,
  updatedAt: now,
  trashedAt: null,
}
async function fixture(
  page: Page,
  mode: 'items' | 'empty' | 'denied' | 'failure',
  extraActions: string[] = []
) {
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    if (path === '/decks' && mode === 'failure') {
      await route.fulfill({
        status: 503,
        json: { code: 'UNAVAILABLE', message: '文稿服务暂不可用' },
      })
      return
    }
    const list = (items: unknown[]) => ({
      items,
      nextCursor: null,
      totalCount: null,
      snapshotAt: now,
    })
    const bodies: Record<string, unknown> = {
      '/me': {
        user: { id, displayName: '工作台测试用户' },
        csrfToken: 'test-csrf',
        personalActions: mode === 'denied' ? [] : ['deck.read', ...extraActions],
        platformActions: [],
        session: {
          createdAt: now,
          idleExpiresAt: now,
          absoluteExpiresAt: now,
          authorizationRevision: 1,
          identityCheckedAt: now,
        },
      },
      '/workspaces': list([]),
      '/decks': list(mode === 'items' ? [deck] : []),
      '/templates': list([]),
    }
    await route.fulfill({
      status: bodies[path] ? 200 : 404,
      json: bodies[path] ?? { code: 'NOT_FOUND', message: '无夹具' },
    })
  })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '今天，想讲一个什么故事？' })).toBeVisible()
}
test('首页模板导入沿真实业务权限开放，不再把已接通入口写死禁用', async ({ page }) => {
  await fixture(page, 'items', ['template.read', 'template.create', 'asset.create', 'asset.owner'])
  const shortcut = page.getByRole('button', { name: /导入品牌模板/ })
  await expect(shortcut).toBeEnabled()
  await shortcut.click()
  await expect(page.getByRole('heading', { name: '模板与布局', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '＋ 导入模板', exact: true })).toBeEnabled()
})
test('P01桌面工作台默认入口、真实摘要与P10设计层级', async ({ page }, info) => {
  await fixture(page, 'items')
  await expect(page.getByRole('heading', { name: deck.title })).toBeVisible()
  await expect(page.getByRole('button', { name: '开始创作' })).toBeDisabled()
  await expect(page.getByText('季度经营分析', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('img', { name: '演示文稿设计示意，并非用户文稿' })).toBeVisible()
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({
    path: info.outputPath('workbench.png'),
    fullPage: true,
  })
  await navigate(page, '我的演示文稿')
  await expect(page.getByLabel('搜索文稿')).toBeVisible()
  await expect(page.getByRole('navigation', { name: '文稿状态' })).toBeVisible()
  for (const name of ['回收站', '待处理'])
    await expect(
      page.getByRole('navigation', { name: '文稿状态' }).getByRole('button', { name, exact: true })
    ).toBeEnabled()
  await expect(
    page
      .getByRole('navigation', { name: '文稿状态' })
      .getByRole('button', { name: '已完成', exact: true })
  ).toBeEnabled()
  await expect(
    page.getByText('回收站保留正文、历史版本和正式导出；已完成表示当前保存已确认且生成资格已解除。')
  ).toBeVisible()
  await expect(page.getByRole('heading', { name: '文稿筛选与管理' })).toBeVisible()
  await page.getByRole('button', { name: '列表', exact: true }).click()
  await expect(page.locator('.deck-grid')).toHaveClass(/as-list/)
  await page.getByRole('button', { name: '卡片', exact: true }).click()
  await expect(page.getByText('总数待统计')).toBeVisible()
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({
    path: info.outputPath('library.png'),
    fullPage: true,
  })
  await navigate(page, '模板与布局')
  await expect(page.getByRole('heading', { name: '模板与布局', exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})
for (const mode of ['empty', 'denied', 'failure'] as const) {
  test(`工作台区分${mode}状态，不用示例替代资源`, async ({ page }) => {
    let deckReads = 0
    page.on('request', (request) => {
      if (new URL(request.url()).pathname === '/api/v1/decks') deckReads++
    })
    await fixture(page, mode)
    await expect(
      page.getByText(
        mode === 'empty'
          ? '还没有演示文稿'
          : mode === 'denied'
            ? '当前账号没有个人文稿读取权限。'
            : '文稿服务暂不可用，请刷新重试。',
        { exact: true }
      )
    ).toBeVisible()
    if (mode === 'denied') expect(deckReads).toBe(0)
  })
}

test('文稿目录翻页保留搜索，上页复用游标，修改筛选回到首页', async ({ page }) => {
  await fixture(page, 'empty')
  const requests: string[] = []
  await page.route('**/api/v1/decks?**', async (route) => {
    const url = new URL(route.request().url())
    requests.push(url.search)
    const second = url.searchParams.has('cursor')
    await route.fulfill({
      json: {
        items: [{ ...deck, title: second ? '第二页文稿' : '第一页文稿' }],
        nextCursor: second ? null : 'opaque-next',
        totalCount: null,
        snapshotAt: now,
      },
    })
  })
  await navigate(page, '我的演示文稿')
  await expect(page.getByRole('heading', { name: '第一页文稿' })).toBeVisible()
  await page.getByLabel('搜索文稿').fill('季度')
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  await expect(page.getByRole('heading', { name: '第一页文稿' })).toBeVisible()
  await page.getByRole('button', { name: '下一页', exact: true }).click()
  await expect(page.getByRole('heading', { name: '第二页文稿' })).toBeVisible()
  expect(new URLSearchParams(requests.at(-1)).get('q')).toBe('季度')
  expect(new URLSearchParams(requests.at(-1)).get('cursor')).toBe('opaque-next')
  await page.getByRole('button', { name: '上一页', exact: true }).click()
  await expect(page.getByRole('heading', { name: '第一页文稿' })).toBeVisible()
  expect(new URLSearchParams(requests.at(-1)).has('cursor')).toBe(false)
  await page.getByRole('combobox').selectOption('20')
  await expect(page.getByRole('heading', { name: '第一页文稿' })).toBeVisible()
  expect(new URLSearchParams(requests.at(-1)).get('limit')).toBe('20')
  expect(new URLSearchParams(requests.at(-1)).get('q')).toBe('季度')
})

// 宽屏按比例留白，内容继续增长；防止退回固定宽度或贴边铺满。
test('桌面内容按比例留白，页眉对齐且分页控件不折行', async ({ page }, info) => {
  await fixture(page, 'items')
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    for (const view of ['创作工作台', '我的演示文稿', '模板与布局', '我的知识库']) {
      await navigate(page, view)
      const layout = await page
        .locator('#workspace-content > section:visible')
        .evaluate((element) => {
          const bounds = element.getBoundingClientRect()
          const topbar = document.querySelector('.workspace-topbar')!
          return {
            left: bounds.left,
            right: bounds.right,
            padding: Number.parseFloat(getComputedStyle(element).paddingLeft),
            topbarHeight: topbar.getBoundingClientRect().height,
            topbarPadding: Number.parseFloat(getComputedStyle(topbar).paddingLeft),
          }
        })
      expect(layout.left).toBe(216)
      expect(layout.right).toBe(width)
      expect(layout.padding).toBeCloseTo((width - 216) * 0.05, 1)
      expect(layout.topbarPadding).toBe(layout.padding)
      expect(layout.topbarHeight).toBe(70)
      expect(
        await page
          .getByRole('heading', { level: 1 })
          .evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize))
      ).toBeGreaterThanOrEqual(29)
      expect(
        await page
          .locator('.sidebar-brand')
          .evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize))
      ).toBe(25)
      if (view === '创作工作台') {
        const hero = await page.locator('.creation-hero').boundingBox()
        expect(hero!.width).toBeCloseTo((width - 216) * 0.9, 0)
        await page.screenshot({
          path: info.outputPath('workbench-' + width + '.png'),
          fullPage: true,
        })
      }
      if (view === '我的演示文稿') {
        const pager = page.locator('.design-pager label')
        await expect(pager).toBeVisible()
        const dimensions = await pager.evaluate((element) => ({
          height: element.getBoundingClientRect().height,
          selectHeight: element.querySelector('select')!.getBoundingClientRect().height,
        }))
        expect(dimensions.height).toBe(dimensions.selectHeight)
        await page.screenshot({
          path: info.outputPath('library-' + width + '.png'),
          fullPage: true,
        })
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true
      )
    }
  }
})
