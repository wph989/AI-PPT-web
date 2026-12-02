import { protocolResponse } from './protocol-fixture'
import { expect, test, type Page } from '@playwright/test'
import { chooseSelectOption, navigate, selectPageSize } from './navigation'
import { draftFixture } from './page-draft-fixture'
import { checkDesktopDialog } from './desktop-dialog'

const { workspace, envelope } = draftFixture()
workspace.documentModel.pages = [envelope.draft.semanticPage]
workspace.documentModel.slideOrder = [envelope.draft.semanticPage.slideId]
workspace.activeTaskIds = []
workspace.writeControl.mode = 'editable'
workspace.writeControl.generationTaskId = null
const now = '2026-10-24T00:00:00Z'
const statuses = ['draft', 'generating', 'archived', 'trashed', 'needs_attention', 'completed']
const names = ['草稿', '生成中', '已归档', '回收站', '待处理', '已完成']
const decks = statuses.map((status, index) => ({
  ...workspace.deck,
  id: `00000000-0000-4000-8000-00000000001${index}`,
  title: `${names[index]} · 2026 年度经营复盘与跨区域增长计划（已核对的长标题）`,
  status,
  favorite: index === 0,
  trashedAt: status === 'trashed' ? now : null,
  purgeAfter: status === 'trashed' ? '2026-11-23T00:00:00Z' : null,
}))

async function fixture(page: Page, denied = false) {
  const requests: URL[] = []
  let mode: 'items' | 'empty' | 'failure' = 'items'
  const list = (items: unknown[]) => ({
    items,
    nextCursor: null,
    totalCount: items.length,
    snapshotAt: now,
  })
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url()),
      path = url.pathname.replace('/api/v1', '')
    let data: unknown,
      status = 200
    if (path === '/me')
      data = {
        user: { id: workspace.deck.ownerId, displayName: '文稿核验用户' },
        csrfToken: 'test',
        personalActions: denied
          ? []
          : [
              'deck.read',
              'deck.create',
              'deck.manage',
              'deck.copy',
              'deck.delete',
              'task.read',
              'export.read',
              'authoring.read',
            ],
        platformActions: [],
        session: {
          createdAt: now,
          idleExpiresAt: now,
          absoluteExpiresAt: now,
          authorizationRevision: 1,
          identityCheckedAt: now,
        },
      }
    else if (path === '/workspaces' || path === '/exports') data = list([])
    else if (path === '/decks') {
      requests.push(url)
      if (mode === 'failure') {
        status = 503
        data = { code: 'UNAVAILABLE', message: '文稿目录暂不可用' }
      } else {
        const statusFilter = url.searchParams.get('status'),
          query = url.searchParams.get('q')
        data = list(
          mode === 'empty'
            ? []
            : decks.filter(
                (deck) =>
                  (!statusFilter || deck.status === statusFilter) &&
                  (!query || deck.title.includes(query))
              )
        )
      }
    } else if (/^\/decks\/[^/]+\/cover$/.test(path)) {
      const deck = decks.find((item) => path.includes(item.id))!
      data = { ...workspace.documentModel, deckId: deck.id }
    } else if (/^\/decks\/[^/]+\/workspace$/.test(path)) {
      const deck = decks.find((item) => path.includes(item.id))!
      data = {
        ...workspace,
        deck,
        documentModel: { ...workspace.documentModel, deckId: deck.id },
      }
    } else if (/^\/decks\/[^/]+\/(exports|versions|messages|proposals)$/.test(path)) data = list([])
    else if (/^\/decks\/[^/]+$/.test(path)) data = decks.find((item) => path.endsWith(item.id))
    else {
      status = 404
      data = { code: 'NOT_FOUND', message: '未配置此资源' }
    }
    await route.fulfill(protocolResponse({ status, json: data }))
  })
  await page.goto('/')
  await navigate(page, '我的演示文稿')
  return {
    requests,
    setMode: (value: typeof mode) => {
      mode = value
    },
  }
}

