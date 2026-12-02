import { protocolResponse } from './protocol-fixture'
import { expect, test } from '@playwright/test'
import type { Citation } from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'
import { draftFixture, draftIds, draftNow } from './page-draft-fixture'
import { navigate, openConversation } from './navigation'

test('保留deck.read时撤销source.read清屏，迟到分页不能恢复引用；重新授权从首页读取', async ({
  page,
}, info) => {
  const { workspace } = draftFixture()
  workspace.activeTaskIds = []
  workspace.writeControl = { ...workspace.writeControl, mode: 'editable', generationTaskId: null }
  const actions = ['deck.read', 'authoring.read', 'source.read']
  const brief = {
    deckId: draftIds.deck,
    revision: 1,
    planVersion: 1,
    content: {
      topic: '经营汇报',
      audience: '管理层',
      goal: '核对来源',
      language: 'zh-CN',
      pageCount: 1,
      tone: '专业',
      constraints: [],
    },
  }
  const outline = {
    deckId: draftIds.deck,
    revision: 1,
    planVersion: 1,
    content: {
      pages: [
        { clientItemId: draftIds.slide, title: '经营概览', purpose: '说明指标与来源', points: [] },
      ],
    },
  }
  expect(publicValidator.check('BriefRevision', brief)).toEqual([])
  expect(publicValidator.check('OutlineRevision', outline)).toEqual([])
  const citation: Citation = {
    id: draftIds.shape,
    deckId: draftIds.deck,
    target: { scope: 'page', pageIds: [draftIds.slide] },
    claim: '收入105万元',
    sourceVersionId: null,
    location: '第1页',
    excerpt: null,
    status: 'valid',
    sourceChunkId: null,
    generation: null,
    excerptSha256: null,
    excerptRetained: false,
    deletionRevision: 0,
    retentionPolicyVersion: 1,
    sourceMetadata: { title: '当前经营资料引用', originUrl: null, publishedAt: null },
  }
  expect(publicValidator.check('Citation', citation)).toEqual([])
  const list = (items: unknown[]) => ({
    items,
    nextCursor: null,
    totalCount: null,
    snapshotAt: draftNow,
  })
  const queries: string[] = []
  let release = () => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url())
    const path = url.pathname.replace('/api/v1', '')
    if (path.endsWith('/citations')) {
      queries.push(url.search)
      if (url.searchParams.has('cursor')) await gate
      return route.fulfill(
        protocolResponse({ json: { ...list([citation]), nextCursor: 'page-2' } })
      )
    }
    if (path.endsWith('/events'))
      return route.fulfill(
        protocolResponse({ contentType: 'text/event-stream', body: ': fixture\n\n' })
      )
    if (path.endsWith('/brief')) return route.fulfill(protocolResponse({ json: brief }))
    if (path.endsWith('/outline')) return route.fulfill(protocolResponse({ json: outline }))
    const data =
      path === '/me'
        ? {
            user: { id: draftIds.deck, displayName: '引用核对用户' },
            csrfToken: 'test',
            personalActions: actions,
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
          ? list([])
          : path === '/decks'
            ? list([workspace.deck])
            : path.endsWith('/workspace')
              ? workspace
              : list([])
    return route.fulfill(protocolResponse({ json: data }))
  })
  await page.goto('/')
  await navigate(page, '我的演示文稿')
  await openConversation(page)
  await page.getByRole('tab', { name: '资料来源', exact: true }).click()
  const panel = page.locator('.citation-panel')
  await panel.locator('button[aria-expanded]').first().focus()
  await page.keyboard.press('Enter')
  await expect(panel).toContainText(citation.sourceMetadata.title)
  for (const width of [1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await panel.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`citations-readable-${width}.png`) })
  }
  await panel.getByRole('button', { name: '加载更多引用', exact: true }).click()
  await expect.poll(() => queries.some((query) => query.includes('cursor=page-2'))).toBe(true)
  await page.evaluate(async () => {
    const path = '/src/modules/identity/session.ts'
    const { useSession } = await import(path)
    useSession().me.personalActions = ['deck.read', 'authoring.read']
  })
  await expect(panel).toContainText('当前账号没有文稿引用读取权限。')
  await expect(panel).not.toContainText(citation.sourceMetadata.title)
  release()
  await expect(panel).not.toContainText('当前引用有效')
  for (const width of [1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 })
    await page.screenshot({ path: info.outputPath(`citations-revoked-${width}.png`) })
  }
  await page.evaluate(async (value) => {
    const path = '/src/modules/identity/session.ts'
    const { useSession } = await import(path)
    useSession().me.personalActions = value
  }, actions)
  await expect(panel).toContainText('当前引用有效')
  expect(queries.at(-1)).toBe('?limit=20')
})
