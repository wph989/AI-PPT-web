import { fixtureRecoveryKey, protocolResponse, unloadFixturePage } from './protocol-fixture'
import { createHash } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import { checkWorkspaceFrame, chooseSelectOption, navigate, selectPageSize } from './navigation'
import { draftFixture } from './page-draft-fixture'
import { checkDesktopDialog } from './desktop-dialog'

test.afterEach(unloadFixturePage)
;+(
  // 实际渲染和键盘切换同时覆盖共享基础组件边界，防止迁移后插槽正常但样式或焦点丢失。
  test('共享资源卡片和列表在三档桌面统一外观，键盘切换保留操作入口', async ({ page }, info) => {
    await fixture(page, 'items', ['knowledge.read'])
    for (const width of [1440, 1920, 2560]) {
      await page.setViewportSize({ width, height: 1000 })
      for (const view of ['我的演示文稿', '我的知识库']) {
        await navigate(page, view)
        if (view === '我的演示文稿') {
          const toggle = page.getByRole('group', { name: '文稿显示方式' })
          const cards = toggle.getByRole('button', { name: '卡片', exact: true })
          await cards.focus()
          await cards.press('Enter')
          await expect(cards).toHaveAttribute('aria-pressed', 'true')
          await expect(cards).toBeFocused()
          const card = page.locator('.resource-card').first()
          await expect(card).toBeVisible()
          const appearance = await card.evaluate((element) => {
            const style = getComputedStyle(element)
            const body = getComputedStyle(element.querySelector('.resource-card-body')!)
            const grid = getComputedStyle(element.parentElement!)
            return {
              border: style.borderLeftWidth,
              radius: style.borderRadius,
              padding: body.paddingLeft,
              gap: grid.gap,
            }
          })
          expect(appearance).toEqual({
            border: '1px',
            radius: '12px',
            padding: '14px',
            gap: '20px',
          })
          const list = toggle.getByRole('button', { name: '列表', exact: true })
          await list.focus()
          await list.press('Space')
          await expect(list).toHaveAttribute('aria-pressed', 'true')
          await expect(list).toBeFocused()
          const table = page.locator('.resource-table:visible').first()
          await expect(table.getByRole('row').filter({ hasText: deck.title })).toBeVisible()
          expect(await table.evaluate((element) => getComputedStyle(element).fontSize)).toBe('15px')
          await expect(page.locator('.cursor-pager')).toBeVisible()
        } else {
          const rail = page.getByRole('complementary', { name: '知识库', exact: true })
          await expect(rail).toBeVisible()
          await expect(rail.getByRole('button', { name: /年度经营知识库/ }).first()).toBeVisible()
          await expect(page.getByRole('heading', { name: '年度经营知识库' })).toBeVisible()
          await expect(page.locator('.cursor-pager')).toBeVisible()
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
          true
        )
        if (view === '我的知识库') {
          await page.evaluate(() => window.scrollTo(0, 0))
          await page.screenshot({
            path: info.outputPath(`foundations-knowledge-list-${width}.png`),
            fullPage: true,
          })
        }
      }
    }
  })
)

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
  extraActions: string[] = [],
  sourceMode?: 'unknown' | 'committed' | 'conflict' | 'rejected'
) {
  const { workspace } = draftFixture()
  workspace.deck.title = deck.title
  workspace.activeTaskIds = []
  workspace.writeControl.mode = 'editable'
  workspace.writeControl.generationTaskId = null
  const creates: { key: string; body: unknown }[] = []
  const policies: { key: string; etag: string; body: unknown }[] = []
  const messages: Record<string, unknown>[] = []
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname.replace('/api/v1', '')
    if (path === '/decks' && mode === 'failure') {
      await route.fulfill(
        protocolResponse({
          status: 503,
          json: { code: 'UNAVAILABLE', message: '文稿服务暂不可用' },
        })
      )
      return
    }
    const list = (items: unknown[]) => ({
      items,
      nextCursor: null,
      totalCount: null,
      snapshotAt: now,
    })
    const knowledgeId = '00000000-0000-4000-8000-000000000021'
    const sourceId = '00000000-0000-4000-8000-000000000022'
    const sourceVersionId = '00000000-0000-4000-8000-000000000023'
    if (path === '/decks' && request.method() === 'POST') {
      const body = request.postDataJSON() as { title?: string }
      creates.push({ key: request.headers()['idempotency-key'], body })
      workspace.deck.title = body.title ?? deck.title
      await route.fulfill(
        protocolResponse({
          status: 201,
          json: {
            deck: { ...deck, title: body.title ?? deck.title },
            initializationTaskId: null,
          },
        })
      )
      return
    }
    if (path === `/decks/${id}/source-policies` && request.method() === 'POST') {
      policies.push({
        key: request.headers()['idempotency-key'],
        etag: request.headers()['if-match'],
        body: request.postDataJSON(),
      })
      if (sourceMode === 'rejected' && policies.length === 1)
        return route.fulfill(
          protocolResponse({
            status: 422,
            json: {
              code: 'SOURCE_VERSION_SELECTION_INVALID',
              message: '所选资料已停用，请重新选择',
            },
          })
        )
      if (sourceMode === 'conflict' && policies.length === 1) {
        workspace.sourcePolicy = {
          ...workspace.sourcePolicy,
          revision: 2,
          policy: { ...workspace.sourcePolicy.policy, mode: 'mixed', webSearch: true },
        }
        return route.fulfill(
          protocolResponse({
            status: 412,
            json: { code: 'REVISION_CONFLICT', message: '来源范围已被另一窗口修改' },
          })
        )
      }
      if (sourceMode === 'unknown' && policies.length === 1)
        return route.fulfill(
          protocolResponse({
            status: 503,
            json: { code: 'UNAVAILABLE', message: '来源保存结果尚未确认' },
          })
        )
      workspace.sourcePolicy = {
        ...workspace.sourcePolicy,
        revision: workspace.sourcePolicy.revision + 1,
        policy: request.postDataJSON(),
      }
      if (sourceMode === 'committed' && policies.length === 1)
        return route.fulfill(
          protocolResponse({ status: 503, json: { message: '来源已保存但回执丢失' } })
        )
      return route.fulfill(protocolResponse({ status: 201, json: workspace.sourcePolicy }))
    }
    if (path === `/decks/${id}/messages` && request.method() === 'POST') {
      messages.push(request.postDataJSON())
      return route.fulfill(
        protocolResponse({
          status: 503,
          json: { code: 'UNAVAILABLE', message: '消息结果待核对' },
        })
      )
    }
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
      [`/decks/${id}`]: deck,
      [`/decks/${id}/workspace`]: workspace,
      [`/decks/${id}/cover`]: workspace.documentModel,
      [`/decks/${id}/versions`]: list([]),
      [`/decks/${id}/exports`]: list([]),
      [`/decks/${id}/messages`]: list([]),
      [`/decks/${id}/proposals`]: list([]),
      [`/decks/${id}/source-policy`]: workspace.sourcePolicy,
      '/knowledge-bases': list(
        extraActions.includes('knowledge.read')
          ? [
              {
                id: knowledgeId,
                name: '年度经营知识库',
                description: '工作台测试资料',
                ownerId: id,
                workspaceId: null,
                visibility: 'private',
                revision: 1,
                documentCount: 1,
              },
            ]
          : []
      ),
      [`/knowledge-bases/${knowledgeId}/documents`]: list(
        extraActions.includes('knowledge.read')
          ? [
              {
                id: sourceId,
                knowledgeBaseId: knowledgeId,
                title: '年度经营资料',
                revision: 1,
                status: 'available',
                currentVersionId: sourceVersionId,
                indexGeneration: 0,
                activeTaskId: null,
                enabled: true,
                assetName: '年度经营资料.md',
                pendingVersionId: null,
                permissionVersion: 1,
                deletionRevision: 0,
                excerptPolicy: null,
                cleanupTaskId: null,
              },
            ]
          : []
      ),
      [`/source-documents/${sourceId}/versions`]: list(
        extraActions.includes('knowledge.read')
          ? [
              {
                id: sourceVersionId,
                sourceId,
                version: 1,
                assetId: '00000000-0000-4000-8000-000000000024',
                assetName: '年度经营资料.md',
                state: 'ready',
                active: true,
                taskId: null,
                createdAt: now,
                parserSnapshot: null,
                parseArtifactAssetId: null,
                chunkerVersion: 'test',
                chunkConfigVersion: 1,
                manifestHash: 'a'.repeat(64),
                failure: null,
              },
            ]
          : []
      ),
    }
    await route.fulfill(
      protocolResponse({
        status: bodies[path] ? 200 : 404,
        json: bodies[path] ?? { code: 'NOT_FOUND', message: '无夹具' },
      })
    )
  })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '创建演示文稿' })).toBeVisible()
  return { creates, policies, messages }
}
test('首页资料模态窗口内可用鼠标和键盘切换每页条数', async ({ page }, info) => {
  await fixture(page, 'empty', [
    'knowledge.read',
    'source.read',
    'source.manage',
    'asset.read',
    'asset.create',
    'asset.owner',
  ])
  const knowledgeId = '00000000-0000-4000-8000-000000000021'
  const queries: URLSearchParams[] = []
  await page.route(`**/api/v1/knowledge-bases/${knowledgeId}/documents**`, async (route) => {
    queries.push(new URL(route.request().url()).searchParams)
    await route.fallback()
  })
  await page.getByRole('button', { name: '挂接资料', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '添加资料或知识库', exact: true })
  await chooseSelectOption(page, dialog, '知识库', '年度经营知识库')
  await dialog.getByRole('button', { name: '上传与管理资料', exact: true }).click()
  const pager = dialog.locator('.cursor-pager:has(#sourcedocuments-page-size)')
  const select = pager.getByRole('combobox', { name: '每页条数', exact: true })
  await expect(select).toBeEnabled()
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    for (const size of [20, 50]) {
      await select.click()
      const option = page.getByRole('option', { name: `${size} 条`, exact: true })
      await expect(option).toBeInViewport({ ratio: 1 })
      if (size === 50) {
        await page.screenshot({
          path: info.outputPath(`source-page-size-${width}.png`),
          animations: 'disabled',
        })
      }
      await option.click()
      await expect.poll(() => queries.at(-1)?.get('limit')).toBe(String(size))
      expect(queries.at(-1)?.has('cursor')).toBe(false)
      await expect(select).toContainText(`${size} 条`)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  await select.focus()
  await select.press('ArrowDown')
  const selectedOpt = page.getByRole('option', { name: '50 条', exact: true })
  await expect(selectedOpt).toBeFocused()
  await selectedOpt.press('ArrowUp')
  const nextOpt = page.getByRole('option', { name: '20 条', exact: true })
  await expect(nextOpt).toBeFocused()
  await nextOpt.press('Enter')
  await expect.poll(() => queries.at(-1)?.get('limit')).toBe('20')
  await expect(select).toContainText('20 条')
  await dialog.getByRole('button', { name: '完成选择', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('button', { name: '挂接资料', exact: true })).toBeFocused()
})

test('资料管理弹窗按桌面宽度展开并完整呈现操作列', async ({ page }, info) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await fixture(page, 'empty', [
    'knowledge.read',
    'source.read',
    'source.manage',
    'asset.read',
    'asset.create',
    'asset.owner',
  ])
  await page.getByRole('button', { name: '挂接资料', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '添加资料或知识库', exact: true })
  await chooseSelectOption(page, dialog, '知识库', '年度经营知识库')
  await dialog.getByRole('button', { name: '上传与管理资料', exact: true }).click()
  const rename = dialog.getByRole('button', { name: '重命名', exact: true })
  await expect(rename).toBeAttached()
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    await expect.poll(async () => (await dialog.boundingBox())?.width).toBe(width - 100)
    const geometry = await dialog
      .getByRole('table')
      .locator('..')
      .evaluate((el) => ({ clientWidth: el.clientWidth, scrollWidth: el.scrollWidth }))
    expect(geometry.scrollWidth).toBeLessThanOrEqual(geometry.clientWidth)
    await expect(rename).toBeInViewport({ ratio: 1 })
    await page.screenshot({
      path: info.outputPath(`source-management-width-${width}.png`),
      animations: 'disabled',
    })
  }
  expect(errors).toEqual([])
})