test('P10六状态与标题搜索交集、清除筛选、三档卡片和列表对齐', async ({ page }, info) => {
  const f = await fixture(page)
  await expect(page.locator('.deck-card')).toHaveCount(6)
  for (const [index, name] of names.entries()) {
    await chooseSelectOption(page, page, '按状态筛选文稿', name)
    await expect(page.locator('.deck-card')).toHaveCount(1)
    expect(f.requests.at(-1)!.searchParams.get('status')).toBe(statuses[index])
    await expect(page.locator('.deck-card h3')).toHaveText(decks[index].title)
  }
  await page.getByLabel('搜索文稿').fill('不存在的标题')
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  await expect(page.getByText('没有匹配的演示文稿', { exact: true })).toBeVisible()
  expect(f.requests.at(-1)!.searchParams.get('status')).toBe('completed')
  expect(f.requests.at(-1)!.searchParams.get('q')).toBe('不存在的标题')
  await page.getByRole('button', { name: '清空筛选', exact: true }).click()
  await expect(page.locator('.deck-card')).toHaveCount(6)
  await expect(page.getByLabel('搜索文稿')).toHaveValue('')
  expect(f.requests.at(-1)!.searchParams.has('q')).toBe(false)
  expect(f.requests.at(-1)!.searchParams.has('status')).toBe(false)
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    for (const layout of ['卡片', '列表']) {
      const before = f.requests.length
      await page.getByRole('button', { name: layout, exact: true }).click()
      await expect(page.locator(layout === '列表' ? '.deck-table' : '.deck-grid')).toBeVisible()
      expect(f.requests).toHaveLength(before)
      if (layout === '卡片') {
        await expect(page.locator('.deck-cover-preview .proposal-slide').first()).toBeVisible()
        for (const card of await page.locator('.deck-card').all()) {
          const heading = (await card.locator('h3').boundingBox())!
          const menuBtn = (await card.locator('.row-menu-trigger').boundingBox())!
          expect(heading.x + heading.width).toBeLessThanOrEqual(menuBtn.x)
        }
      } else {
        for (const row of await page.locator('.deck-table tbody tr').all()) {
          const titleBox = (await row.locator('.deck-title').boundingBox())!
          const actions = (await row.locator('td:last-child > div').boundingBox())!
          expect(titleBox.x + titleBox.width).toBeLessThanOrEqual(actions.x + 1)
        }
      }
      await page.screenshot({ path: info.outputPath(`p10-${layout}-${width}.png`), fullPage: true })
      const summary = page.locator('.row-menu-trigger').last()
      await summary.scrollIntoViewIfNeeded()
      await summary.click()
      const menu = page.getByRole('menu')
      await expect(menu.getByRole('menuitem', { name: '移入回收站', exact: true })).toBeInViewport()
      await page.screenshot({ path: info.outputPath(`p10-menu-${layout}-${width}.png`) })
      await page.keyboard.press('Escape')
      await expect(summary).toBeFocused()
      await expect(page.getByRole('menu')).toHaveCount(0)
      await page.evaluate(() => window.scrollTo(0, 0))
    }
  }
})

test('P10标题和封面交接确切文稿，回收站直接恢复且待处理保持禁用', async ({ page }) => {
  await fixture(page)
  for (const index of [3, 4]) {
    const card = page.locator(`[data-deck-id="${decks[index].id}"]`)
    if (index === 3) {
      await expect(card.locator('h3')).toHaveText(decks[index].title)
      await expect(card.getByRole('button', { name: '恢复', exact: true })).toBeEnabled()
      await expect(card.getByRole('button', { name: '打开文稿', exact: true })).toHaveCount(0)
    } else {
      await expect(
        card.getByRole('button', { name: decks[index].title, exact: true })
      ).toBeDisabled()
    }
    const cover = card.getByRole('button', { name: `打开文稿：${decks[index].title}`, exact: true })
    if (index === 3) await expect(cover).toHaveCount(0)
    else await expect(cover).toBeDisabled()
  }
  for (const name of [decks[0].title, `打开文稿：${decks[0].title}`]) {
    const trigger = page.locator('.deck-card').first().getByRole('button', { name, exact: true })
    await trigger.focus()
    await page.keyboard.press('Enter')
    await expect(
      page.getByRole('heading', { level: 1, name: decks[0].title, exact: true })
    ).toBeVisible()
    await page.getByRole('button', { name: '返回工作台', exact: true }).click()
    await expect(
      page.getByRole('heading', { name: '开始创建新的演示文稿', exact: true })
    ).toBeVisible()
  }
})

