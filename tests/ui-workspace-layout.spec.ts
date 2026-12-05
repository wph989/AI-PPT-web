import { protocolResponse } from './protocol-fixture'
import { expect, test, type Page } from '@playwright/test'
import { draftFixture, draftIds, draftNow } from './page-draft-fixture'
import { chooseSelectOption, expandConversation, navigate, openConversation } from './navigation'
import { publicValidator } from '@aippt/protocol/validate'
import { writeFile } from 'node:fs/promises'
import { setLanguage } from './language'

async function installWorkspace(page: Page, omitActions: string[] = []) {
  const { workspace, envelope } = draftFixture()
  workspace.deck.title = '季度经营汇报 · 布局核验'
  workspace.activeTaskIds = []
  workspace.writeControl.mode = 'editable'
  workspace.writeControl.generationTaskId = null
  workspace.documentModel.pages = [envelope.draft.semanticPage]
  workspace.documentModel.slideOrder = [draftIds.slide]
  const list = (items: unknown[]) => ({
    items,
    nextCursor: null,
    totalCount: items.length,
    snapshotAt: draftNow,
  })
  const messages = Array.from({ length: 24 }, (_, index) => ({
    id: `00000000-0000-4000-8000-${String(index + 100).padStart(12, '0')}`,
    deckId: draftIds.deck,
    role: index % 2 ? 'assistant' : 'user',
    text:
      index % 2
        ? '可以围绕经营进展、关键问题与下一步计划组织这份汇报。'
        : '请帮助梳理这一页的表达重点。',
    createdAt: draftNow,
    proposal: null,
  }))
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    if (path.endsWith('/events'))
      return route.fulfill(protocolResponse({ contentType: 'text/event-stream', body: '' }))
    if (path.endsWith('/cover'))
      return route.fulfill(protocolResponse({ json: workspace.documentModel }))
    const body =
      path === '/me'
        ? {
            user: { id: draftIds.deck, displayName: '布局核验员' },
            csrfToken: 'layout-fixture',
            personalActions: [
              'deck.read',
              'deck.create',
              'deck.edit',
              'deck.save',
              'authoring.read',
              'authoring.write',
              'ai.use',
              'task.read',
              'source.read',
              'knowledge.read',
              'asset.read',
              'export.read',
            ].filter((action) => !omitActions.includes(action)),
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
            : path.endsWith('/source-policy')
              ? workspace.sourcePolicy
              : path.endsWith('/brief')
                ? {
                    deckId: draftIds.deck,
                    revision: 1,
                    planVersion: 1,
                    content: {
                      topic: '季度经营汇报',
                      audience: '管理团队',
                      goal: '梳理下一季度重点',
                      language: 'zh-CN',
                      pageCount: 1,
                      tone: '专业',
                      constraints: [],
                    },
                  }
                : path.endsWith('/outline')
                  ? {
                      deckId: draftIds.deck,
                      revision: 1,
                      planVersion: 1,
                      content: {
                        pages: [
                          {
                            clientItemId: draftIds.slide,
                            title: '经营进展',
                            purpose: '梳理经营重点',
                            points: [],
                          },
                        ],
                      },
                    }
                  : path.endsWith('/messages')
                    ? list(messages)
                    : list([])
    if (path.endsWith('/brief')) expect(publicValidator.check('BriefRevision', body)).toEqual([])
    if (path.endsWith('/outline'))
      expect(publicValidator.check('OutlineRevision', body)).toEqual([])
    await route.fulfill(protocolResponse({ json: body, headers: { ETag: '"r1"' } }))
  })
  return { workspace, messages }
}

