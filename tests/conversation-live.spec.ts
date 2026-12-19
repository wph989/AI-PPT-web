import { protocolResponse, unloadFixturePage } from './protocol-fixture'
import { expect, test, type Page } from '@playwright/test'
import { publicValidator } from '@aippt/protocol/validate'
import { draftFixture, draftIds, draftNow } from './page-draft-fixture'
import { openConversation, navigate } from './navigation'

test.afterEach(unloadFixturePage)

async function setup(page: Page) {
  const f = draftFixture()
  const revision = { deckId: draftIds.deck, revision: 1, planVersion: 1 }
  f.workspace.brief = {
    ...revision,
    content: {
      topic: f.workspace.deck.title,
      audience: '产品团队',
      goal: '介绍产品',
      language: 'zh-CN',
      pageCount: 5,
      tone: '专业',
      constraints: [],
    },
  }
  f.workspace.outline = {
    ...revision,
    content: {
      pages: [
        { clientItemId: draftIds.slide, title: '产品介绍', purpose: '说明产品用途', points: [] },
      ],
    },
  }
  f.workspace.activeTaskIds = []
  f.workspace.writeControl.mode = 'editable'
  f.workspace.writeControl.generationTaskId = null
  f.task.state = 'running'
  f.task.waitReason = null
  f.task.progress.pageProgress = null
  let messages: unknown[] = []
  const submissions: Record<string, unknown>[] = [],
    sourceWrites: Record<string, unknown>[] = []
  const reads = { task: 0, messages: 0, proposals: 0 }
  const list = (items: unknown[]) => ({
    items,
    nextCursor: null,
    totalCount: items.length,
    snapshotAt: draftNow,
  })
  // 可控通知验证的是本项目订阅、刷新和恢复行为，正文与任务仍走真实API客户端及协议校验。
  await page.addInitScript(() => {
    const instances: EventTarget[] = []
    class Events extends EventTarget {
      onopen: ((event: Event) => void) | null = null
      onerror: ((event: Event) => void) | null = null
      closed = false
      constructor(readonly url: string) {
        super()
        // 工作室还会订阅文稿更新，任务通知与终态断言只针对任务连接。
        if (new URL(url, location.href).pathname.includes('/tasks/')) instances.push(this)
        queueMicrotask(() => this.onopen?.(new Event('open')))
      }
      close() {
        this.closed = true
      }
    }
    Object.assign(window, { EventSource: Events, conversationEvents: instances })
  })
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname.replace('/api/v1', '')
    if (path === `/decks/${draftIds.deck}/messages` && request.method() === 'POST') {
      const body = request.postDataJSON()
      expect(publicValidator.check('MessageInput', body)).toEqual([])
      submissions.push(body)
      messages = [
        {
          id: draftIds.step,
          deckId: draftIds.deck,
          role: 'user',
          text: body.text,
          createdAt: draftNow,
          proposal: null,
        },
      ]
      return route.fulfill(
        protocolResponse({
          status: 202,
          json: {
            requestId: draftIds.step,
            resourceId: draftIds.step,
            taskId: draftIds.task,
            messageId: draftIds.step,
            statusUrl: `/api/v1/tasks/${draftIds.task}`,
            resourceUrl: `/api/v1/messages/${draftIds.step}`,
          },
        })
      )
    }
    if (path === `/decks/${draftIds.deck}/source-policies`) {
      const body = request.postDataJSON()
      expect(publicValidator.check('SourcePolicy', body)).toEqual([])
      sourceWrites.push(body)
      f.workspace.sourcePolicy = {
        ...f.workspace.sourcePolicy,
        version: 2,
        revision: 2,
        policy: body,
      }
      return route.fulfill(protocolResponse({ json: f.workspace.sourcePolicy }))
    }
    if (path === `/decks/${draftIds.deck}/brief` || path === `/decks/${draftIds.deck}/outline`)
      return route.fulfill(
        protocolResponse({
          headers: { etag: '"1"' },
          json: path.endsWith('/brief') ? f.workspace.brief : f.workspace.outline,
        })
      )
    if (path === `/tasks/${draftIds.task}`) reads.task += 1
    else if (path.endsWith('/messages')) reads.messages += 1
    else if (path.endsWith('/proposals')) reads.proposals += 1
    const data =
      path === '/me'
        ? {
            user: { id: draftIds.deck, displayName: '对话UI验收' },
            csrfToken: 'test',
            personalActions: [
              'deck.read',
              'authoring.read',
              'authoring.write',
              'deck.edit',
              'ai.use',
              'task.read',
              'knowledge.read',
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
            ? list([f.workspace.deck])
            : path.endsWith('/workspace')
              ? f.workspace
              : path.endsWith('/messages')
                ? list(messages)
                : path.endsWith('/proposals')
                  ? list([])
                  : path.endsWith('/source-policy')
                    ? f.workspace.sourcePolicy
                    : path === '/knowledge-bases'
                      ? list([
                          {
                            id: draftIds.slide,
                            name: '产品资料库',
                            revision: 1,
                            documentCount: 3,
                            ownerId: draftIds.deck,
                            workspaceId: null,
                            visibility: 'private',
                          },
                        ])
                      : path === `/tasks/${draftIds.task}`
                        ? f.task
                        : path.endsWith('/plans/1')
                          ? {
                              deckId: draftIds.deck,
                              taskId: draftIds.task,
                              instructionId: draftIds.step,
                              planVersion: 1,
                              status: 'active',
                              steps: [],
                              preservedPageIds: [],
                              pendingDecisions: [],
                              createdAt: draftNow,
                            }
                          : null
    return route.fulfill(
      protocolResponse({
        status: data ? 200 : 404,
        json: data ?? { code: 'NOT_FOUND', message: '无夹具' },
      })
    )
  })
  await page.goto('/')
  await navigate(page, '我的演示文稿')
  await openConversation(page)
  async function notify(error = false) {
    await page.evaluate((error) => {
      const events = (
        window as unknown as {
          conversationEvents: Array<
            EventTarget & { closed: boolean; onerror: ((event: Event) => void) | null }
          >
        }
      ).conversationEvents
      const stream = [...events].reverse().find((event) => !event.closed)!
      if (error) stream.onerror?.(new Event('error'))
      else stream.dispatchEvent(new MessageEvent('snapshot', { data: '{}' }))
    }, error)
  }
  return {
    f,
    submissions,
    sourceWrites,
    reads,
    notify,
    setMessages: (value: unknown[]) => {
      expect(publicValidator.check('MessageList', list(value))).toEqual([])
      messages = value
    },
  }
}