test('P10下载记录独立于当前页，返回保留筛选和键盘焦点', async ({ page }) => {
  await fixture(page)
  await chooseSelectOption(page, page, '按状态筛选文稿', '回收站')
  const trigger = page.getByRole('button', { name: '下载记录', exact: true })
  await trigger.focus()
  await trigger.press('Enter')
  await expect(page.getByRole('heading', { name: '设置与后台', exact: true })).toBeVisible()
  await expect(page.getByText('还没有已发布的文件', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '查看我的文稿', exact: true }).click()
  await expect(page.getByRole('combobox', { name: '按状态筛选文稿', exact: true }))
    .toHaveValue('回收站')
    .catch(async () => {
      await expect(page.locator('#deck-status-filter')).toContainText('回收站')
    })
  await expect(trigger).toBeFocused()
  await trigger.click()
  await page.goBack()
  await expect(page.locator('.deck-status-select')).toContainText('回收站')
})

test('P10所有目录菜单模态逐项检查焦点和三档布局', async ({ page }, info) => {
  await fixture(page)
  await expect(page.locator('.deck-card')).toHaveCount(6)
  const card = page.locator('.deck-card').first(),
    summary = card.locator('.row-menu-trigger')
  for (const name of ['重命名', '取消收藏', '归档', '历史版本', '复制', '移入回收站', '导出历史']) {
    await summary.click()
    await page.getByRole('menuitem', { name, exact: true }).click()
    const dialog = page.getByRole('dialog', { name, exact: true })
    await expect(dialog.getByRole('button', { name: '关闭', exact: true })).toBeEnabled()
    await checkDesktopDialog(page, dialog, info, `p10-${name}`)
    await page.keyboard.press('Escape')
    await expect(summary).toBeFocused()
  }
  const archivedCard = page.locator(`[data-deck-id="${decks[2].id}"]`)
  for (const name of ['收藏', '取消归档']) {
    await archivedCard.locator('.row-menu-trigger').click()
    await page.getByRole('menuitem', { name, exact: true }).click()
    await checkDesktopDialog(
      page,
      page.getByRole('dialog', { name, exact: true }),
      info,
      `p10-${name}`
    )
    await page.keyboard.press('Escape')
    await expect(archivedCard.locator('.row-menu-trigger')).toBeFocused()
  }
  await chooseSelectOption(page, page, '按状态筛选文稿', '回收站')
  await expect(page.locator('.deck-card')).toHaveCount(1)
  await expect(page.getByText(/预计清理：/)).toBeVisible()
  for (const name of ['恢复', '永久删除']) {
    const trigger = name === '恢复' ? page.getByRole('button', { name, exact: true }) : summary
    await trigger.click()
    if (name !== '恢复') await page.getByRole('menuitem', { name, exact: true }).click()
    await checkDesktopDialog(
      page,
      page.getByRole('dialog', { name, exact: true }),
      info,
      `p10-${name}`
    )
    await page.keyboard.press('Escape')
    await expect(trigger).toBeFocused()
  }
})