test('点击文稿直接进入PPTist，返回列表后再次打开仍进入编辑器', async ({ page }, info) => {
  const { workspace } = await installWorkspace(page)
  await page.goto('/')
  await navigate(page, '我的演示文稿')
  await page.getByLabel('搜索文稿', { exact: true }).fill('季度')
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  const listLocation = new URL(page.url()).hash
  const open = page.getByRole('button', { name: /^打开文稿：/ })
  await open.click()
  await expect(page.locator('.pptist-editor')).toBeVisible({ timeout: 20000 })
  await expect(page.getByRole('heading', { name: workspace.deck.title, exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '在线编辑', exact: true })).toBeHidden()
  await page.getByLabel('消息', { exact: true }).fill('收起面板后保留的创作要求')
  const canvasBefore = await page.locator('.cloud-pptist').boundingBox()
  await page.getByRole('button', { name: '收起侧面板', exact: true }).click()
  await expect(page.getByRole('button', { name: 'AI 协作', exact: true })).toBeFocused()
  await expect(page.getByLabel('消息', { exact: true })).toBeHidden()
  expect((await page.locator('.cloud-pptist').boundingBox())!.width).toBeGreaterThan(
    canvasBefore!.width + 300
  )
  await page.setViewportSize({ width: 1440, height: 800 })
  await page.screenshot({
    path: info.outputPath('focused-canvas-1440.png'),
    animations: 'disabled',
  })
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.getByRole('button', { name: 'AI 协作', exact: true }).click()
  await expect(page.getByLabel('消息', { exact: true })).toHaveValue('收起面板后保留的创作要求')
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    await expect(page.getByLabel('消息', { exact: true })).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`direct-editor-${width}.png`) })
  }
  await page.getByRole('button', { name: '返回工作台', exact: true }).click()
  await expect(open).toBeVisible()
  expect(new URL(page.url()).hash).toBe(listLocation)
  await expect(page.getByLabel('搜索文稿', { exact: true })).toHaveValue('季度')
  await expect(open).toBeFocused()
  await open.click()
  await expect(page.locator('.pptist-editor')).toBeVisible()
  await page.goBack()
  await expect(open).toBeVisible()
  await page.goForward()
  await expect(page.locator('.pptist-editor')).toBeVisible()
  await expect(page.locator('.app-topbar')).toHaveAttribute('inert', '')
  await page.getByRole('button', { name: '全屏展开对话', exact: true }).focus()
  await page.screenshot({ path: info.outputPath('editor-reactivated-focus-2560.png') })
})

test('会话进入后获得编辑权限，显式编辑读取最新正文和写入状态', async ({ page }) => {
  const { workspace } = await installWorkspace(page, ['deck.edit'])
  await page.goto(`/#/authoring?deck=${draftIds.deck}`)
  await expect(page.getByRole('heading', { level: 1, name: workspace.deck.title })).toBeVisible()
  workspace.deck.title = '授权后最新正文'
  workspace.documentModel.contentRevision++
  workspace.writeControl.mode = 'generating'
  workspace.writeControl.generationTaskId = draftIds.task
  await page.evaluate(async () => {
    const path = '/src/modules/identity/session.ts'
    const { useSession } = await import(path)
    useSession().me.personalActions.push('deck.edit')
  })
  await page.getByRole('button', { name: '在线编辑', exact: true }).click()
  await expect(page.locator('#editor-title')).toHaveText(workspace.deck.title, { timeout: 20000 })
  await expect(page.getByRole('region', { name: '只读文稿预览', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '保存正文', exact: true })).toBeDisabled()
})

test('聊天和后续正文请求延迟时，首份授权正文仍能独立完成编辑初始化', async ({ page }, info) => {
  await installWorkspace(page)
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  let workspaceReads = 0,
    messagesWaiting = false
  await page.route('**/api/v1/decks/*/workspace', async (route) => {
    workspaceReads++
    if (workspaceReads > 1) await gate
    await route.fallback()
  })
  await page.route('**/api/v1/decks/*/messages?*', async (route) => {
    messagesWaiting = true
    await gate
    await route.fallback()
  })
  const started = Date.now()
  try {
    await page.goto(`/#/authoring?deck=${draftIds.deck}`)
    await expect.poll(() => messagesWaiting).toBe(true)
    await expect(page.locator('.pptist-editor')).toBeVisible({ timeout: 20000 })
    await expect(page.getByRole('button', { name: '保存正文', exact: true })).toBeEnabled()
    await expect(page.getByText('正在读取对话记录…', { exact: true })).toBeVisible()
    await expect(page.locator('.message-list li')).toHaveCount(0)
    await page.screenshot({ path: info.outputPath('editor-messages-pending-1440.png') })
    const observation = info.outputPath('startup-observation.json')
    await writeFile(
      observation,
      JSON.stringify({
        editorReadyMs: Date.now() - started,
        workspaceReads,
        messagesStillHeld: true,
      }),
      'utf8'
    )
    await info.attach('startup-observation', {
      path: observation,
      contentType: 'application/json',
    })
  } finally {
    release()
  }
  await expect(page.locator('.message-list li')).toHaveCount(24)
  await expect(page.getByText('正在读取对话记录…', { exact: true })).toBeHidden()
})