test('资料管理弹窗滚动时固定标题不被页签覆盖', async ({ page }, info) => {
  await fixture(page, 'empty', [
    'knowledge.read',
    'source.read',
    'source.manage',
    'asset.read',
    'asset.create',
    'asset.owner',
  ])
  const knowledgeId = '00000000-0000-4000-8000-000000000021'
  await page.route(`**/api/v1/knowledge-bases/${knowledgeId}/documents**`, (route) =>
    route.fulfill(
      protocolResponse({
        json: {
          items: Array.from({ length: 10 }, (_, index) => ({
            id: `00000000-0000-4000-8000-${String(index + 100).padStart(12, '0')}`,
            knowledgeBaseId: knowledgeId,
            title: `经营资料 ${index + 1}`,
            revision: 1,
            status: 'available',
            currentVersionId: `00000000-0000-4000-8000-${String(index + 200).padStart(12, '0')}`,
            indexGeneration: 0,
            activeTaskId: null,
            enabled: true,
            assetName: `经营资料-${index + 1}.md`,
            pendingVersionId: null,
            permissionVersion: 1,
            deletionRevision: 0,
            excerptPolicy: null,
            cleanupTaskId: null,
          })),
          nextCursor: null,
          totalCount: 10,
          snapshotAt: now,
        },
      })
    )
  )
  await page.getByRole('button', { name: '挂接资料', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '添加资料或知识库', exact: true })
  await chooseSelectOption(page, dialog, '知识库', '年度经营知识库')
  await dialog.getByRole('button', { name: '上传与管理资料', exact: true }).click()
  await expect(dialog.getByRole('button', { name: '重命名', exact: true })).toHaveCount(10)
  for (const [width, height] of [
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
    [1440, 800],
  ]) {
    await page.setViewportSize({ width, height })
    await dialog.evaluate(async (el) => {
      const title = el.querySelector('#source-selection-title')!
      const tabs = el.querySelector('[role="tablist"]')!
      // 把页签滚到固定标题的位置，验证真实层叠命中，避免仅靠截图发现遮挡。
      el.scrollTop += tabs.getBoundingClientRect().top - title.getBoundingClientRect().top
      await new Promise((resolve) => requestAnimationFrame(resolve))
    })
    const titleRect = await dialog.locator('#source-selection-title').boundingBox()
    const tabsRect = await dialog.locator('[role="tablist"]').boundingBox()
    expect(tabsRect!.y).toBeLessThanOrEqual(titleRect!.y + titleRect!.height / 2)
    expect(tabsRect!.y + tabsRect!.height).toBeGreaterThan(titleRect!.y + titleRect!.height / 2)
    await expect
      .poll(() =>
        dialog.locator('#source-selection-title').evaluate((el) => {
          const rect = el.getBoundingClientRect()
          const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
          return hit === el || el.contains(hit)
        })
      )
      .toBe(true)
    await expect(dialog.getByRole('button', { name: '完成选择', exact: true })).toBeInViewport({
      ratio: 1,
    })
    await page.screenshot({
      path: info.outputPath(`source-management-sticky-title-${width}x${height}.png`),
      animations: 'disabled',
    })
  }
  await dialog.getByRole('button', { name: '完成选择', exact: true }).click()
  await expect(page.getByRole('button', { name: '挂接资料', exact: true })).toBeFocused()
})