test('自然语言发送、执行结束前持续回复与工具反馈、断线恢复和终态关闭', async ({ page }, info) => {
  const f = await setup(page)
  await expect(page.getByLabel('本次对话目标')).toHaveCount(0)
  await expect(page.getByLabel('本次创作方式')).toHaveCount(0)
  const input = page.getByLabel('消息', { exact: true })
  await input.fill('用产品资料库生成五页产品介绍PPT')
  await input.press('Shift+Enter')
  await expect(input).toHaveValue('用产品资料库生成五页产品介绍PPT\n')
  await expect(page.getByRole('button', { name: '发送消息', exact: true })).toBeEnabled()
  await input.press('Enter')
  await expect.poll(() => f.submissions.length).toBe(1)
  expect(f.submissions[0]).toMatchObject({ intentHint: 'auto', target: { scope: 'deck' } })
  await expect(page.locator('.message-list .user')).toHaveCount(1)
  await expect(page.getByRole('button', { name: '追加要求', exact: true })).toBeVisible()
  const reply = {
    id: draftIds.shape,
    deckId: draftIds.deck,
    role: 'assistant',
    text: '我先读取',
    createdAt: draftNow,
    proposal: null,
  }
  const user = {
    id: draftIds.step,
    deckId: draftIds.deck,
    role: 'user',
    text: f.submissions[0].text,
    createdAt: draftNow,
    proposal: null,
  }
  f.f.task.eventCursor = 'response-1'
  f.f.task.progress = { ...f.f.task.progress, phase: 'responding', message: '正在回复你的要求…' }
  f.setMessages([user, reply])
  await f.notify()
  await expect(page.getByText('我先读取', { exact: true })).toBeVisible()
  expect(f.f.task.state).toBe('running')
  f.setMessages([user, { ...reply, text: '我先读取产品资料，再组织五页内容。' }])
  f.f.task.eventCursor = 'response-2'
  await f.notify()
  await expect(page.getByText('我先读取产品资料，再组织五页内容。', { exact: true })).toBeVisible()
  await expect(page.locator('.message-list .assistant')).toHaveCount(1)
  // 任务快照没有变化时只核对任务本身。任务读取逐次进行：后一次发出时，前一次带出的读取已全部结束。
  const readTaskAgain = async () => {
    const count = f.reads.task
    await f.notify()
    await expect.poll(() => f.reads.task).toBeGreaterThan(count)
  }
  await readTaskAgain()
  const settled = { ...f.reads }
  await readTaskAgain()
  await readTaskAgain()
  expect(f.reads.messages).toBe(settled.messages)
  expect(f.reads.proposals).toBe(settled.proposals)
  f.f.task.progress = {
    ...f.f.task.progress,
    phase: 'tool_running',
    message: '正在检索所选知识库…',
  }
  const toolOnlyReply = { ...reply, id: '00000000-0000-4000-8000-000000000090', text: ' \n ' }
  // 空串工具记录由服务端过滤；合法的空白增量仍需在前端隐藏，后来可用同一身份显示正文。
  f.setMessages([user, { ...reply, text: '正在读取产品资料，以便组织五页内容。' }, toolOnlyReply])
  f.f.task.eventCursor = 'tool-1'
  await f.notify(true)
  await expect(page.locator('.conversation-progress')).toContainText('正在检索所选知识库…')
  await expect(
    page.getByText('正在读取产品资料，以便组织五页内容。', { exact: true })
  ).toBeVisible()
  await expect(page.locator('.message-list .assistant')).toHaveCount(1)
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(f.submissions).toHaveLength(1)
  await expect(page.getByText(/任务将在后台|消息已受理，助手正在后台处理/)).toHaveCount(0)
  for (const viewport of [
    { width: 1440, height: 1000 },
    { width: 1920, height: 1000 },
    { width: 2560, height: 1000 },
    { width: 1440, height: 800 },
  ]) {
    await page.setViewportSize(viewport)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await expect(input).toBeInViewport()
    await page.screenshot({
      path: info.outputPath(`conversation-live-${viewport.width}x${viewport.height}.png`),
    })
  }
  f.setMessages([
    user,
    { ...reply, text: '正在读取产品资料，以便组织五页内容。' },
    { ...toolOnlyReply, text: '已读取产品资料。' },
  ])
  f.f.task.eventCursor = 'tool-response'
  await f.notify()
  await expect(page.getByText('已读取产品资料。', { exact: true })).toBeVisible()
  await expect(page.locator('.message-list .assistant')).toHaveCount(2)
  f.f.task.state = 'succeeded'
  f.f.task.eventCursor = 'done'
  await f.notify()
  await input.fill('继续完善这份PPT')
  await expect(page.getByRole('button', { name: '发送消息', exact: true })).toBeEnabled()
  // 发送入口与事件流清理分别更新，等待终态监听真正释放。
  await expect
    .poll(() =>
      page.evaluate(() =>
        (
          window as unknown as { conversationEvents: Array<{ closed: boolean }> }
        ).conversationEvents.every((event) => event.closed)
      )
    )
    .toBe(true)
})