test('正文首次读取延迟时可返回列表，再次打开会重新读取并进入编辑', async ({ page }, info) => {
  await installWorkspace(page)
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  let reads = 0
  await page.route('**/api/v1/decks/*/workspace', async (route) => {
    if (++reads === 1) await gate
    await route.fallback()
  })
  try {
    await page.goto(`/#/authoring?deck=${draftIds.deck}`)
    await expect(page.getByText('正在读取文稿…', { exact: true })).toBeVisible()
    await page.screenshot({ path: info.outputPath('editor-document-pending-1440.png') })
    await page.getByRole('button', { name: '返回工作台', exact: true }).click()
    await page.getByRole('button', { name: /^打开文稿：/ }).click()
    await expect(page.locator('.pptist-editor')).toBeVisible({ timeout: 20000 })
    await expect(page.getByRole('button', { name: '保存正文', exact: true })).toBeEnabled()
  } finally {
    release()
  }
})

test('慢聊天读取中返回列表，重开补读全部消息并拒绝旧响应', async ({ page }) => {
  const { messages } = await installWorkspace(page)
  let release!: () => void,
    delivered!: () => void,
    reads = 0
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const oldResponse = new Promise<void>((resolve) => {
    delivered = resolve
  })
  await page.route('**/api/v1/decks/*/messages?*', async (route) => {
    if (++reads !== 1) return route.fallback()
    await gate
    await route.fulfill(
      protocolResponse({
        json: {
          items: [{ ...messages[0], text: '已经失效的旧消息' }],
          nextCursor: null,
          totalCount: 1,
          snapshotAt: draftNow,
        },
      })
    )
    delivered()
  })
  try {
    await page.goto(`/#/authoring?deck=${draftIds.deck}`)
    await expect.poll(() => reads).toBe(1)
    await expect(page.locator('.pptist-editor')).toBeVisible({ timeout: 20000 })
    await page.getByRole('button', { name: '返回工作台', exact: true }).click()
    await page.getByRole('button', { name: /^打开文稿：/ }).click()
    await expect(page.locator('.message-list li')).toHaveCount(24)
    await expect(page.getByText('正在读取对话记录…', { exact: true })).toBeHidden()
    release()
    await oldResponse
    // 让旧响应与Vue更新队列都走完，确认旧代次没有回写刚补齐的消息。
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        )
    )
    await expect(page.locator('.message-list li')).toHaveCount(24)
    await expect(page.getByText('已经失效的旧消息', { exact: true })).toHaveCount(0)
  } finally {
    release()
  }
})