test('创作工作台与新建文稿表单随界面语言切换', async ({ page }) => {
  await fixture(page, 'empty', ['deck.create'])
  const language = page.locator('#application-language')

  await language.selectOption('en-US')
  await expect(page.getByRole('heading', { name: 'Create a new presentation' })).toBeVisible()
  await expect(page.getByLabel('Presentation topic')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Blank presentation' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Import PPTX' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Recent presentations' })).toBeVisible()
  await page.getByRole('button', { name: 'Blank presentation' }).click()
  const dialog = page.getByRole('dialog', { name: 'New presentation' })
  await expect(dialog.getByLabel('Presentation name')).toBeVisible()
  await expect(dialog.getByPlaceholder('Enter a presentation title')).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Create and open' })).toBeVisible()

  await language.selectOption('zh-CN')
  await expect(page.getByRole('heading', { name: '新建演示文稿' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
})

test('工作台切换页面与新建窗口返回主题输入并保留草稿', async ({ page }, info) => {
  const f = await fixture(page, 'empty', ['deck.create'])
  const topic = page.getByLabel('演示主题', { exact: true })
  await topic.fill('全局入口应保留的主题')
  await page.getByRole('button', { name: '空白文稿', exact: true }).click()
  await expect(page.getByRole('dialog').getByLabel('文稿名称')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  for (const target of ['模板库', '知识库']) {
    await navigate(page, target)
    await navigate(page, '工作台')
    await expect(topic).toBeVisible()
    await expect(topic).toHaveValue('全局入口应保留的主题')
  }
  await topic.focus()
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`workbench-ai-global-${width}.png`) })
  }
  expect(f.creates).toHaveLength(0)
})

test('首页品牌模板直接打开居中导入窗口，关闭返回入口并保留主题', async ({ page }, info) => {
  await fixture(page, 'items', ['template.read', 'template.create', 'asset.create', 'asset.owner'])
  const shortcut = page.getByRole('button', { name: /导入品牌模板/ })
  await expect(shortcut).toBeEnabled()
  await page.getByLabel('演示主题').fill('保留的创作主题')
  await shortcut.click()
  const dialog = page.getByRole('dialog', { name: '导入模板', exact: true })
  await checkDesktopDialog(page, dialog, info, 'workbench-brand-import')
  await page.keyboard.press('Escape')
  await expect(dialog).not.toBeVisible()
  await expect(shortcut).toBeFocused()
  await expect(page.getByLabel('演示主题')).toHaveValue('保留的创作主题')
  await shortcut.click()
  await dialog.getByRole('button', { name: '关闭', exact: true }).click()
  await expect(shortcut).toBeFocused()
})

for (const mode of ['unknown', 'committed', 'conflict', 'rejected'] as const) {
  test(`首页来源${mode}后保留文稿，恢复不会重复建稿或自动覆盖新设置`, async ({ page }) => {
    const f = await fixture(
      page,
      'items',
      [
        'knowledge.read',
        'source.read',
        'asset.read',
        'deck.create',
        'deck.edit',
        'authoring.read',
        'authoring.write',
        'ai.use',
        'task.read',
      ],
      mode
    )
    await page.getByRole('button', { name: /^挂接资料/ }).click()
    const dialog = page.getByRole('dialog', { name: '添加资料或知识库', exact: true })
    await chooseSelectOption(page, dialog, '知识库', '年度经营知识库')
    await dialog.getByLabel('使用整个知识库：年度经营知识库').check()
    await dialog.getByRole('button', { name: '完成选择', exact: true }).click()
    await page.getByLabel('演示主题').fill('可恢复的知识创作')
    await page.getByRole('button', { name: '开始创作', exact: true }).click()
    await expect(page.getByRole('alert')).toBeVisible()
    expect(f.creates).toHaveLength(1)
    expect(f.policies).toHaveLength(1)
    await page.reload()
    await expect(page.getByLabel('演示主题')).toBeDisabled()
    if (mode === 'conflict') {
      await page.getByRole('button', { name: '确认资料并继续', exact: true }).click()
      await expect(page.getByText(/当前范围：0 个知识库、0 个资料版本；允许联网来源/)).toBeVisible()
      expect(f.policies).toHaveLength(1)
      await page.getByRole('button', { name: '确认资料并继续', exact: true }).click()
      await expect.poll(() => f.policies.length).toBe(2)
      expect(f.policies[1].etag).toBe('"2"')
      expect(f.policies[1].key).not.toBe(f.policies[0].key)
    } else if (mode === 'rejected') {
      await page.getByRole('button', { name: /^挂接资料/ }).click()
      await dialog.getByRole('button', { name: '移除知识库', exact: true }).click()
      await dialog.getByRole('button', { name: '完成选择', exact: true }).click()
      await page.getByRole('button', { name: '核对上次创作', exact: true }).click()
      expect(f.policies).toHaveLength(1)
    } else if (mode === 'unknown') {
      await page.getByRole('button', { name: '核对上次创作', exact: true }).click()
      await expect.poll(() => f.policies.length).toBe(2)
      expect(f.policies[1]).toEqual(f.policies[0])
    } else {
      await page.getByRole('button', { name: '核对上次创作', exact: true }).click()
    }
    await expect(page.getByRole('heading', { name: '可恢复的知识创作' })).toBeVisible({
      timeout: 30000,
    })
    expect(f.creates).toHaveLength(1)
    expect(f.messages).toHaveLength(0)
    if (mode === 'committed') expect(f.policies).toHaveLength(1)
  })
}

test('首页资料读取失败可重试，没有编辑权限时不创建带资料文稿', async ({ page }) => {
  const f = await fixture(page, 'items', [
    'knowledge.read',
    'source.read',
    'asset.read',
    'deck.create',
    'authoring.read',
    'authoring.write',
    'ai.use',
    'task.read',
  ])
  let reads = 0
  await page.route('**/api/v1/knowledge-bases?**', async (route) => {
    if (++reads === 1)
      return route.fulfill(
        protocolResponse({
          status: 503,
          json: { code: 'UNAVAILABLE', message: '知识库暂不可用' },
        })
      )
    await route.fallback()
  })
  await page.getByRole('button', { name: /^挂接资料/ }).click()
  const dialog = page.getByRole('dialog', { name: '添加资料或知识库', exact: true })
  await expect(dialog.getByRole('alert')).toContainText('知识库暂不可用')
  await dialog.getByRole('button', { name: '刷新知识库', exact: true }).click()
  await chooseSelectOption(page, dialog, '知识库', '年度经营知识库')
  await dialog.getByLabel('使用整个知识库：年度经营知识库').check()
  await dialog.getByRole('button', { name: '完成选择', exact: true }).click()
  await page.getByLabel('演示主题').fill('无编辑权限的主题')
  await expect(page.getByRole('button', { name: '开始创作', exact: true })).toBeDisabled()
  expect(f.creates).toHaveLength(0)
  await page.getByRole('button', { name: /^挂接资料/ }).click()
  await dialog.getByRole('button', { name: '移除知识库', exact: true }).click()
  await dialog.getByRole('button', { name: '完成选择', exact: true }).click()
  await expect(page.getByRole('button', { name: '开始创作', exact: true })).toBeEnabled()
})

test('首页资料及整库范围随主题保存，刷新保留选择，发送时使用确切原件', async ({ page }, info) => {
  const f = await fixture(page, 'items', [
    'knowledge.read',
    'source.read',
    'asset.read',
    'deck.create',
    'deck.edit',
    'authoring.read',
    'authoring.write',
    'ai.use',
    'task.read',
  ])
  const add = page.getByRole('button', { name: /^挂接资料/ })
  await expect(add).toBeEnabled()
  await add.click()
  const dialog = page.getByRole('dialog', { name: '添加资料或知识库', exact: true })
  await expect(dialog).toBeVisible()
  await chooseSelectOption(page, dialog, '知识库', '年度经营知识库')
  await dialog.getByLabel('使用整个知识库：年度经营知识库').check()
  await dialog.getByRole('button', { name: '选择原件版本', exact: true }).click()
  await dialog.getByRole('button', { name: '附加此版本', exact: true }).click()
  await expect(dialog.getByRole('button', { name: '移除附件', exact: true })).toBeVisible()
  await checkDesktopDialog(page, dialog, info, 'workbench-source-selection')
  await dialog.getByRole('button', { name: '完成选择', exact: true }).click()
  await expect(add).toBeFocused()
  await expect(add).toHaveAttribute('aria-label', /已选 2/)
  await page.getByLabel('演示主题').fill('年度经营复盘')
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    await page.screenshot({ path: info.outputPath(`workbench-selected-sources-${width}.png`) })
  }
  await page.reload()
  await expect(add).toHaveAttribute('aria-label', /已选 2/)
  await expect(page.getByLabel('演示主题')).toHaveValue('年度经营复盘')
  await page.getByRole('button', { name: '开始创作', exact: true }).click()
  await expect(page.getByRole('heading', { name: '年度经营复盘' })).toBeVisible({ timeout: 30000 })
  const saved = await page.evaluate(
    (key) => JSON.parse(sessionStorage.getItem(key)!),
    fixtureRecoveryKey(`aippt:conversation:${id}:${id}`)
  )
  expect(saved.attachments).toHaveLength(1)
  expect(f.policies).toHaveLength(1)
  expect(f.policies[0].etag).toBe('"1"')
  expect(f.policies[0].body).toMatchObject({
    knowledgeBaseIds: ['00000000-0000-4000-8000-000000000021'],
    sourceVersionIds: ['00000000-0000-4000-8000-000000000023'],
    webSearch: false,
    imageSearch: false,
  })
  expect(f.messages).toHaveLength(0)
  await page.getByRole('button', { name: '发送消息', exact: true }).click()
  await expect.poll(() => f.messages.length).toBe(1)
  expect(f.messages[0].attachmentIds).toEqual(['00000000-0000-4000-8000-000000000024'])
})

