import { protocolResponse } from './protocol-fixture'
import { expect, test, type Page } from '@playwright/test'
import type { TemplateVersion } from '@aippt/protocol/types'
import { draftFixture, draftIds, draftNow } from './page-draft-fixture'
import { chooseSelectOption, navigate, openConversation } from './navigation'
import { checkDesktopDialog } from './desktop-dialog'

async function fixture(page: Page, withCitations = false) {
  const f = draftFixture(),
    { workspace } = f
  workspace.documentModel.pages = [structuredClone(f.envelope.draft.semanticPage)]
  workspace.documentModel.slideOrder = [draftIds.slide]
  if (withCitations) {
    const first = workspace.documentModel.pages[0]
    const second = structuredClone(first)
    second.slideId = '00000000-0000-4000-8000-000000000061'
    second.elements[0].elementId = '00000000-0000-4000-8000-000000000062'
    second.elementOrder = [second.elements[0].elementId]
    const binding = {
      bindingId: '00000000-0000-4000-8000-000000000063',
      sourceVersionId: '00000000-0000-4000-8000-000000000064',
      sourceChunkId: null,
      kind: 'citation' as const,
      status: 'verified' as const,
      locator: '财报第 3 页',
    }
    first.sourceBindings = [binding]
    first.elements[0].sourceBindings = [binding]
    workspace.documentModel.pages.push(second)
    workspace.documentModel.slideOrder = [second.slideId, first.slideId]
  }
  workspace.deck.status = 'completed'
  workspace.activeTaskIds = []
  workspace.writeControl = {
    mode: 'editable',
    controlEpoch: 0,
    generationTaskId: null,
    revision: 1,
  }
  const teamId = '00000000-0000-4000-8000-000000000051'
  const versionId = '00000000-0000-4000-8000-000000000052'
  const resources = [
    'template.read',
    'knowledge.read',
    'source.read',
    'asset.read',
    'source.search',
  ]
  const team = { id: teamId, name: '品牌协作团队', revision: 1, actions: resources }
  const libraryId = '00000000-0000-4000-8000-000000000053'
  const writes: Array<{ workspace?: string; body: Record<string, unknown> }> = []
  const version: TemplateVersion = {
    id: versionId,
    templateId: versionId,
    revision: 1,
    sourceAssetId: versionId,
    status: 'published',
    mapping: null,
    validationId: null,
    blockingIssueCount: 0,
    parserSnapshot: null,
    capabilityReport: null,
    contentSha256: null,
    fontManifestHash: null,
    mappingHash: null,
    generationReadiness: { state: 'ready', packageHash: 'a'.repeat(64), issues: [] },
  }
  const sends: Array<{ key: string; workspace?: string; body: Record<string, unknown> }> = []
  const list = (items: unknown[]) => ({
    items,
    nextCursor: null,
    totalCount: items.length,
    snapshotAt: draftNow,
  })
  const reads: string[] = []
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname.replace('/api/v1', '')
    if (req.method() === 'POST' && path.endsWith('/messages')) {
      sends.push({
        key: req.headers()['idempotency-key'],
        workspace: req.headers()['x-workspace-id'],
        body: req.postDataJSON(),
      })
      return route.fulfill(
        protocolResponse({
          status: 503,
          json: { code: 'UNAVAILABLE', message: '受理结果未确认' },
        })
      )
    }
    if (path.endsWith('/events'))
      return route.fulfill(protocolResponse({ contentType: 'text/event-stream', body: '' }))
    let data: unknown
    if (path === '/me')
      data = {
        user: { id: workspace.deck.ownerId, displayName: '主线回归用户' },
        csrfToken: 'test',
        personalActions: [
          'deck.read',
          'deck.edit',
          'authoring.read',
          'authoring.write',
          'ai.use',
          'task.read',
          'deck.create',
          ...resources,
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
    else if (path === '/workspaces') data = list([team])
    else if (path === `/workspaces/${teamId}`) data = team
    else if (path === '/knowledge-bases')
      data = list(
        req.headers()['x-workspace-id'] === teamId
          ? [
              {
                id: libraryId,
                name: '团队年报库',
                description: '年报',
                ownerId: workspace.deck.ownerId,
                workspaceId: teamId,
                visibility: 'workspace',
                revision: 1,
                documentCount: 1,
              },
            ]
          : []
      )
    else if (path === '/decks' && req.method() === 'POST') {
      const body = req.postDataJSON()
      writes.push({ workspace: req.headers()['x-workspace-id'], body })
      workspace.deck.templateVersionId = body.templateVersionId
      workspace.deck.title = body.title
      data = { deck: workspace.deck, initializationTaskId: null }
    } else if (path.endsWith('/source-policies') && req.method() === 'POST') {
      const body = req.postDataJSON()
      writes.push({ workspace: req.headers()['x-workspace-id'], body })
      workspace.sourcePolicy = { ...workspace.sourcePolicy, policy: body, version: 2, revision: 2 }
      data = workspace.sourcePolicy
    } else if (path === '/decks') {
      reads.push(url.searchParams.get('status') ?? '')
      data = list(
        !url.searchParams.get('status') || url.searchParams.get('status') === workspace.deck.status
          ? [workspace.deck]
          : []
      )
    } else if (path === `/decks/${draftIds.deck}/workspace`) data = workspace
    else if (path === `/decks/${draftIds.deck}/cover`) data = workspace.documentModel
    else if (path === `/decks/${draftIds.deck}`) data = workspace.deck
    else if (path === '/templates')
      data = list([
        {
          id: versionId,
          name: '发布品牌模板',
          revision: 1,
          status: 'published',
          publishedVersionId: versionId,
          ownerId: workspace.deck.ownerId,
          workspaceId: teamId,
          visibility: 'workspace',
        },
      ])
    else if (path === `/templates/${versionId}/versions`) data = list([version])
    else if (path.endsWith('/source-policy')) data = workspace.sourcePolicy
    else data = list([])
    return route.fulfill(protocolResponse({ json: data }))
  })
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  return { workspace, teamId, versionId, sends, reads, errors, writes, libraryId }
}

