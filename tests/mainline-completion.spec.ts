import { protocolResponse } from './protocol-fixture'
import { expect, test, type Page } from '@playwright/test'
import type { TemplateVersion } from '@aippt/protocol/types'
import { draftFixture, draftIds, draftNow } from './page-draft-fixture'
import { chooseSelectOption, navigate, openConversation } from './navigation'
import { checkDesktopDialog } from './desktop-dialog'

async function fixture(page: Page) {
  const f = draftFixture(),
    { workspace } = f
  workspace.documentModel.pages = [structuredClone(f.envelope.draft.semanticPage)]
  workspace.documentModel.slideOrder = [draftIds.slide]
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
  const team = { id: teamId, name: '品牌协作团队', revision: 1, actions: ['template.read'] }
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
          'template.read',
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
    else if (path === '/decks') {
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
  return { workspace, teamId, versionId, sends, reads, errors }
}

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
  await page.getByRole('tab', { name: '已完成', exact: true }).click()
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
  const trigger = page.getByRole('button', { name: '更换模板', exact: true })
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
  await expect(page.getByLabel('消息', { exact: true })).toHaveValue(new RegExp(f.versionId))
  await page.getByRole('button', { name: '发送消息', exact: true }).click()
  await expect(page.getByRole('button', { name: '核对上次消息', exact: true })).toBeEnabled()
  expect(f.sends[0].workspace).toBe(f.teamId)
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
  await navigate(page, '创作工作台')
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