test('退出清理工作台主题与资料选择，重新进入不恢复上个账号草稿', async ({ page }) => {
  await fixture(page, 'items', ['knowledge.read', 'source.read', 'asset.read'])
  await page.getByLabel('演示主题').fill('退出前的私有主题')
  await page.getByRole('button', { name: /^挂接资料/ }).click()
  const picker = page.getByRole('dialog', { name: '添加资料或知识库', exact: true })
  await chooseSelectOption(page, picker, '知识库', '年度经营知识库')
  await picker.getByLabel('使用整个知识库：年度经营知识库').check()
  await picker.getByRole('button', { name: '完成选择', exact: true }).click()
  await expect
    .poll(() =>
      page.evaluate(
        (key) => sessionStorage.getItem(key),
        fixtureRecoveryKey(`aippt:workbench-draft:${id}`)
      )
    )
    .not.toBeNull()
  await page.route('**/api/v1/auth/logout', (route) =>
    route.fulfill(protocolResponse({ json: { localSessionRevoked: true, endSessionUrl: null } }))
  )
  await page.getByRole('button', { name: '账号菜单', exact: true }).click()
  await page.getByRole('menuitem', { name: '退出登录', exact: true }).click()
  await expect
    .poll(() =>
      page.evaluate(
        (key) => sessionStorage.getItem(key),
        fixtureRecoveryKey(`aippt:workbench-draft:${id}`)
      )
    )
    .toBeNull()
  await page.reload()
  await expect(page.getByLabel('演示主题')).toHaveValue('')
  await expect(page.getByRole('button', { name: /^挂接资料/ })).not.toContainText('已选')
})

