import { fixtureRecoveryKey, protocolResponse } from './protocol-fixture'
import { expect, test, type Page } from '@playwright/test'
import { publicValidator } from '@aippt/protocol/validate'
import { draftFixture, draftIds, draftNow } from './page-draft-fixture'

const viewports = [
  { width: 1440, height: 1000 },
  { width: 1920, height: 1000 },
  { width: 2560, height: 1000 },
  { width: 1440, height: 800 },
]
const storageKey = fixtureRecoveryKey(`aippt:conversation:${draftIds.deck}:${draftIds.deck}`)

// 账号没有正文编辑权限，进入后停在会话页；各读取可以单独置为失败，发送固定被拒绝。
async function setup(page: Page) {
  const { workspace } = draftFixture()
  workspace.deck.title = '季度经营汇报'
  workspace.activeTaskIds = []
  workspace.writeControl.mode = 'editable'
  workspace.writeControl.generationTaskId = null
  expect(publicValidator.check('WorkspaceSnapshot', workspace)).toEqual([])
  const revision = { deckId: draftIds.deck, revision: 1, planVersion: 1 }
  const brief = {
    ...revision,
    content: {
      topic: workspace.deck.title,
      audience: '管理团队',
      goal: '梳理下一季度重点',
      language: 'zh-CN',
      pageCount: 1,
      tone: '专业',
      constraints: [],
    },
  }
  const outline = {
    ...revision,
    content: {
      pages: [
        { clientItemId: draftIds.slide, title: '经营进展', purpose: '梳理经营重点', points: [] },
      ],
    },
  }
  const list = (items: unknown[]) => ({
    items,
    nextCursor: null,
    totalCount: items.length,
    snapshotAt: draftNow,
  })
  const messages = [
    {
      id: draftIds.step,
      deckId: draftIds.deck,
      role: 'user',
      text: '先确认这份文稿的受众',
      createdAt: draftNow,
      proposal: null,
    },
  ]
  expect(publicValidator.check('MessageList', list(messages))).toEqual([])
  const failing = { workspace: false, messages: false }
  const submissions: unknown[] = []
  const unavailable = (message: string) =>
    protocolResponse({ status: 503, json: { code: 'UNAVAILABLE', message } })
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname.replace('/api/v1', '')
    if (path.endsWith('/messages') && request.method() === 'POST') {
      submissions.push(request.postDataJSON())
      return route.fulfill(
        protocolResponse({
          status: 403,
          json: { code: 'FORBIDDEN', message: '当前账号不能在这份文稿中发送要求' },
        })
      )
    }
    if (path.endsWith('/workspace') && failing.workspace)
      return route.fulfill(unavailable('文稿服务暂时不可用'))
    if (path.endsWith('/messages') && failing.messages)
      return route.fulfill(unavailable('对话服务暂时不可用'))
    if (path.endsWith('/brief') || path.endsWith('/outline'))
      return route.fulfill(
        protocolResponse({
          headers: { etag: '"1"' },
          json: path.endsWith('/brief') ? brief : outline,
        })
      )
    const data =
      path === '/me'
        ? {
            user: { id: draftIds.deck, displayName: '会话读取验收' },
            csrfToken: 'test',
            personalActions: [
              'deck.read',
              'authoring.read',
              'authoring.write',
              'ai.use',
              'task.read',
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
        : path === '/workspaces'
          ? list([])
          : path === '/decks'
            ? list([workspace.deck])
            : path.endsWith('/workspace')
              ? workspace
              : path.endsWith('/messages')
                ? list(messages)
                : path.endsWith('/proposals')
                  ? list([])
                  : path.endsWith('/source-policy')
                    ? workspace.sourcePolicy
                    : null
    return route.fulfill(
      protocolResponse({
        status: data ? 200 : 404,
        json: data ?? { code: 'NOT_FOUND', message: '无夹具' },
      })
    )
  })
  return { workspace, failing, submissions }
}

async function capture(page: Page, name: string, outputPath: (file: string) => string) {
  for (const viewport of viewports) {
    await page.setViewportSize(viewport)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({
      path: outputPath(`${name}-${viewport.width}x${viewport.height}.png`),
      animations: 'disabled',
    })
  }
  await page.setViewportSize(viewports[0])
}