test('正文读取失败可在聊天仍挂起时重试，旧失败不阻塞恢复', async ({ page }, info) => {
  await installWorkspace(page)
  let release!: () => void,
    reads = 0,
    messagesWaiting = false
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/v1/decks/*/workspace', async (route) => {
    if (++reads !== 1) return route.fallback()
    await route.fulfill(
      protocolResponse({
        status: 503,
        json: { code: 'UNAVAILABLE', message: '正文暂时不可用' },
      })
    )
  })
  await page.route('**/api/v1/decks/*/messages?*', async (route) => {
    messagesWaiting = true
    await gate
    await route.fallback()
  })
  try {
    await page.goto(`/#/authoring?deck=${draftIds.deck}`)
    await expect.poll(() => messagesWaiting).toBe(true)
    await page.getByRole('button', { name: '重新读取', exact: true }).click()
    await expect.poll(() => reads).toBeGreaterThan(1)
    await expect(page.locator('.pptist-editor')).toBeVisible({ timeout: 20000 })
    await expect(page.getByRole('button', { name: '保存正文', exact: true })).toBeEnabled()
    await expect(page.getByText('正在读取对话记录…', { exact: true })).toBeVisible()
    await expect(page.getByText('正文暂时不可用', { exact: true })).toHaveCount(0)
    await page.screenshot({ path: info.outputPath('editor-retry-messages-pending-1440.png') })
  } finally {
    release()
  }
  await expect(page.locator('.message-list li')).toHaveCount(24)
})

for (const editable of [true, false]) {
  test(`读取权限恢复后自动恢复${editable ? '在线编辑' : '已授权会话'}与最新正文`, async ({
    page,
  }, info) => {
    const { workspace } = await installWorkspace(page, editable ? [] : ['deck.edit'])
    await page.goto(`/#/authoring?deck=${draftIds.deck}`)
    await expect(page.locator('.message-list li')).toHaveCount(24)
    await page.evaluate(async () => {
      const path = '/src/modules/identity/session.ts'
      const { useSession } = await import(path)
      useSession().me.personalActions = useSession().me.personalActions.filter(
        (action: string) => action !== 'authoring.read'
      )
    })
    await expect(page.getByText('当前账号没有文稿会话读取权限。', { exact: true })).toBeVisible()
    await expect(page.locator('.pptist-editor')).toHaveCount(0)
    await expect(page.locator('.message-list li')).toHaveCount(0)
    workspace.deck.title = '权限恢复后的最新文稿'
    workspace.documentModel.contentRevision++
    await page.evaluate(async () => {
      const path = '/src/modules/identity/session.ts'
      const { useSession } = await import(path)
      useSession().me.personalActions.push('authoring.read')
    })
    await expect(page.locator('.message-list li')).toHaveCount(24)
    if (editable) {
      await expect(page.locator('.pptist-editor')).toBeVisible({ timeout: 20000 })
      await expect(page.locator('#editor-title')).toHaveText(workspace.deck.title, {
        timeout: 20000,
      })
      await expect(page.locator('.app-topbar')).toHaveAttribute('inert', '')
      await page.screenshot({ path: info.outputPath('editor-permission-restored-1440.png') })
    } else {
      await expect(
        page.getByRole('heading', { level: 1, name: workspace.deck.title })
      ).toBeVisible()
      await expect(page.getByRole('button', { name: '在线编辑', exact: true })).toHaveCount(0)
    }
  })
}

for (const target of [
  { file: 'ui/ApplicationShell', route: '/', label: 'Workspace' },
  { file: 'templates/TemplateCatalog', route: '/#/templates', label: 'Templates' },
]) {
  test(`${target.label} 模块延迟与失败提示随界面语言变化`, async ({ page }) => {
    await installWorkspace(page)
    await page.addInitScript(() => localStorage.setItem('pagecraft.locale', 'en-US'))
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    await page.route(new RegExp(`/src/modules/${target.file}\\.vue(?:\\?.*)?$`), async (route) => {
      await gate
      await route.fulfill({ status: 503, body: 'module unavailable' })
    })
    try {
      await page.goto(target.route)
      await expect(page.getByRole('status')).toContainText(`Loading ${target.label}…`)
      if (target.label === 'Templates') {
        await setLanguage(page, 'zh-CN')
        await expect(page.getByRole('status')).toContainText('正在加载模板库…')
        await setLanguage(page, 'en-US')
        await expect(page.getByRole('status')).toContainText('Loading Templates…')
      }
    } finally {
      release()
    }
    await expect(page.getByText(`Could not load ${target.label}`, { exact: true })).toBeVisible()
    const retry = page.getByRole('button', { name: 'Retry', exact: true })
    await expect(retry).toBeEnabled()
    await retry.focus()
    await expect(retry).toBeFocused()
  })
}

test('编辑模块延迟与加载失败都有主区反馈及返回入口', async ({ page }, info) => {
  await installWorkspace(page)
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(/\/src\/modules\/editor\/EditorWorkspace\.vue(?:\?.*)?$/, async (route) => {
    await gate
    await route.fulfill(protocolResponse({ status: 503, body: 'editor unavailable' }))
  })
  try {
    await page.goto(`/#/authoring?deck=${draftIds.deck}`)
    await expect(page.getByRole('region', { name: '在线编辑器准备状态' })).toBeVisible()
    await expect(page.getByRole('status')).toContainText('正在读取文稿…')
    await expect(page.getByRole('button', { name: '返回工作台', exact: true })).toBeEnabled()
    await page.screenshot({ path: info.outputPath('editor-module-pending-1440.png') })
  } finally {
    release()
  }
  await expect(page.getByText('在线编辑器加载失败，请重新加载。', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '重新加载', exact: true })).toBeVisible()
  await page.screenshot({ path: info.outputPath('editor-module-error-1440.png') })
  await page.getByRole('button', { name: '返回工作台', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: '开始创建新的演示文稿', exact: true })
  ).toBeVisible()
})

test('完整工作区顶栏导航、长会话固定输入、资料定位和PPTist往返保留草稿', async ({ page }, info) => {
  await installWorkspace(page)
  await page.goto('/')
  await expect(page.locator('.topbar-nav .topbar-nav-link')).toHaveText([
    '工作台',
    '模板库',
    '知识库',
  ])
  await expect(page.locator('.deck-cover-preview .proposal-slide')).toBeVisible()
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    await page.screenshot({ path: info.outputPath(`home-${width}.png`), fullPage: true })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  await navigate(page, '我的演示文稿')
  await openConversation(page)
  const input = page.getByLabel('消息', { exact: true })
  await input.fill('尚未发送的修改要求')
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    // 长消息只滚动历史区域，底部输入与操作必须保持在实际视口内。
    await page.locator('.conversation-history').evaluate((element) => {
      element.scrollTop = element.scrollHeight
    })
    await expect(input).toBeInViewport()
    await expect(page.getByRole('button', { name: '发送消息', exact: true })).toBeInViewport()
    await page.screenshot({ path: info.outputPath(`conversation-${width}.png`) })
  }
  await page.getByRole('tab', { name: '资料来源', exact: true }).click()
  await page.getByText('资料与配图来源', { exact: true }).click()
  await expect(page.getByLabel('事实资料范围')).toBeVisible()
  await expect(page).toHaveURL(new RegExp(`#/authoring\\?deck=${draftIds.deck}`))
  await expect(input).toHaveValue('尚未发送的修改要求')
  await page.getByRole('button', { name: '在线编辑', exact: true }).click()
  await expect(page.locator('.cloud-pptist')).toBeVisible()
  await expect(input).toHaveValue('尚未发送的修改要求')
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    await expect(input).toBeInViewport()
    await page.screenshot({ path: info.outputPath(`editor-${width}.png`) })
  }
  await page.getByRole('button', { name: '全屏展开对话', exact: true }).click()
  await expect(input).toHaveValue('尚未发送的修改要求')
  await expect(page.getByRole('button', { name: '在线编辑', exact: true })).toBeFocused()
})

test('会话自动显示末尾，新消息不打断历史阅读，编辑页签往返保留位置', async ({ page }, info) => {
  const { messages } = await installWorkspace(page)
  await page.goto(`/#/authoring?deck=${draftIds.deck}`)
  await expandConversation(page)
  const history = page.locator('.conversation-history')
  const distanceToLatest = () =>
    history.evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop)
  await expect(page.locator('.message-list li')).toHaveCount(24)
  await expect.poll(distanceToLatest).toBeLessThan(2)
  messages.push({
    ...messages[23],
    id: '00000000-0000-4000-8000-000000000998',
    text: '正在末尾阅读时自动跟随的新回复。',
  })
  await page.getByRole('button', { name: '刷新会话', exact: true }).click()
  await expect(page.locator('.message-list li')).toHaveCount(25)
  await expect.poll(distanceToLatest).toBeLessThan(2)
  // 模拟真实滚轮离开底部，新响应只能提醒，不能抢走正在阅读的位置。
  await history.hover()
  await page.mouse.wheel(0, -600)
  const latest = page.getByRole('button', { name: '回到最新消息', exact: true })
  await expect(latest).toBeVisible()
  const position = await history.evaluate((el) => el.scrollTop)
  await page.getByRole('button', { name: '刷新会话', exact: true }).click()
  await expect(latest).toBeVisible()
  expect(await history.evaluate((el) => el.scrollTop)).toBe(position)
  messages.push({
    ...messages[23],
    id: '00000000-0000-4000-8000-000000000999',
    text: '新的回复已准备好。',
  })
  await page.getByRole('button', { name: '刷新会话', exact: true }).click()
  await expect(page.locator('.message-list li')).toHaveCount(26)
  await expect(page.getByRole('button', { name: '有新消息 · 查看最新', exact: true })).toBeVisible()
  expect(await history.evaluate((el) => el.scrollTop)).toBe(position)
  await page.screenshot({ path: info.outputPath('conversation-unread-1440.png') })
  await page.getByRole('button', { name: '有新消息 · 查看最新', exact: true }).focus()
  await page.keyboard.press('Enter')
  await expect.poll(distanceToLatest).toBeLessThan(2)
  await expect(history).toBeFocused()
  await expect(page.locator('.conversation-latest')).toHaveCount(0)
  await page.screenshot({ path: info.outputPath('conversation-history-focus-1440.png') })

  await page.getByRole('button', { name: '在线编辑', exact: true }).click()
  await expect(page.locator('.cloud-pptist')).toBeVisible()
  await expect.poll(distanceToLatest).toBeLessThan(2)
  await history.hover()
  await page.mouse.wheel(0, -10000)
  await expect(latest).toBeVisible()
  const editorPosition = await history.evaluate((el) => el.scrollTop)
  await page.getByRole('tab', { name: '对象属性', exact: true }).click()
  await expect(history).toBeHidden()
  await page.getByRole('tab', { name: 'AI 协作', exact: true }).click()
  await expect(latest).toBeVisible()
  await expect.poll(() => history.evaluate((el) => el.scrollTop)).toBe(editorPosition)
  // 回看旧消息时窗口变矮，也不能被布局观察器带回末尾。
  await page.setViewportSize({ width: 1440, height: 800 })
  await expect(latest).toBeVisible()
  expect(await distanceToLatest()).toBeGreaterThan(100)
  await latest.focus()
  await page.keyboard.press('Enter')
  await expect(history).toBeFocused()
  await page.screenshot({ path: info.outputPath('editor-history-focus-1440.png') })
  await page.keyboard.press('PageUp')
  await expect(latest).toBeVisible()
})

test('长文稿名与展开附件在矮桌面保留完整输入和发送区', async ({ page }, info) => {
  const { workspace } = await installWorkspace(page)
  workspace.deck.title = '季度经营汇报及业务规划'.repeat(12)
  await page.goto(`/#/authoring?deck=${draftIds.deck}`)
  await expandConversation(page)
  const input = page.getByLabel('消息', { exact: true })
  await input.fill('保留尚未发送的创作要求')
  await page.getByText('消息附件', { exact: true }).click()
  await page.getByRole('button', { name: '选择或上传附件', exact: true }).click()
  await expect(page.getByLabel('知识库', { exact: true })).toBeVisible()
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 800 })
    await expect(input).toBeInViewport({ ratio: 1 })
    await expect(page.getByRole('button', { name: '发送消息', exact: true })).toBeInViewport({
      ratio: 1,
    })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`conversation-attachments-${width}.png`) })
  }
  await page.getByRole('button', { name: '在线编辑', exact: true }).click()
  await expect(page.locator('.cloud-pptist')).toBeVisible()
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 800 })
    await expect(input).toBeInViewport({ ratio: 1 })
    await expect(input).toHaveValue('保留尚未发送的创作要求')
    await expect(page.getByRole('button', { name: '发送消息', exact: true })).toBeInViewport({
      ratio: 1,
    })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`editor-attachments-${width}.png`) })
  }
})

test('矮桌面附件支持Tab进入和滚动到深处，焦点轮廓完整保留', async ({ page }, info) => {
  await installWorkspace(page)
  await page.setViewportSize({ width: 1440, height: 800 })
  const list = (items: unknown[]) => ({
    items,
    nextCursor: null,
    totalCount: items.length,
    snapshotAt: draftNow,
  })
  await page.route('**/api/v1/knowledge-bases**', async (route) => {
    const documents = new URL(route.request().url()).pathname.endsWith('/documents')
    const body = list(
      documents
        ? Array.from({ length: 8 }, (_, index) => ({
            id: `00000000-0000-4000-8000-${String(index + 800).padStart(12, '0')}`,
            knowledgeBaseId: draftIds.slide,
            title: `经营资料 ${index + 1}`,
            revision: 1,
            status: 'available',
            currentVersionId: draftIds.deck,
            indexGeneration: 0,
            activeTaskId: null,
            enabled: true,
            permissionVersion: 1,
            deletionRevision: 0,
            excerptPolicy: null,
            cleanupTaskId: null,
          }))
        : [
            {
              id: draftIds.slide,
              name: '经营资料库',
              revision: 1,
              documentCount: 8,
              ownerId: draftIds.deck,
              workspaceId: null,
              visibility: 'private',
            },
          ]
    )
    expect(publicValidator.check(documents ? 'SourceList' : 'KnowledgeList', body)).toEqual([])
    await route.fulfill(protocolResponse({ json: body }))
  })
  await page.goto(`/#/authoring?deck=${draftIds.deck}`)
  await expandConversation(page)
  const input = page.getByLabel('消息', { exact: true })
  await input.fill('核对附件选择期间的键盘操作')
  const options = page.locator('.composer-options')
  const captureFocus = async (name: string) => {
    const focus = page.locator(':focus')
    const bounds = await focus.evaluate((el) => {
      const rect = el.getBoundingClientRect(),
        clip = el.closest('.composer-options')!.getBoundingClientRect()
      return {
        visible:
          // 原生焦点滚动按物理像素取整，允许不足一像素的几何误差。
          rect.top >= clip.top - 1 &&
          rect.bottom <= clip.bottom + 1 &&
          rect.left >= clip.left - 1 &&
          rect.right <= clip.right + 1,
        outline: getComputedStyle(el).outlineStyle,
        offset: parseFloat(getComputedStyle(el).outlineOffset),
      }
    })
    expect(bounds.visible, JSON.stringify(bounds)).toBe(true)
    expect(bounds.outline).toBe('solid')
    expect(bounds.offset).toBe(-3)
    await expect(input).toBeInViewport({ ratio: 1 })
    await expect(page.getByRole('button', { name: '发送消息', exact: true })).toBeInViewport({
      ratio: 1,
    })
    await page.screenshot({ path: info.outputPath(`${name}-1440.png`) })
  }
  await page.locator('.message-options button[aria-expanded]').first().focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: '选择或上传附件', exact: true })).toBeFocused()
  await captureFocus('conversation-attachment-entry-focus')
  await page.keyboard.press('Enter')
  const library = page.getByLabel('知识库', { exact: true })
  await expect(library).toBeEnabled()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('combobox', { name: '知识库范围', exact: true })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: '刷新知识库', exact: true })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(library).toBeFocused()
  await captureFocus('conversation-library-focus')
  await chooseSelectOption(page, page, '知识库', '经营资料库')
  const versions = page.getByRole('button', { name: '选择原件版本', exact: true })
  await expect(versions).toHaveCount(8)
  await library.focus()
  // 从知识库依次经过刷新和八个版本入口，实际验证滚动区深处的键盘可达性。
  for (let index = 0; index < 9; index++) await page.keyboard.press('Tab')
  await expect(versions.last()).toBeFocused()
  expect(await options.evaluate((el) => el.scrollTop)).toBeGreaterThan(100)
  await captureFocus('conversation-deep-attachment-focus')

  await page.getByRole('button', { name: '在线编辑', exact: true }).click()
  await expect(page.locator('.cloud-pptist')).toBeVisible()
  await page.locator('.message-options button[aria-expanded]').first().focus()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: '收起附件选择', exact: true })).toBeFocused()
  await captureFocus('editor-attachment-entry-focus')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('combobox', { name: '知识库范围', exact: true })).toBeFocused()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(library).toBeFocused()
  await captureFocus('editor-library-focus')
  for (let index = 0; index < 9; index++) await page.keyboard.press('Tab')
  await expect(versions.last()).toBeFocused()
  await captureFocus('editor-deep-attachment-focus')
})