test('首页空库新建、上传未知后刷新恢复、解析后选择版本可完整交接', async ({
  page,
  baseURL,
}, info) => {
  const f = await fixture(page, 'items', [
    'knowledge.read',
    'knowledge.create',
    'source.read',
    'source.manage',
    'asset.read',
    'asset.create',
    'asset.owner',
    'deck.create',
    'deck.edit',
    'authoring.read',
    'authoring.write',
    'ai.use',
    'task.read',
  ])
  const kb = '00000000-0000-4000-8000-000000000021'
  const asset = '00000000-0000-4000-8000-000000000024'
  const source = '00000000-0000-4000-8000-000000000022'
  const original = Buffer.from('# 年度经营\n收入100万元。')
  let created = false,
    completed = false,
    registered = false,
    uploadCreates = 0
  const registrations: { key: string; body: unknown }[] = []
  const list = (items: unknown[]) => ({
    items,
    nextCursor: null,
    totalCount: items.length,
    snapshotAt: now,
  })
  const knowledge = {
    id: kb,
    name: '年度经营知识库',
    ownerId: id,
    workspaceId: null,
    visibility: 'private',
    revision: 1,
    documentCount: registered ? 1 : 0,
  }
  await page.route('**/workbench-part', async (route) => {
    expect(route.request().postDataBuffer()).toEqual(original)
    await route.fulfill(
      protocolResponse({
        status: 200,
        headers: { etag: '"part"', 'access-control-expose-headers': 'etag' },
      })
    )
  })
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname.replace('/api/v1', '')
    if (path === '/knowledge-bases') {
      if (req.method() === 'POST') {
        expect(req.postDataJSON()).toEqual({
          name: knowledge.name,
          visibility: 'private',
          workspaceId: null,
        })
        expect(req.headers()['idempotency-key']).toBeTruthy()
        created = true
        return route.fulfill(protocolResponse({ status: 201, json: knowledge }))
      }
      return route.fulfill(protocolResponse({ json: list(created ? [knowledge] : []) }))
    }
    if (path === '/uploads' || path === `/uploads/${asset}`) {
      if (req.method() === 'POST') uploadCreates++
      return route.fulfill(
        protocolResponse({
          json: {
            id: asset,
            purpose: 'source',
            status: completed ? 'ready' : 'uploading',
            expiresAt: now,
            revision: completed ? 2 : 1,
            taskId: asset,
            failure: null,
            configVersion: 1,
            pagePreview: null,
            assetId: completed ? asset : null,
            actualSha256: completed ? createHash('sha256').update(original).digest('hex') : null,
            parts: completed
              ? []
              : [
                  {
                    partNumber: 1,
                    offsetBytes: 0,
                    lengthBytes: original.length,
                    url: `${baseURL}/workbench-part`,
                  },
                ],
          },
        })
      )
    }
    if (path === `/uploads/${asset}/completion`) {
      completed = true
      return route.fulfill(
        protocolResponse({
          status: 202,
          json: {
            requestId: asset,
            resourceId: asset,
            taskId: asset,
            statusUrl: `/api/v1/uploads/${asset}`,
            resourceUrl: `/api/v1/assets/${asset}`,
          },
        })
      )
    }
    if (path === `/knowledge-bases/${kb}/documents`) {
      if (req.method() === 'POST') {
        registrations.push({ key: req.headers()['idempotency-key'], body: req.postDataJSON() })
        if (registrations.length === 1)
          return route.fulfill(
            protocolResponse({ status: 503, json: { message: '资料登记结果待核对' } })
          )
        expect(registrations[1]).toEqual(registrations[0])
        registered = true
        return route.fulfill(
          protocolResponse({
            status: 202,
            json: {
              requestId: source,
              resourceId: source,
              taskId: source,
              statusUrl: `/api/v1/source-documents/${source}`,
              resourceUrl: `/api/v1/source-documents/${source}`,
            },
          })
        )
      }
      if (!registered) return route.fulfill(protocolResponse({ json: list([]) }))
    }
    await route.fallback()
  })
  const add = page.getByRole('button', { name: /^挂接资料/ })
  await add.click()
  const picker = page.getByRole('dialog', { name: '添加资料或知识库', exact: true })
  await expect(picker.getByText('还没有可选择的个人知识库', { exact: false })).toBeVisible()
  const create = picker.getByRole('button', { name: '新建个人知识库', exact: true })
  await create.click()
  const editor = page.getByRole('dialog', { name: '新建知识库', exact: true })
  await editor.getByLabel('知识库名称', { exact: true }).fill(knowledge.name)
  await checkDesktopDialog(page, editor, info, 'workbench-create-knowledge')
  await editor.getByRole('button', { name: '创建知识库', exact: true }).click()
  await expect(editor).not.toBeVisible()
  await expect(create).toBeFocused()
  await chooseSelectOption(page, picker, '知识库', '年度经营知识库')
  await picker.getByRole('button', { name: '上传与管理资料', exact: true }).click()
  const panel = picker.getByRole('region', { name: '年度经营知识库 · 资料', exact: true })
  await expect(panel.getByRole('button', { name: '返回知识库', exact: true })).toBeEnabled()
  await picker.getByRole('button', { name: '完成选择', exact: true }).click()
  await add.click()
  await expect.poll(async () => Math.round((await picker.boundingBox())!.width)).toBe(1100)
  await chooseSelectOption(page, picker, '知识库', '年度经营知识库')
  await picker.getByRole('button', { name: '上传与管理资料', exact: true }).click()
  await panel.getByRole('button', { name: '＋ 添加文档', exact: true }).click()
  const uploader = page.getByRole('dialog', { name: '添加文档', exact: true })
  await uploader.getByLabel('原件文件', { exact: true }).setInputFiles({
    name: '年度经营资料.md',
    mimeType: 'text/markdown',
    buffer: original,
  })
  await checkDesktopDialog(page, uploader, info, 'workbench-upload-source')
  await uploader.getByRole('button', { name: '上传资料', exact: true }).click()
  await expect(uploader.getByText('资料登记结果待核对', { exact: true })).toBeVisible()
  await uploader.getByRole('button', { name: '关闭上传', exact: true }).click()
  await expect(panel.getByRole('button', { name: '返回知识库', exact: true })).toBeDisabled()
  await expect(picker.getByRole('button', { name: '完成选择', exact: true })).toBeDisabled()
  await expect(picker.getByLabel('知识库', { exact: true })).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(picker).toBeVisible()
  await page.reload()
  await add.click()
  await chooseSelectOption(page, picker, '知识库', '年度经营知识库')
  await picker.getByRole('button', { name: '上传与管理资料', exact: true }).click()
  const resumedUploader = page.getByRole('dialog', { name: '添加文档', exact: true })
  await expect(resumedUploader.getByText('已恢复原件与原请求，请核对上次请求继续。')).toBeVisible()
  await resumedUploader.getByRole('button', { name: '核对上次请求', exact: true }).click()
  await expect(resumedUploader).toBeHidden()
  await expect(picker.getByRole('button', { name: '完成选择', exact: true })).toBeEnabled()
  expect(uploadCreates).toBe(1)
  expect(registrations).toHaveLength(2)
  await panel.getByRole('button', { name: '返回知识库', exact: true }).click()
  await picker.getByRole('button', { name: '选择原件版本', exact: true }).click()
  await picker.getByRole('button', { name: '附加此版本', exact: true }).click()
  await picker.getByRole('button', { name: '完成选择', exact: true }).click()
  await page.getByLabel('演示主题').fill('基于新上传原件创作')
  await page.getByRole('button', { name: '开始创作', exact: true }).click()
  await expect(page.getByRole('heading', { name: '基于新上传原件创作' })).toBeVisible({
    timeout: 30000,
  })
  expect(f.policies).toHaveLength(1)
  expect(f.messages).toHaveLength(0)
})