test('没有编辑入口的账号文稿读取失败时，可在会话页用键盘重新读取', async ({ page }, info) => {
  const f = await setup(page)
  f.failing.workspace = true
  await page.goto(`/#/authoring?deck=${draftIds.deck}`)
  await expect(
    page.getByRole('heading', { level: 1, name: '文稿没有读取成功', exact: true })
  ).toBeVisible()
  await expect(page.getByRole('alert').filter({ hasText: '文稿服务暂时不可用' })).toBeVisible()
  const retry = page.getByRole('button', { name: '重新读取', exact: true })
  await expect(retry).toBeVisible()
  await retry.focus()
  await capture(page, 'workspace-read-failed', (file) => info.outputPath(file))
  f.failing.workspace = false
  await expect(retry).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(
    page.getByRole('heading', { level: 1, name: f.workspace.deck.title, exact: true })
  ).toBeVisible()
  await expect(page.getByText('文稿服务暂时不可用')).toHaveCount(0)
  await expect(retry).toHaveCount(0)
  await expect(page.getByText('先确认这份文稿的受众', { exact: true })).toBeVisible()
})

test('对话记录读取失败时单独说明并可重试，不显示成还没有对话', async ({ page }, info) => {
  const f = await setup(page)
  f.failing.messages = true
  await page.goto(`/#/authoring?deck=${draftIds.deck}`)
  await expect(
    page.getByRole('heading', { level: 1, name: f.workspace.deck.title, exact: true })
  ).toBeVisible()
  const history = page.getByRole('region', { name: '消息记录', exact: true })
  await expect(history.getByText('对话记录没有读取成功。', { exact: true })).toBeVisible()
  await expect(history.getByText(/还没有对话/)).toHaveCount(0)
  await expect(page.getByRole('alert').filter({ hasText: '对话服务暂时不可用' })).toBeVisible()
  await capture(page, 'history-read-failed', (file) => info.outputPath(file))
  f.failing.messages = false
  await history.getByRole('button', { name: '重新读取对话记录', exact: true }).click()
  await expect(history.getByText('先确认这份文稿的受众', { exact: true })).toBeVisible()
  await expect(history.getByText(/对话记录没有/)).toHaveCount(0)
  await expect(page.getByText('对话服务暂时不可用')).toHaveCount(0)
  // 再次读取失败时保留上一次读到的内容，并说明它可能不是最新的。
  f.failing.messages = true
  await page
    .locator('.conversation-panel')
    .getByRole('button', { name: '刷新会话', exact: true })
    .click()
  await expect(
    history.getByText('对话记录没有更新成功，下面是上一次读到的内容。', { exact: true })
  ).toBeVisible()
  await expect(history.getByText('先确认这份文稿的受众', { exact: true })).toBeVisible()
  await capture(page, 'history-refresh-failed', (file) => info.outputPath(file))
})

test('创作任务读不到时解除绑定并保留对话，发送被拒也不清空已读内容', async ({ page }) => {
  const f = await setup(page)
  await page.addInitScript(
    ({ key, taskId }) => {
      if (!sessionStorage.getItem(key))
        sessionStorage.setItem(key, JSON.stringify({ taskId, draft: '继续完善第二页' }))
    },
    { key: storageKey, taskId: draftIds.task }
  )
  await page.goto(`/#/authoring?deck=${draftIds.deck}`)
  const title = page.getByRole('heading', { level: 1, name: f.workspace.deck.title, exact: true })
  const history = page.getByRole('region', { name: '消息记录', exact: true })
  await expect(
    page.getByText('创作任务已无法读取，进度不再更新；可以直接发送新的要求。', { exact: true })
  ).toBeVisible()
  await expect(title).toBeVisible()
  await expect(history.getByText('先确认这份文稿的受众', { exact: true })).toBeVisible()
  await expect
    .poll(() => page.evaluate((key) => JSON.parse(sessionStorage.getItem(key)!).taskId, storageKey))
    .toBeNull()
  const send = page.getByRole('button', { name: '发送消息', exact: true })
  await expect(send).toBeEnabled()
  await send.click()
  await expect(
    page.getByRole('alert').filter({ hasText: '当前账号不能在这份文稿中发送要求' })
  ).toBeVisible()
  expect(f.submissions).toHaveLength(1)
  await expect(history.getByText('发送失败', { exact: true })).toBeVisible()
  // 拒绝的是这次发送：正文、对话记录和草稿都保留，读取资格由随后的核对确认。
  await expect(title).toBeVisible()
  await expect(history.getByText('先确认这份文稿的受众', { exact: true })).toBeVisible()
  await expect(page.getByLabel('消息', { exact: true })).toHaveValue('继续完善第二页')
  await expect(send).toBeEnabled()
})