test('输入区选择知识库保存原来源规则，关闭后恢复焦点并用于自然语言创作', async ({ page }, info) => {
  const f = await setup(page)
  const trigger = page.getByRole('button', { name: '选择知识库', exact: true })
  await trigger.click()
  const drawer = page.getByRole('dialog', { name: '选择创作知识库' })
  await expect(drawer.getByLabel('产品资料库')).toBeEnabled()
  await drawer.getByLabel('产品资料库').check()
  await drawer.getByRole('button', { name: '保存来源范围', exact: true }).click()
  await expect(drawer).toBeHidden()
  await expect(page.getByRole('button', { name: '知识库 · 已选 1 个' })).toBeFocused()
  expect(f.sourceWrites).toHaveLength(1)
  expect(f.sourceWrites[0]).toMatchObject({
    knowledgeBaseIds: [draftIds.slide],
    sourceVersionIds: [],
    mode: 'selected_only',
    webSearch: false,
  })
  await page.getByLabel('消息', { exact: true }).fill('依据所选知识库做一份产品介绍PPT')
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    await expect(page.getByRole('button', { name: '知识库 · 已选 1 个' })).toBeInViewport()
    await page.screenshot({ path: info.outputPath(`conversation-knowledge-${width}.png`) })
  }
  await page.getByLabel('消息', { exact: true }).press('Enter')
  await expect.poll(() => f.submissions.length).toBe(1)
  expect(f.submissions[0]).toMatchObject({
    text: '依据所选知识库做一份产品介绍PPT',
    intentHint: 'auto',
  })
  await expect(page.getByRole('button', { name: '知识库 · 已选 1 个' })).toBeDisabled()
})