test('工作台新建与历史弹窗保留模态和焦点返回', async ({ page }, info) => {
  await fixture(page, 'items', [
    'deck.create',
    'deck.manage',
    'deck.copy',
    'deck.delete',
    'task.read',
    'export.read',
  ])
  await navigate(page, '工作台')
  const create = page.getByRole('button', { name: '空白文稿', exact: true })
  const importPptx = page.getByRole('button', { name: '导入 PPTX', exact: true })
  await create.focus()
  await page.keyboard.press('Tab')
  await expect(importPptx).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(create).toBeFocused()
  await page.keyboard.press('Enter')
  await checkDesktopDialog(page, page.getByRole('dialog'), info, 'workbench-create')
  await page.keyboard.press('Escape')
  await expect(create).toBeFocused()
  await navigate(page, '工作台')
  const summary = page.locator('.deck-grid .row-menu-trigger')
  await summary.click()
  await page.getByRole('menuitem', { name: '重命名', exact: true }).focus()
  await page.keyboard.press('Escape')
  await expect(summary).toBeFocused()
  await expect(page.getByRole('menu')).toHaveCount(0)
  await summary.click()
  await page.getByRole('heading', { name: '最近文稿' }).click()
  await expect(page.getByRole('menu')).toHaveCount(0)
  for (const name of ['重命名', '历史版本', '复制', '移入回收站', '导出历史']) {
    await summary.click()
    await page.getByRole('menuitem', { name, exact: true }).click()
    const dialog = page.getByRole('dialog', { name, exact: true })
    await expect(dialog.getByRole('button', { name: '关闭', exact: true })).toBeEnabled()
    await checkDesktopDialog(page, dialog, info, `workbench-${name}`)
    await page.keyboard.press('Escape')
    await expect(dialog).not.toBeVisible()
    await expect(summary).toBeFocused()
  }
})

test('首页最近文稿可失败重试，支持搜索和清空', async ({ page }, info) => {
  await fixture(page, 'failure')
  await page.route('**/api/v1/decks?**', (route) =>
    route.fulfill(
      protocolResponse({
        json: {
          items: new URL(route.request().url()).searchParams.has('q') ? [] : [deck],
          nextCursor: null,
          totalCount: 1,
          snapshotAt: now,
        },
      })
    )
  )
  await page.getByRole('button', { name: '重新读取文稿', exact: true }).click()
  await expect(page.getByRole('heading', { name: deck.title })).toBeVisible()
  await page.getByLabel('搜索文稿').fill('不存在的名称')
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  await expect(page.getByText('没有匹配的演示文稿', { exact: true })).toBeVisible()
  const input = page.getByRole('textbox', { name: '搜索文稿' })
  await expect(page.getByRole('heading', { name: '我的文稿', level: 1 })).toBeVisible()
  await expect(page.getByText('共 1 份', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '创建文稿', exact: true })).toHaveAttribute(
    'aria-expanded',
    'false'
  )
  await page.screenshot({ path: info.outputPath('workbench-no-match.png') })
  await page.getByRole('button', { name: '查看全部文稿' }).press('Enter')
  await expect(input).toBeFocused()
  await expect(input).toHaveValue('')
  await expect(page.getByRole('heading', { name: deck.title })).toBeVisible()
  await input.fill('季度计划'.repeat(50))
  const search = page.getByRole('search')
  const clear = search.getByRole('button', { name: '清空输入' })
  const submit = search.getByRole('button', { name: '搜索', exact: true })
  await input.press('Tab')
  await expect(clear).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(submit).toBeFocused()
  const clearBounds = (await clear.boundingBox())!
  expect(clearBounds.x + clearBounds.width).toBeLessThan((await submit.boundingBox())!.x)
  await input.press('Enter')
  await expect(page.getByText('没有匹配的演示文稿', { exact: true })).toBeVisible()
  await input.press('Escape')
  await expect(input).toBeFocused()
  await expect(input).toHaveValue('')
  await expect(page.getByRole('heading', { name: deck.title })).toBeVisible()
})

test('工作台加载状态、主题输入及模板入口清楚可达', async ({ page }, info) => {
  await fixture(page, 'empty')
  let release!: () => void
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/v1/decks?**', async (route) => {
    await pending
    await route.fulfill(
      protocolResponse({ json: { items: [], nextCursor: null, totalCount: 0, snapshotAt: now } })
    )
  })
  await page.reload()
  await expect(page.getByText('正在读取文稿…', { exact: true })).toBeVisible()
  await page.screenshot({ path: info.outputPath('workbench-loading.png'), fullPage: true })
  release()
  await expect(page.getByText('还没有演示文稿', { exact: true })).toBeVisible()
  await page.getByLabel('演示主题').fill('季度经营复盘与下阶段计划')
  await expect(page.getByLabel('演示主题')).toHaveValue('季度经营复盘与下阶段计划')
  await expect(page.getByRole('button', { name: '挂接资料', exact: true })).toBeDisabled()
  await expect(page.getByText('选择资料需要知识库与文档读取权限。', { exact: false })).toBeVisible()
  await expect(page.getByRole('button', { name: /导入品牌模板/ })).toHaveCount(0)
  await page.getByRole('button', { name: /浏览模板/ }).click()
  await expect(page.getByRole('heading', { name: '模板与布局', exact: true })).toBeVisible()
  await navigate(page, '工作台')
  await expect(page.getByRole('button', { name: /^挂接资料/ })).toBeDisabled()
})
test('P01桌面工作台默认入口、真实摘要与P10状态筛选', async ({ page }, info) => {
  await fixture(page, 'items')
  await expect(page.getByRole('heading', { name: deck.title })).toBeVisible()
  await expect(page.getByRole('button', { name: '开始创作' })).toBeDisabled()
  await expect(page.getByText('季度经营分析', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('textbox', { name: '演示主题' })).toBeVisible()
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({
    path: info.outputPath('workbench.png'),
    fullPage: true,
  })
  await expect(page.getByLabel('搜索文稿')).toBeVisible()
  const statusSelect = page.getByLabel('按状态筛选文稿', { exact: true })
  await expect(statusSelect).toBeEnabled()
  await statusSelect.focus()
  await statusSelect.press('ArrowDown')
  for (const name of ['回收站', '待处理', '已完成'])
    await expect(page.getByRole('option', { name, exact: true }).first()).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '列表', exact: true }).click()
  await expect(page.locator('.deck-table')).toBeVisible()
  await page.getByRole('button', { name: '卡片', exact: true }).click()
  await expect(page.locator('.cursor-pager')).toContainText('第 1 页 · 本页 1 项')
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({
    path: info.outputPath('library.png'),
    fullPage: true,
  })
  await navigate(page, '模板与布局')
  await expect(page.getByRole('heading', { name: '模板与布局', exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})
test('最近文稿封面支持键盘打开，未授权时保持禁用', async ({ page }) => {
  await fixture(page, 'items')
  const cover = page.getByRole('button', { name: `打开文稿：${deck.title}`, exact: true })
  await expect(cover).toBeDisabled()
  await fixture(page, 'items', ['authoring.read'])
  const { workspace } = draftFixture()
  workspace.deck.title = deck.title
  await page.route(`**/api/v1/decks/${id}/workspace`, (route) =>
    route.fulfill(protocolResponse({ json: workspace }))
  )
  await page.route(`**/api/v1/decks/${id}/messages?*`, (route) =>
    route.fulfill(
      protocolResponse({
        json: { items: [], nextCursor: null, totalCount: 0, snapshotAt: now },
      })
    )
  )
  await cover.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: deck.title })).toBeVisible()
  await expect(page.getByRole('button', { name: '返回工作台', exact: true })).toBeVisible()
  await navigate(page, '创作工作台')
  const title = page.getByRole('button', { name: deck.title, exact: true })
  await title.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: deck.title })).toBeVisible()
})