test('P10游标失败重读保留页位置，每页10/20/50正确重置页码', async ({ page }) => {
  await fixture(page)
  let failNext = true
  const requests: URL[] = []
  await page.route('**/api/v1/decks?**', async (route) => {
    const url = new URL(route.request().url())
    requests.push(url)
    const second = url.searchParams.has('cursor')
    if (second && failNext) {
      failNext = false
      return route.fulfill(
        protocolResponse({
          status: 503,
          json: { code: 'UNAVAILABLE', message: '第二页读取失败' },
        })
      )
    }
    await route.fulfill(
      protocolResponse({
        json: {
          items: [{ ...decks[0], title: second ? '第二页' : '第一页' }],
          nextCursor: second ? null : 'authorized-next',
          totalCount: 21,
          snapshotAt: now,
        },
      })
    )
  })
  await page.getByRole('button', { name: '刷新文稿', exact: true }).click()
  await expect(page.getByRole('heading', { name: '第一页', exact: true })).toBeVisible()
  await expect(page.locator('.cursor-pager')).toContainText('第 1 页')
  await page.getByRole('button', { name: '下一页', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('第二页读取失败')
  await page.getByRole('button', { name: '重新读取文稿', exact: true }).click()
  await expect(page.getByRole('heading', { name: '第二页', exact: true })).toBeVisible()
  expect(requests.at(-1)!.searchParams.get('cursor')).toBe('authorized-next')
  await expect(page.locator('.cursor-pager')).toContainText('第 2 页')
  await page.getByRole('button', { name: '上一页', exact: true }).click()
  await expect(page.getByRole('heading', { name: '第一页', exact: true })).toBeVisible()
  for (const limit of ['20', '50', '10']) {
    await selectPageSize(page, limit)
    await expect(page.getByRole('heading', { name: '第一页', exact: true })).toBeVisible()
    expect(requests.at(-1)!.searchParams.get('limit')).toBe(limit)
    expect(requests.at(-1)!.searchParams.has('cursor')).toBe(false)
  }
})

test('P10加载、失败、无资源和筛选空态分别展示', async ({ page }, info) => {
  const f = await fixture(page)
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/v1/decks?**', async (route) => {
    await gate
    await route.fallback()
  })
  await page.getByRole('button', { name: '刷新文稿', exact: true }).click()
  await expect(page.getByText('正在读取文稿…', { exact: true })).toBeVisible()
  // 已有列表时原位提示正在读取，旧卡片留到新结果回来再替换。
  await expect(page.locator('.deck-card')).toHaveCount(6)
  await page.screenshot({ path: info.outputPath('p10-loading.png') })
  f.setMode('failure')
  release()
  await expect(page.getByRole('alert')).toContainText('文稿目录暂不可用')
  await page.screenshot({ path: info.outputPath('p10-failure.png') })
  f.setMode('empty')
  await page.getByRole('button', { name: '重新读取文稿', exact: true }).click()
  await expect(page.getByText('还没有演示文稿', { exact: true })).toBeVisible()
  await page.screenshot({ path: info.outputPath('p10-empty.png') })
  await chooseSelectOption(page, page, '按状态筛选文稿', '草稿')
  await expect(page.getByText('暂无草稿文稿', { exact: true })).toBeVisible()
})

test('P10无读取权限不请求文稿，不显示示例数据或开放下载记录', async ({ page }, info) => {
  const f = await fixture(page, true)
  await expect(page.getByText('当前账号没有个人文稿读取权限。', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '下载记录', exact: true })).toBeDisabled()
  await expect(page.locator('.deck-card')).toHaveCount(0)
  expect(f.requests).toHaveLength(0)
  await page.screenshot({ path: info.outputPath('p10-denied.png') })
})

test('P10撤权关闭私有弹层、丢弃迟到目录，恢复权限重新读取', async ({ page }) => {
  await fixture(page)
  await expect(page.locator('.deck-card')).toHaveCount(6)
  await page.locator('.deck-card').first().locator('.row-menu-trigger').click()
  await page.getByRole('menuitem', { name: '导出历史', exact: true }).click()
  // 通过现有会话状态模拟服务端重新核对后的授权变化，不增加产品调试入口。
  const setActions = async (actions: string[]) =>
    page.evaluate(async (value) => {
      const path = '/src/modules/identity/session.ts'
      const { useSession } = await import(path)
      useSession().me.personalActions = value
    }, actions)
  await setActions(['deck.read'])
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '下载记录', exact: true })).toBeDisabled()
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/v1/decks?**', async (route) => {
    await gate
    await route.fallback()
  })
  await page.getByRole('button', { name: '刷新文稿', exact: true }).click()
  await expect(page.getByText('正在读取文稿…', { exact: true })).toBeVisible()
  await setActions([])
  await expect(page.getByText('当前账号没有个人文稿读取权限。', { exact: true })).toBeVisible()
  release()
  await expect(page.locator('.deck-card')).toHaveCount(0)
  await setActions(['deck.read'])
  await expect(page.locator('.deck-card')).toHaveCount(6)
})