test('逐页引用沿文稿页序计数，共用引用不重复且缺引用页面可见', async ({ page }) => {
  await fixture(page, true)
  await navigate(page, '我的演示文稿')
  await openConversation(page)
  await page.getByRole('button', { name: /^溯源与引用/ }).click()
  const coverage = page.getByRole('complementary', { name: '逐页引用' })
  await expect(coverage.getByRole('button')).toHaveCount(2)
  await expect(coverage.getByRole('button').nth(0)).toContainText('未附引用')
  await expect(coverage.getByRole('button').nth(1)).toContainText('1 条引用')
  await expect(page.locator('.studio-sources-stage')).toContainText('引用数量不等于事实已核实')
})

test('工作台选择团队模板和整库，重开后以同一团队建稿并保存资料', async ({ page }) => {
  const f = await fixture(page)
  const topic = '2026 年度回顾'
  await page.getByLabel('演示主题').fill(topic)
  await page.getByRole('button', { name: '选择模板', exact: true }).click()
  const picker = page.getByRole('dialog', { name: '为新文稿选择模板' })
  await chooseSelectOption(page, picker, '模板范围', '品牌协作团队')
  await picker.getByRole('button', { name: '查看版本', exact: true }).click()
  await picker.getByRole('button', { name: '使用此版本', exact: true }).click()
  await page.getByRole('button', { name: /^挂接资料/ }).click()
  const source = page.getByRole('dialog', { name: '添加资料或知识库' })
  await chooseSelectOption(page, source, '知识库范围', '团队：品牌协作团队')
  await chooseSelectOption(page, source, '知识库', '团队年报库')
  await source.getByLabel('使用整个知识库：团队年报库').check()
  await source.getByRole('button', { name: '完成选择' }).click()
  await page.reload()
  await expect(page.getByText(/使用该团队的 AI 配置/)).toBeVisible()
  await page.getByRole('button', { name: '开始创作', exact: true }).click()
  await expect(page.getByLabel('消息', { exact: true })).toHaveValue(topic, { timeout: 20000 })
  expect(f.writes).toMatchObject([
    {
      workspace: f.teamId,
      body: { origin: 'template', templateVersionId: f.versionId, title: topic },
    },
    { workspace: f.teamId, body: { knowledgeBaseIds: [f.libraryId] } },
  ])
  expect(f.sends).toHaveLength(0)
  expect(f.errors).toEqual([])
})

test('真实正文封面经PPTist显示，页数及已完成筛选可用，三档布局无横向溢出', async ({
  page,
}, info) => {
  const f = await fixture(page)
  await expect(page.locator('.recent-cover .proposal-canvas')).toBeVisible()
  await expect(page.locator('.deck-card').first()).toContainText('1 页')
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    await page.locator('.recent-section').scrollIntoViewIfNeeded()
    await page.screenshot({ path: info.outputPath(`deck-cover-${width}.png`), fullPage: true })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  await navigate(page, '我的演示文稿')
  await chooseSelectOption(page, page, '按状态筛选文稿', '已完成')
  await expect(page.locator('.deck-card .proposal-canvas')).toBeVisible()
  expect(f.reads).toContain('completed')
  expect(f.errors).toEqual([])
})