test('P01三张真实封面、长标题与菜单在三档桌面不重叠', async ({ page }, info) => {
  await fixture(page, 'items', [
    'authoring.read',
    'authoring.write',
    'ai.use',
    'deck.create',
    'deck.edit',
    'deck.manage',
    'knowledge.read',
    'source.read',
    'asset.read',
    'task.read',
  ])
  const cards = [
    deck,
    {
      ...deck,
      id: '00000000-0000-4000-8000-000000000011',
      title: '年度品牌增长策略与市场机会分析'.repeat(8),
    },
    {
      ...deck,
      id: '00000000-0000-4000-8000-000000000012',
      title: '产品发布与团队行动计划',
      favorite: true,
    },
  ]
  await page.route('**/api/v1/decks?**', (route) =>
    route.fulfill(
      protocolResponse({ json: { items: cards, totalCount: 3, nextCursor: null, snapshotAt: now } })
    )
  )
  await page.route('**/api/v1/decks/*/cover', (route) => {
    const current = cards.find((card) => route.request().url().includes(card.id))!
    const { workspace, envelope } = draftFixture()
    workspace.deck = { ...workspace.deck, ...current, status: 'draft' }
    workspace.documentModel.deckId = current.id
    workspace.documentModel.pages = [envelope.draft.semanticPage]
    workspace.documentModel.slideOrder = [envelope.draft.semanticPage.slideId]
    return route.fulfill(protocolResponse({ json: workspace.documentModel }))
  })
  await page.reload()
  await expect(page.locator('.deck-grid .proposal-canvas')).toHaveCount(3)
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    await page.evaluate(() => window.scrollTo(0, 0))
    await expect(page.locator('.cover-page-count')).toHaveText(['1 页', '1 页', '1 页'])
    await page.screenshot({
      path: info.outputPath(`workbench-complete-${width}.png`),
      fullPage: true,
      animations: 'disabled',
    })
    await page.locator('.deck-grid .row-menu-trigger').nth(1).click()
    await expect(page.getByRole('menu')).toHaveCount(1)
    await page.locator('.deck-grid .row-menu-trigger').nth(2).click()
    await expect(page.getByRole('menu', { name: `文稿操作：${cards[2].title}` })).toBeVisible()
    await expect(page.getByRole('menu')).toHaveCount(1)
    const menu = page.getByRole('menu')
    const bounds = (await menu.boundingBox())!
    expect(bounds.x).toBeGreaterThanOrEqual(0)
    expect(bounds.x + bounds.width).toBeLessThan(width)
    expect(bounds.y).toBeGreaterThanOrEqual(54)
    await page.screenshot({ path: info.outputPath(`workbench-menu-${width}.png`), fullPage: true })
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
})
test('所有文稿卡片显示实际封面，不同比例完整呈现，失败可重试且回收站只读', async ({
  page,
}, info) => {
  await fixture(page, 'items', ['authoring.read', 'deck.manage'])
  const cards = [
    { ...deck, title: '季度经营汇报', status: 'draft' },
    {
      ...deck,
      id: '00000000-0000-4000-8000-000000000011',
      title: '已归档的项目复盘',
      status: 'archived',
    },
    {
      ...deck,
      id: '00000000-0000-4000-8000-000000000012',
      title: '竖版产品介绍',
      status: 'completed',
    },
    {
      ...deck,
      id: '00000000-0000-4000-8000-000000000013',
      title: '回收站里的原文稿',
      status: 'trashed',
      trashedAt: now,
    },
  ]
  const models = cards.map((card, index) => {
    const { workspace, envelope } = draftFixture()
    const model = workspace.documentModel
    model.deckId = card.id
    model.pageSize =
      index === 1
        ? { width: 720, height: 540 }
        : index === 2
          ? { width: 540, height: 720 }
          : { width: 720, height: 405 }
    model.pages = [envelope.draft.semanticPage]
    model.slideOrder = [envelope.draft.semanticPage.slideId]
    // 内容放在页面下角，防止仅看顶端图形而漏掉封面被裁切的问题。
    model.pages[0].elements[0].geometry = {
      ...model.pages[0].elements[0].geometry,
      x: model.pageSize.width - 190,
      y: model.pageSize.height - 90,
    }
    return model
  })
  let failedCover = true
  await page.route('**/api/v1/decks?**', (route) => {
    const status = new URL(route.request().url()).searchParams.get('status')
    const items = status === 'trashed' ? [cards[3]] : cards.slice(0, 3)
    return route.fulfill(
      protocolResponse({
        json: { items, totalCount: items.length, nextCursor: null, snapshotAt: now },
      })
    )
  })
  await page.route('**/api/v1/decks/*/cover', (route) => {
    const index = cards.findIndex((card) => route.request().url().includes(card.id))
    if (index === 0 && failedCover)
      return route.fulfill(protocolResponse({ status: 503, json: { message: '封面暂时无法读取' } }))
    return route.fulfill(protocolResponse({ json: models[index] }))
  })
  await page.reload()
  await navigate(page, '我的演示文稿')
  const first = page.locator(`.deck-card[data-deck-id="${cards[0].id}"]`)
  await expect(first.getByText('封面暂时无法读取')).toBeVisible()
  failedCover = false
  await first.getByRole('button', { name: '重试封面', exact: true }).focus()
  await page.keyboard.press('Enter')
  await expect(page).not.toHaveURL(/#\/authoring/)
  await expect(page.locator('.deck-card .proposal-canvas')).toHaveCount(3)
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    for (const card of cards.slice(0, 3)) {
      const cover = page.locator(`.deck-card[data-deck-id="${card.id}"] .recent-cover`)
      const bounds = (await cover.boundingBox())!
      const canvas = (await cover.locator('.proposal-canvas').boundingBox())!
      expect(canvas.x).toBeGreaterThanOrEqual(bounds.x - 1)
      expect(canvas.y).toBeGreaterThanOrEqual(bounds.y - 1)
      expect(canvas.x + canvas.width).toBeLessThanOrEqual(bounds.x + bounds.width + 2)
      expect(canvas.y + canvas.height).toBeLessThanOrEqual(bounds.y + bounds.height + 2)
    }
    await page.screenshot({ path: info.outputPath(`library-covers-${width}.png`), fullPage: true })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  await chooseSelectOption(page, page, '按状态筛选文稿', '回收站')
  const trash = page.locator('.deck-card')
  await expect(trash.locator('.proposal-canvas')).toBeVisible()
  await expect(trash.getByRole('button', { name: '打开文稿', exact: true })).toHaveCount(0)
  await expect(trash.getByRole('button', { name: '恢复', exact: true })).toBeEnabled()
  await expect(trash.locator('.cover-open')).toHaveCount(0)
  await page.screenshot({
    path: info.outputPath('trash-cover-2560.png'),
    fullPage: true,
    animations: 'disabled',
  })
})

for (const mode of ['empty', 'denied', 'failure'] as const) {
  test(`工作台区分${mode}状态，不用示例替代资源`, async ({ page }, info) => {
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
            : '文稿服务暂不可用',
        { exact: true }
      )
    ).toBeVisible()
    if (mode === 'denied') expect(deckReads).toBe(0)
    await page.screenshot({ path: info.outputPath(`workbench-${mode}.png`), fullPage: true })
  })
}

test('工作台长异常弹窗内部滚动，关闭入口持续可见且不放宽未知结果保护', async ({ page }, info) => {
  await fixture(page, 'items', ['deck.manage'])
  await page.route(`**/api/v1/decks/${id}`, (route) =>
    route.fulfill(
      protocolResponse({
        status: 503,
        json: { code: 'UNAVAILABLE', message: '文稿暂不可用，请稍后核对。'.repeat(160) },
      })
    )
  )
  await page.locator('.deck-grid .row-menu-trigger').click()
  await page.getByRole('menuitem', { name: '重命名', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '重命名', exact: true })
  await expect(dialog.getByRole('alert')).toBeVisible()
  await expect(dialog.getByLabel('新名称')).toBeDisabled()
  await checkDesktopDialog(page, dialog, info, 'workbench-long-error')
  await dialog.evaluate((node) => {
    node.scrollTop = node.scrollHeight
  })
  await expect(dialog.getByRole('button', { name: '关闭', exact: true })).toBeInViewport()
  await expect(dialog.getByRole('button', { name: '核对当前状态', exact: true })).toBeInViewport()
  await page.screenshot({ path: info.outputPath('workbench-long-error-bottom.png') })
  await dialog.getByRole('button', { name: '关闭', exact: true }).click()
  await expect(page.locator('.deck-grid .row-menu-trigger')).toBeFocused()
})

test('文稿目录翻页保留搜索，上页复用游标，修改筛选回到首页', async ({ page }) => {
  await fixture(page, 'empty')
  const requests: string[] = []
  await page.route('**/api/v1/decks?**', async (route) => {
    const url = new URL(route.request().url())
    requests.push(url.search)
    const second = url.searchParams.has('cursor')
    await route.fulfill(
      protocolResponse({
        json: {
          items: [{ ...deck, title: second ? '第二页文稿' : '第一页文稿' }],
          nextCursor: second ? null : 'opaque-next',
          totalCount: null,
          snapshotAt: now,
        },
      })
    )
  })
  await page.reload()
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
  await selectPageSize(page, '20')
  await expect(page.getByRole('heading', { name: '第一页文稿' })).toBeVisible()
  expect(new URLSearchParams(requests.at(-1)).get('limit')).toBe('20')
  expect(new URLSearchParams(requests.at(-1)).get('q')).toBe('季度')
})

test('桌面内容按比例留白，顶栏对齐且分页控件不折行', async ({ page }, info) => {
  await fixture(page, 'items', [
    'template.read',
    'template.create',
    'knowledge.read',
    'knowledge.create',
    'source.read',
    'asset.read',
    'asset.create',
    'asset.owner',
    'deck.create',
    'authoring.read',
    'authoring.write',
    'ai.use',
    'task.read',
    'export.read',
  ])
  for (const [width, height] of [
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
    [1440, 800],
  ]) {
    await page.setViewportSize({ width, height })
    for (const view of ['工作台', '模板与布局', '我的知识库']) {
      await navigate(page, view)
      await checkWorkspaceFrame(page)
      if (view === '工作台') {
        const composer = (await page.locator('.creation-composer-card').boundingBox())!
        const manual = page.getByRole('region', { name: '直接编辑', exact: true })
        const column = (await manual.boundingBox())!
        const recent = (await page.getByRole('heading', { name: '最近文稿' }).boundingBox())!
        expect(column.y).toBeGreaterThan(composer.y + composer.height)
        expect(Math.abs(column.x - composer.x)).toBeLessThanOrEqual(2)
        expect(Math.abs(column.width - composer.width)).toBeLessThanOrEqual(2)
        expect(composer.width).toBeGreaterThanOrEqual(720)
        await expect(manual.getByRole('button', { name: '空白文稿', exact: true })).toBeVisible()
        await expect(manual.getByRole('button', { name: '导入 PPTX', exact: true })).toBeVisible()
        expect(recent.y).toBeLessThan(height * 0.78)
        const input = (await page.locator('#deck-search').boundingBox())!
        const search = (await page
          .locator('.deck-search')
          .getByRole('button', { name: '搜索', exact: true })
          .boundingBox())!
        expect(Math.abs(input.y + input.height / 2 - search.y - search.height / 2)).toBeLessThan(2)
        const status = (await page.locator('.deck-status-select').boundingBox())!
        const field = (await page.locator('.deck-search .search-field').boundingBox())!
        expect(field.width).toBeGreaterThanOrEqual(280)
        expect(field.width).toBeLessThanOrEqual(320)
        expect(field.height).toBe(40)
        expect(field.x).toBeGreaterThan(recent.x + recent.width)
        expect(search.x).toBeGreaterThanOrEqual(input.x + input.width)
        expect(search.x + search.width).toBeLessThan(field.x + field.width)
        expect(status.height).toBe(field.height)
        expect(status.y).toBe(field.y)
        const pager = page.locator('.cursor-pager-actions')
        await expect(pager).toBeVisible()
        const dimensions = await pager.evaluate((element) => ({
          height: element.getBoundingClientRect().height,
          selectHeight: element.querySelector('[role="combobox"]')!.getBoundingClientRect().height,
        }))
        expect(dimensions.height).toBe(dimensions.selectHeight)
        await page.screenshot({
          path: info.outputPath(`workbench-${width}x${height}.png`),
          fullPage: true,
        })
      } else {
        const library = view === '模板与布局' ? 'templates' : 'knowledge'
        const field = page.getByRole('textbox', {
          name: library === 'templates' ? '搜索模板' : '搜索知识库',
          exact: true,
        })
        await expect(field).toBeVisible()
        await expect(field).toBeEnabled()
        const bounds = await field.locator('..').boundingBox()
        if (library === 'templates') {
          expect(bounds!.width).toBeGreaterThanOrEqual(280)
          expect(bounds!.width).toBeLessThanOrEqual(320)
          expect(bounds!.height).toBe(40)
          await expect(page.getByText('当前暂无可用模板。', { exact: true })).toBeVisible()
          await expect(page.locator('.template-browser [role="status"] svg').first()).toBeVisible()
        } else {
          expect(bounds!.width).toBeGreaterThanOrEqual(240)
          expect(bounds!.width).toBeLessThanOrEqual(288)
          expect(bounds!.height).toBeGreaterThanOrEqual(34)
        }
        await page.screenshot({
          path: info.outputPath(`${library}-${width}x${height}.png`),
          animations: 'disabled',
        })
      }
      const broken = await page.evaluate(() => ({
        images: Array.from(document.images)
          .filter((image) => image.complete && image.getClientRects().length && !image.naturalWidth)
          .map((image) => image.alt),
        links: Array.from(document.links)
          .filter(
            (link) =>
              link.getClientRects().length &&
              (!link.getAttribute('href')?.trim() || link.getAttribute('href') === '#')
          )
          .map((link) => link.textContent),
      }))
      expect(broken).toEqual({ images: [], links: [] })
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true
      )
    }
  }
})