test('团队换模板只填入整稿要求，发送未知后刷新仍保留确切版本、团队头和原请求', async ({
  page,
}, info) => {
  const f = await fixture(page)
  await navigate(page, '我的演示文稿')
  await openConversation(page)
  const input = page.getByLabel('消息', { exact: true })
  await input.fill('保留第三页的图表')
  await page.getByRole('button', { name: /^大纲与简报/ }).click()
  const trigger = page
    .locator('.studio-blueprint-stage')
    .getByRole('button', { name: '更换模板', exact: true })
  await expect(trigger).toBeEnabled()
  await trigger.click()
  await expect(page.getByRole('heading', { name: '选择文稿的新模板' })).toBeFocused()
  await chooseSelectOption(
    page,
    page.getByRole('dialog', { name: '选择文稿的新模板' }),
    '模板范围',
    '品牌协作团队'
  )
  await page.getByRole('button', { name: '查看版本', exact: true }).click()
  await checkDesktopDialog(
    page,
    page.getByRole('dialog', { name: '选择文稿的新模板' }),
    info,
    'template-change-modal'
  )
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    await page.screenshot({
      path: info.outputPath(`template-change-${width}.png`),
      fullPage: false,
    })
    const bounds = await page.getByRole('dialog', { name: '选择文稿的新模板' }).boundingBox()
    expect(bounds!.x).toBeGreaterThanOrEqual(0)
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width)
  }
  await page.getByRole('button', { name: '选择此版本换模板', exact: true }).click()
  await expect(page.getByRole('dialog', { name: '选择文稿的新模板' })).toHaveCount(0)
  await expect(trigger).toBeFocused()
  expect(f.sends).toHaveLength(0)
  await expect(input).toHaveValue('保留第三页的图表')
  await page.getByRole('button', { name: '发送消息', exact: true }).click()
  await expect(page.getByRole('button', { name: '核对上次消息', exact: true })).toBeEnabled()
  expect(f.sends[0].workspace).toBe(f.teamId)
  expect(f.sends[0].body.text).toContain(f.versionId)
  expect(f.sends[0].body.text).toContain('保留第三页的图表')
  expect(f.sends[0].body.target).toEqual({ scope: 'deck' })
  // 换模板要求随消息交给统一Agent判断，浏览器不再固定执行意图。
  expect(f.sends[0].body.intentHint).toBe('auto')
  await page.reload()
  await navigate(page, '我的演示文稿')
  await openConversation(page)
  await page.getByRole('button', { name: '核对上次消息', exact: true }).click()
  await expect.poll(() => f.sends.length).toBe(2)
  expect(f.sends[1]).toEqual(f.sends[0])
  expect(f.errors).toEqual([])
})

test('画布选页按页面身份发送，刷新核对保持原请求与单页范围', async ({ page }, info) => {
  const f = await fixture(page)
  await navigate(page, '我的演示文稿')
  await page
    .getByRole('button', { name: /^打开文稿：/ })
    .first()
    .click()
  await page.getByRole('button', { name: '仅当前页' }).click()
  const selected = page.getByRole('button', { name: '仅第 1 页' })
  await expect(selected).toHaveAttribute('aria-pressed', 'true')
  await page.getByLabel('消息', { exact: true }).fill('将标题改成季度回顾')
  for (const [width, height] of [
    [1440, 800],
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
  ]) {
    await page.setViewportSize({ width, height })
    await expect(selected).toBeInViewport()
    await expect(page.getByRole('button', { name: '发送消息', exact: true })).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`page-scope-${width}x${height}.png`) })
  }
  await page.getByRole('button', { name: '发送消息', exact: true }).click()
  await expect.poll(() => f.sends.length).toBe(1)
  expect(f.sends[0].body.target).toEqual({ scope: 'page', pageIds: [draftIds.slide] })
  await page.reload()
  await navigate(page, '我的演示文稿')
  await page
    .getByRole('button', { name: /^打开文稿：/ })
    .first()
    .click()
  await expect(selected).toBeDisabled()
  await page.getByRole('button', { name: '核对上次消息' }).click()
  await expect.poll(() => f.sends.length).toBe(2)
  expect(f.sends[1]).toEqual(f.sends[0])
  expect(f.errors).toEqual([])
})

test('封面读取期间撤权，迟到正文不能重新显示', async ({ page }) => {
  const f = await fixture(page)
  await navigate(page, '我的演示文稿')
  await expect(page.locator('.deck-card .proposal-canvas')).toBeVisible()
  let release!: () => void
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  let requested!: () => void
  const started = new Promise<void>((resolve) => {
    requested = resolve
  })
  await page.route(`**/api/v1/decks/${draftIds.deck}/cover`, async (route) => {
    requested()
    await pending
    await route.fulfill(protocolResponse({ json: f.workspace.documentModel }))
  })
  // 重新进入列表会重新挂载惰性封面；在响应未返回时撤权，覆盖实际浏览器迟到竞态。
  await navigate(page, '模板库')
  await navigate(page, '我的演示文稿')
  await started
  await page.evaluate(async () => {
    const { useSession } = await import('/src/modules/identity/session.ts')
    const session = useSession()
    session.me!.personalActions = session.me!.personalActions.filter(
      (action) => action !== 'deck.read'
    )
  })
  await expect(page.getByText('当前账号没有个人文稿读取权限。', { exact: true })).toBeVisible()
  const returned = page.waitForResponse((response) =>
    response.url().endsWith(`/decks/${draftIds.deck}/cover`)
  )
  release()
  await returned
  await page.evaluate(() => new Promise(requestAnimationFrame))
  await expect(page.locator('.deck-cover-preview .proposal-canvas')).toHaveCount(0)
  expect(f.errors).toEqual([])
})
