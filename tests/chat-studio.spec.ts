import { readFile } from 'node:fs/promises'
import { createHash, randomUUID } from 'node:crypto'
import { test, expect, type Page } from '@playwright/test'
import type {
  AgentCapabilities,
  AgentChat,
  AgentChatInput,
  AgentChatMessageInput,
  AgentMemory,
  AgentProject,
  AiFeature,
  AiModel,
  Asset,
  DownloadTicket,
  Message,
  Task,
} from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'
import { installWorkspace } from './workspace-fixture'
import { draftFixture, draftIds, draftNow } from './page-draft-fixture'
import { protocolResponse, unloadFixturePage } from './protocol-fixture'

test.afterEach(unloadFixturePage)
const sizes = [
  [1440, 800],
  [1440, 1000],
  [1920, 1000],
  [2560, 1000],
] as const
const modelId = randomUUID()
const tools = [
  ['calculator', '计算器', '核算数字、比例和预算'],
  ['work_files', '文档与表格', '生成、查阅和下载 Markdown、纯文本或 CSV 表格'],
  ['clock', '日期与时区', '查询时间、换算跨时区会议时间'],
  ['attachments', '阅读附件', '读取这次发送的文档和资料'],
  ['memory', '记忆建议', '提出可由你确认保存的个人或项目记忆'],
  ['presentation', '演示文稿', '制作 PPT、生成大纲、修改页面'],
].map(([id, label, description]) => ({
  id,
  label,
  description,
  defaultEnabled: id !== 'presentation',
  skill: id === 'presentation' ? 'ppt-master' : null,
}))
const responseText =
  '## 预算安排\n\n按 **12 万元** 的预算，建议优先保证交付，再给意外开支留出空间。\n\n| 项目 | 占比 | 金额 |\n|---|---|---|\n| 设计与开发 | 60% | 72,000 元 |\n| 用户研究 | 25% | 30,000 元 |\n| 应急储备 | 15% | 18,000 元 |\n\n```js\nconst reserve = 120000 * 0.15\n```\n\n若要压缩成本，先核对研究样本量。'
const buttons = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const input = (page: Page) => page.getByRole('textbox', { name: '给助手发消息' })
const searchTool = {
  id: 'web_search',
  label: '联网搜索',
  description: '仅本次提问。把问题中的连续关键词发给 Brave 搜索公开网页',
  defaultEnabled: false,
  skill: null,
}
async function setup(
  page: Page,
  extraActions: string[] = [],
  withSearch = false,
  platformActions: string[] = []
) {
  const { workspace } = await installWorkspace(page, [], extraActions, platformActions)
  const chats: AgentChat[] = []
  const archived = new Set<string>()
  const projects: AgentProject[] = []
  const memories: AgentMemory[] = []
  const records = new Map<string, Message[]>()
  const links = new Map<string, string>()
  const posts: AgentChatMessageInput[] = []
  const keys: string[] = []
  const seen = new Map<string, unknown>()
  const tasks = new Map<string, Task>()
  const task = draftFixture().task
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const list = (items: unknown[]) => ({
    items,
    nextCursor: null,
    totalCount: items.length,
    snapshotAt: draftNow,
  })
  const fixture = {
    chats,
    archived,
    tasks,
    previousQuestions: [] as (string | undefined)[],
    continuations: [] as (string | undefined)[],
    holdHistory: undefined as Promise<void> | undefined,
    holdBranch: undefined as Promise<void> | undefined,
    holdMatches: undefined as Promise<void> | undefined,
    excerptError: false,
    matchRequests: [] as string[],
    branchRequests: [] as string[],
    dropBranch: false,
    dropArchive: false,
    tools: withSearch ? [...tools, searchTool] : [...tools],
    models: [
      { id: modelId, provider: '测试服务', name: '通用模型 A' },
    ] as AgentCapabilities['models'],
    records,
    links,
    memories,
    projects,
    posts,
    keys,
    errors,
    fail: false,
    delay: false,
    waitForText: false,
    checking: false,
    answer: responseText,
    drop: false,
    present: false,
  }
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const method = request.method()
    const url = new URL(request.url())
    const path = url.pathname.slice('/api/v1'.length)
    const respond = (json: unknown, status = 200) =>
      route.fulfill(protocolResponse({ json, status }))
    const gone = () => route.fulfill(protocolResponse({ status: 204, body: '' }))
    const body = method === 'POST' || method === 'PATCH' ? request.postDataJSON() : null
    const [, prefix, kind, id, last] = path.split('/')
    const inArchive = url.searchParams.get('archived') === 'true'
    if (path === '/agent/capabilities')
      return respond({
        tools: fixture.tools.map((tool) =>
          tool.id === 'presentation'
            ? { ...tool, defaultEnabled: url.searchParams.get('target') === 'deck' }
            : tool
        ),
        models: fixture.models,
      })
    if (path === '/agent/projects' && method === 'GET') return respond({ items: projects })
    if (path === '/agent/projects' && method === 'POST') {
      const project = { ...body, revision: 1 }
      projects.unshift(project)
      return respond(project)
    }
    if (path === '/agent/memories' && method === 'GET')
      return respond({ items: memories, projectName: projects[0]?.name ?? null })
    if (path === '/agent/memories' && method === 'POST') {
      expect(publicValidator.check('AgentMemoryInput', body)).toEqual([])
      const value = {
        id: body.id,
        scope: body.scope,
        content: body.content,
        enabled: true,
        revision: 1,
        updatedAt: draftNow,
      }
      memories.unshift(value)
      return respond(value)
    }
    if (kind === 'memories' && id) {
      const existing = memories.find((m) => m.id === id)
      if (!existing || request.headers()['if-match'] !== '"' + existing.revision + '"')
        return respond(
          {
            requestId: randomUUID(),
            code: existing ? 'REVISION_MISMATCH' : 'RESOURCE_NOT_FOUND',
            message: '记忆已变更',
            retryable: false,
          },
          existing ? 412 : 404
        )
      expect(request.headers()['if-match']).toBe('"' + existing.revision + '"')
      if (method === 'DELETE') {
        memories.splice(memories.indexOf(existing), 1)
        return gone()
      }
      Object.assign(existing, body)
      existing.revision++
      return respond(existing)
    }
    if (path === '/agent/chat-matches' && method === 'GET') {
      const query = url.searchParams.get('query') ?? ''
      const project = url.searchParams.get('projectId')
      const ids = (url.searchParams.get('chatIds') ?? '').split(',')
      fixture.matchRequests.push(query)
      await fixture.holdMatches
      if (fixture.excerptError)
        return respond({ code: 'UNAVAILABLE', message: '暂时无法读取片段' }, 503)
      const results = chats.flatMap((chat) => {
        if (archived.has(chat.id) !== inArchive) return []
        if (!ids.includes(chat.id) || (project && project !== chat.projectId)) return []
        const history = records.get(chat.id) ?? []
        const row = history.findLast((m) => m.role !== 'system' && m.text.includes(query))
        if (!row) return []
        const pos = row.text.indexOf(query)
        const reply =
          row.role === 'user' && row.taskId
            ? history.findLast(
                (m) =>
                  m.role === 'assistant' && m.taskId === row.taskId && !m.stopped && !m.streaming
              )
            : undefined
        return [
          {
            id: row.id,
            role: row.role,
            createdAt: row.createdAt,
            chatId: chat.id,
            deckId: chat.deckId,
            proposal: null,
            text: row.text.slice(Math.max(0, pos - 28), pos + query.length + 52),
          },
          ...(reply ? [{ ...reply, text: reply.text.slice(0, 80) }] : []),
        ]
      })
      return respond(list(results))
    }
    if (path === '/agent/chats' && method === 'GET') {
      const query = url.searchParams.get('query') ?? ''
      const project = url.searchParams.get('projectId')
      return respond(
        list(
          chats.filter(
            (c) =>
              archived.has(c.id) === inArchive &&
              (!project || c.projectId === project) &&
              (c.title.includes(query) || records.get(c.id)?.some((m) => m.text.includes(query)))
          )
        )
      )
    }
    if (path === '/agent/chats' && method === 'POST') {
      const value = body as AgentChatInput
      expect(publicValidator.check('AgentChatInput', body)).toEqual([])
      const anchor = url.searchParams.get('fromReplyId')
      if (anchor) fixture.branchRequests.push(value.id)
      const previous = chats.find((c) => c.id === body.id)
      if (previous) return respond(previous)
      if (value.forkChatId) await fixture.holdBranch
      if (
        value.forkChatId &&
        chats.find((item) => item.id === value.forkChatId)?.activeTaskIds.length
      )
        return respond(
          {
            requestId: randomUUID(),
            code: 'CHAT_BRANCH_CONFLICT',
            message: '原对话已有运行中的回复',
            retryable: false,
          },
          409
        )
      const chat: AgentChat = {
        id: value.id,
        title: value.title,
        projectId: value.projectId ?? null,
        deckId: null,
        options: {},
        revision: 1,
        updatedAt: draftNow,
        activeTaskIds: [],
        pinned: false,
      }
      chats.unshift(chat)
      records.set(chat.id, [])
      if (anchor) {
        const history = [...records.values()].find((rows) => rows.some((row) => row.id === anchor))!
        const index = history.findIndex((row) => row.id === anchor)
        const source = history[index]!
        expect(source.role).toBe('assistant')
        const snapshot = history
          .slice(0, index + 1)
          .filter((row) => row.role !== 'system' && !row.stopped && !row.streaming)
          .map(({ role, text, createdAt }) => ({
            id: randomUUID(),
            role,
            text,
            chatId: chat.id,
            deckId: null,
            proposal: null,
            createdAt,
          }))
        records.set(chat.id, snapshot)
        links.set(
          chat.id,
          '</api/v1/agent/chats/' +
            source.chatId +
            '/messages#' +
            source.id +
            '>; rel="up"; anchor="#' +
            snapshot.at(-1)!.id +
            '"'
        )
        if (fixture.dropBranch) {
          fixture.dropBranch = false
          return route.abort('connectionreset')
        }
      }
      return respond(chat)
    }
    if (prefix === 'agent' && kind === 'chats' && id) {
      const chat = chats.find((c) => c.id === id)!
      if (!chat) return respond({ code: 'CHAT_NOT_FOUND', message: '对话不存在' }, 404)
      if (last === 'archive') {
        expect(method).toBe('PUT')
        expect(['true', 'false']).toContain(url.searchParams.get('archived'))
        if (request.headers()['if-match'] !== '"' + chat.revision + '"')
          return respond(
            {
              requestId: randomUUID(),
              code: 'PRECONDITION_FAILED',
              message: '对话已变更，请重新读取',
              retryable: false,
            },
            412
          )
        if (chat.activeTaskIds.length && inArchive)
          return respond({ code: 'CHAT_BUSY', message: '请先结束当前回复再归档对话' }, 409)
        if (inArchive !== archived.has(id)) chat.revision++
        if (inArchive) archived.add(id)
        else archived.delete(id)
        if (fixture.dropArchive) {
          fixture.dropArchive = false
          return route.abort('connectionreset')
        }
        return respond(chat)
      }
      if (last === 'messages') {
        const rows = records.get(id)!
        if (method === 'GET') {
          expect(url.searchParams.get('direction')).toBe('older')
          await fixture.holdHistory
          const end = Number(url.searchParams.get('cursor') ?? rows.length)
          const start = Math.max(0, end - Number(url.searchParams.get('limit')))
          const json = {
            ...list(rows.slice(start, end)),
            nextCursor: start ? String(start) : null,
          }
          const link = links.get(id)
          return link
            ? route.fulfill(protocolResponse({ json, headers: { Link: link } }))
            : respond(json)
        }
        const key = request.headers()['idempotency-key']!
        fixture.previousQuestions.push(request.headers()['x-aippt-after-message'])
        const continuation = request.headers()['x-aippt-continue-from']
        fixture.continuations.push(continuation)
        keys.push(key)
        if (seen.has(key)) return respond(seen.get(key), 202)
        if (continuation && rows.findLast((row) => row.role !== 'system')?.id !== continuation)
          return respond(
            {
              requestId: randomUUID(),
              code: 'CHAT_CONTINUE_CHANGED',
              message: '对话已有变化，未续写这段回答。请核对最新消息。',
              retryable: false,
            },
            409
          )
        const replaced = request.headers()['x-aippt-retry-of']
        if (replaced) {
          expect(rows.at(-1)?.role).toBe('user')
          expect(rows.at(-1)?.id).toBe(replaced)
          expect(rows.at(-1)?.text).toBe(body.text)
          rows.pop()
        }
        expect(publicValidator.check('AgentChatMessageInput', body)).toEqual([])
        posts.push(body)
        const taskId = randomUUID()
        const messageId = randomUUID()
        chat.revision++
        chat.options = body.agent ?? {}
        const msg = {
          id: messageId,
          taskId,
          chatId: id,
          deckId: null,
          createdAt: draftNow,
          proposal: null,
        }
        rows.push({
          ...msg,
          role: 'user',
          text: body.text,
          ...(body.attachmentIds?.length
            ? { attachments: ['原始预算.txt'], attachmentIds: body.attachmentIds }
            : {}),
        })
        if (fixture.delay) chat.activeTaskIds = [taskId]
        else if (fixture.present) chat.deckId = workspace.deck.id
        else if (!fixture.fail) {
          if (body.agent?.toolIds?.includes('web_search')) {
            rows.push({
              ...msg,
              id: randomUUID(),
              role: 'system',
              text: '已找到 2 个网页来源\n- [市区交通指南](https://docs.example.org/report%282027%29)\n- [公共假期公交安排](https://travel.example.org/bus)',
              activity: {
                label: '搜索网页',
                tool: 'search_web',
                status: 'completed',
                durationMs: 1325,
              },
            })
          }
          if (body.text.includes('记住'))
            rows.push({
              ...msg,
              id: randomUUID(),
              role: 'system',
              text: '建议保存记忆',
              activity: {
                label: '建议保存记忆',
                tool: 'suggest_memory',
                status: 'completed',
                memory: { scope: 'user', content: '偏好短句' },
              },
            })
          else
            rows.push({
              ...msg,
              id: randomUUID(),
              role: 'system',
              text: '已完成预算计算',
              activity: {
                label: '计算表达式',
                tool: 'calculate',
                status: 'completed',
                durationMs: 80,
              },
            })
          rows.push({ ...msg, id: randomUUID(), role: 'assistant', text: fixture.answer })
        }
        tasks.set(taskId, {
          ...task,
          id: taskId,
          createdAt: new Date().toISOString(),
          deckId: chat.deckId,
          revision: 2,
          state: fixture.fail
            ? 'failed'
            : fixture.checking
              ? 'waiting'
              : fixture.delay
                ? 'running'
                : 'succeeded',
          error: fixture.fail
            ? {
                requestId: messageId,
                code: 'AI_CANDIDATE_EXHAUSTED',
                message: '暂时无法回答，请重试。',
                retryable: true,
              }
            : null,
          eventCursor: 'cursor-a',
          waitReason: fixture.checking ? 'external_reconciliation' : null,
          allowedActions: fixture.delay ? ['cancel'] : [],
          progress: {
            phase: 'conversation',
            message: '正在回复…',
            pageProgress: null,
            totalUnits: 1,
            completedUnits: 0,
          },
        })
        const receipt = {
          requestId: messageId,
          resourceId: messageId,
          messageId,
          taskId,
          statusUrl: '/api/v1/tasks/' + taskId,
          resourceUrl: path,
        }
        seen.set(key, receipt)
        if (fixture.drop) {
          fixture.drop = false
          return route.abort()
        }
        return respond(receipt, 202)
      }
      if (method === 'GET')
        return route.fulfill(
          protocolResponse({
            json: chat,
            headers: {
              Link: '</api/v1/agent/chats?archived=' + archived.has(id) + '>; rel="collection"',
            },
          })
        )
      expect(request.headers()['if-match']).toBe('"' + chat.revision + '"')
      if (method === 'DELETE') {
        chats.splice(chats.indexOf(chat), 1)
        return gone()
      }
      Object.assign(chat, body)
      chat.revision++
      return respond(chat)
    }
    if (prefix === 'tasks' && kind && tasks.has(kind)) {
      const running = tasks.get(kind)!
      if (!id) {
        expect(publicValidator.check('Task', running)).toEqual([])
        return respond(running)
      }
      if (id === 'events') {
        const chat = chats.find((c) => c.activeTaskIds.includes(kind))

        expect(method).toBe('POST')
        expect(body.threadId).toBe(kind)
        expect(request.headers()['idempotency-key']).toBe(body.runId)
        expect(body.messages).toEqual([])
        // 延迟到停止请求，模拟连接正常但上游尚无首字。
        if (chat && fixture.waitForText) {
          await page.waitForRequest((next) => next.url().endsWith('/tasks/' + kind + '/controls'))
          return route.abort()
        }
        const messageId = randomUUID()
        const state = {
          type: 'STATE_SNAPSHOT',
          snapshot: { kind: 'resource.changed', resourceId: kind, revision: running.revision },
        }
        const events = [
          { type: 'RUN_STARTED', threadId: kind, runId: body.runId, protocolVersion: '1.0' },
          { type: 'MESSAGES_SNAPSHOT', messages: [] },
          state,
          ...(chat
            ? [
                {
                  type: 'TEXT_MESSAGE_START',
                  messageId,
                  role: 'assistant',
                  metadata: {
                    pagecraft: {
                      taskId: kind,
                      chatId: chat.id,
                      deckId: null,
                      createdAt: new Date().toISOString(),
                      proposal: null,
                      streaming: true,
                    },
                  },
                },
                { type: 'TEXT_MESSAGE_CONTENT', messageId, delta: '正在分析' },
                state,
                { type: 'TEXT_MESSAGE_CONTENT', messageId, delta: '用户增长的三项因素' },
                state,
              ]
            : []),
        ]
        return route.fulfill(
          protocolResponse({
            contentType: 'text/event-stream',
            body: events.map((v) => 'data: ' + JSON.stringify(v) + '\n\n').join(''),
          })
        )
      }
      if (id === 'controls') {
        running.state = 'cancelled'
        running.allowedActions = []
        running.revision++
        running.eventCursor = 'cursor-b'
        chats.forEach((chat) => {
          chat.activeTaskIds = chat.activeTaskIds.filter((t) => t !== kind)
        })
        return respond({
          commandId: body.commandId,
          taskId: kind,
          action: 'cancel',
          taskState: 'cancelled',
          taskRevision: running.revision,
          acceptedAt: draftNow,
        })
      }
    }
    return route.fallback()
  })
  await page.goto('/#/chat')
  await expect(input(page)).toBeVisible()
  return fixture
}
async function mockModelSettings(page: Page, manage: boolean) {
  const fixture = await setup(page, manage ? ['ai.manage'] : [])
  const providerId = randomUUID()
  const model = (name: string): AiModel => ({
    id: randomUUID(),
    revision: 1,
    scope: 'personal',
    workspaceId: null,
    access: 'owned',
    providerName: '测试服务',
    protocol: 'openai_compatible',
    providerId,
    modelKey: name,
    displayName: name,
    kind: 'language',
    apiMode: 'chat_completions',
    capabilities: ['text_input', 'text_output', 'tool_calling', 'streaming'],
    timeoutSeconds: 60,
    temperature: null,
    maxTokens: 8192,
    extraRetries: 0,
    parameters: {},
    embeddingSpaceId: null,
    enabled: true,
    availability: 'available',
    embeddingCompatibility: 'not_applicable',
    lastTest: null,
    deletedAt: null,
    createdAt: draftNow,
    updatedAt: draftNow,
    supportedParameters: [],
    deletionImpact: null,
    embeddingInputType: null,
    contextWindowTokens: 100000,
    tokenCountingMode: 'conservative_estimate',
    ownerId: draftIds.deck,
    visibility: 'private',
  })
  const first = model('基础模型')
  first.id = modelId
  const second = model('备用模型')
  const offline = model('暂停模型')
  offline.enabled = false
  offline.availability = 'disabled'
  const textOnly = model('无工具模型')
  textOnly.capabilities = ['text_input', 'text_output']
  const vision = model('图文模型')
  vision.capabilities.push('image_input')
  const models = [first, second, offline, textOnly, vision]
  const bind = (item: AiModel, i: number) => ({
    modelId: item.id,
    priority: i + 1,
    modelName: item.displayName,
    providerName: item.providerName,
    source: 'workspace' as const,
    extraRetries: 0,
    availability: item.availability,
  })
  const feature: AiFeature = {
    key: 'conversation',
    name: '对话助手',
    description: '通用对话和演示文稿',
    revision: 7,
    scope: 'personal',
    ownerId: draftIds.deck,
    workspaceId: null,
    failoverLimit: 3,
    maxTotalRequests: 8,
    bindings: [first, second, offline].map(bind),
  }
  const requests: { etag?: string; ids: string[] }[] = []
  await page.route('**/api/v1/ai/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const reply = (json: unknown, status = 200) => route.fulfill(protocolResponse({ json, status }))
    if (url.pathname.endsWith('/features')) return reply({ items: [feature] })
    if (url.pathname.endsWith('/models')) {
      const more = url.searchParams.get('cursor') === 'next-models'
      return reply({
        items: more ? [vision] : models.slice(0, 4),
        nextCursor: more ? null : 'next-models',
        totalCount: 5,
        snapshotAt: draftNow,
      })
    }
    if (!url.pathname.endsWith('/conversation/bindings')) return route.fallback()
    expect(request.method()).toBe('PUT')
    const body = request.postDataJSON()
    expect(publicValidator.check('AiBindingsInput', body)).toEqual([])
    const ids = body.bindings.map((item: { modelId: string }) => item.modelId) as string[]
    expect(body.bindings).toEqual(ids.map((modelId, i) => ({ modelId, priority: i + 1 })))
    const etag = request.headers()['if-match']
    requests.push({ etag, ids })
    if (etag !== '"' + feature.revision + '"')
      return reply(
        {
          requestId: randomUUID(),
          code: 'REVISION_MISMATCH',
          message: '设置已变更',
          retryable: false,
        },
        412
      )
    const chosen = ids.map((id) => models.find((m) => m.id === id)!)
    feature.bindings = chosen.map(bind)
    feature.revision++
    fixture.models = chosen
      .filter((m) => m.enabled)
      .map((m) => ({
        id: m.id,
        provider: m.providerName,
        name: m.displayName,
        imageInput: m.capabilities.includes('image_input'),
      }))
    return reply(feature)
  })
  await input(page).fill('配置模型时保留此草稿')
  await buttons(page, '选择模型，自动选择').click()
  await buttons(page, manage ? '配置对话模型' : '查看对话模型').click()
  const section = page.getByRole('region', { name: '对话助手' })
  await expect(section.getByRole('listitem')).toHaveCount(3)
  return { fixture, section, feature, requests, first, second, offline, vision }
}

test('模型配置支持完整候选顺序、分页添加、并发保护，返回对话保留草稿并更新列表', async ({
  page,
}, info) => {
  const { fixture, section, feature, requests, first, second, offline, vision } =
    await mockModelSettings(page, true)
  const select = section.getByRole('combobox', { name: '添加模型到 对话助手' })
  const items = section.getByRole('listitem')
  await expect(items.last()).toContainText('模型停用')
  await expect(select).toBeDisabled()
  await buttons(page, '加载更多模型').click()
  await expect(select).toBeEnabled()
  await expect(select.locator('option')).toHaveCount(2)
  await expect(select.locator('option').last()).toContainText('图文模型 · 测试服务 · 可读图')
  await select.selectOption(vision.id)
  await expect(items).toHaveCount(4)
  await buttons(page, '上移 图文模型').focus()
  for (let i = 0; i < 3; i++) await page.keyboard.press('Enter')
  await expect(items.first()).toContainText('图文模型')
  await expect(buttons(page, '下移 图文模型')).toBeFocused()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: '刷新', exact: true }).click()
  await expect(page.getByText('刷新会放弃本页尚未保存的修改。')).toBeVisible()
  await buttons(page, '取消').click()
  await expect(items).toHaveCount(4)
  await page.screenshot({ path: info.outputPath('model-order.png') })
  feature.revision++
  await buttons(page, '保存').click()
  await expect(page.getByText(/设置已在别处修改/)).toBeVisible()
  await expect(items.first()).toContainText('图文模型')
  expect(requests).toEqual([{ etag: '"7"', ids: [vision.id, first.id, second.id, offline.id] }])
  await dialog.getByRole('button', { name: '刷新', exact: true }).click()
  await buttons(page, '放弃修改并刷新').click()
  await expect(items).toHaveCount(3)
  await buttons(page, '移除 备用模型').click()
  await expect(buttons(page, '上移 暂停模型')).toBeFocused()
  await buttons(page, '还原').click()
  await expect(items).toHaveCount(3)
  await buttons(page, '加载更多模型').click()
  await select.selectOption(vision.id)
  await buttons(page, '移除 暂停模型').click()
  await buttons(page, '保存').click()
  await expect(section.getByText('已保存', { exact: true })).toBeVisible()
  expect(requests.at(-1)).toEqual({ etag: '"8"', ids: [first.id, second.id, vision.id] })
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(input(page)).toHaveValue('配置模型时保留此草稿')
  await buttons(page, '选择模型，自动选择').click()
  await page.getByRole('button', { name: /图文模型.*可读图/ }).click()
  await expect(buttons(page, '选择模型，图文模型')).toBeVisible()
  expect(fixture.errors).toEqual([])
})

test('模型列表只读账号可确认当前模型和停用原因', async ({ page }) => {
  const { fixture, section, requests } = await mockModelSettings(page, false)
  await expect(section).toContainText('修改请联系配置管理员')
  await expect(section).toContainText('模型停用')
  await expect(section.getByRole('button')).toHaveCount(0)
  await expect(section.getByRole('combobox')).toHaveCount(0)
  expect(requests).toHaveLength(0)
  expect(fixture.errors).toEqual([])
})

test('联网搜索凭证区分读取错误与未配置，只读账号不显示写入控件', async ({ page }) => {
  const fixture = await setup(page, ['source.search'], false, ['runtime.read'])
  let reads = 0
  await page.route('**/api/v1/search/providers/brave', async (route) => {
    expect(route.request().method()).toBe('GET')
    if (!reads++)
      return route.fulfill(
        protocolResponse({ status: 503, json: { code: 'UNAVAILABLE', message: '配置读取失败' } })
      )
    return route.fulfill(
      protocolResponse({
        json: {
          provider: 'brave',
          configured: true,
          enabled: false,
          hint: '…1234',
          revision: 2,
          updatedAt: draftNow,
        },
      })
    )
  })
  await buttons(page, '选择工具').click()
  await buttons(page, '联网搜索设置').click()
  await expect(page.getByRole('heading', { name: '联网搜索设置', exact: true })).toBeVisible()
  await expect(page.getByText('查看搜索服务的配置状态。')).toBeVisible()
  const panel = page.getByRole('region', { name: 'Brave Search API' })
  await expect(panel.getByRole('alert')).toContainText('配置读取失败')
  await expect(panel).not.toContainText('未配置')
  await buttons(page, '重试').click()
  await expect(panel).toContainText('当前账号只能查看')
  await expect(panel).toContainText('已关闭')
  await expect(panel.getByRole('switch')).toHaveCount(0)
  await expect(panel.getByLabel('Brave Search API 密钥')).toHaveCount(0)
  await expect(buttons(page, '保存配额')).toHaveCount(0)
  expect(reads).toBe(2)
  expect(fixture.errors).toEqual([])
})

test('工具内设置联网搜索，凭证冲突后核对版本，返回保留草稿并仅手动开启', async ({ page }, info) => {
  const fixture = await setup(page, ['source.search'], false, ['runtime.read', 'runtime.manage'])
  const credential = {
    provider: 'brave',
    configured: false,
    enabled: false,
    hint: null,
    revision: 2,
    updatedAt: draftNow,
  }
  const revisions: string[] = []
  await page.route('**/api/v1/search/providers/brave', async (route) => {
    const request = route.request()
    if (request.method() === 'PATCH') {
      const version = request.headers()['if-match']!
      revisions.push(version)
      expect(request.postDataJSON()).toEqual({ enabled: true, apiKey: 'fixture-search-test' })
      if (version !== '"' + credential.revision + '"')
        return route.fulfill(
          protocolResponse({
            status: 412,
            json: { code: 'REVISION_MISMATCH', message: '配置已更新' },
          })
        )
      credential.revision++
      credential.enabled = credential.configured = true
      fixture.tools.push(searchTool)
    }
    return route.fulfill(
      protocolResponse({ json: credential, headers: { ETag: '"' + credential.revision + '"' } })
    )
  })
  await input(page).fill('帮我搜索周末的公交安排')
  await buttons(page, '选择工具').click()
  await buttons(page, '联网搜索设置').press('Enter')
  const panel = page.getByRole('region', { name: 'Brave Search API' })
  const toggle = panel.getByRole('switch')
  const key = panel.getByLabel('Brave Search API 密钥')
  const save = buttons(page, '保存凭证')
  await expect(panel).toContainText('未配置')
  await toggle.click()
  await expect(save).toBeDisabled()
  await key.fill('fixture-search-test')
  credential.revision++
  await save.click()
  await expect(panel.getByRole('alert')).toContainText('其他人已更改配置')
  await expect(toggle).not.toBeChecked()
  await expect(key).toHaveValue('fixture-search-test')
  await toggle.click()
  await save.click()
  await expect(panel).toContainText('联网搜索设置已保存')
  await expect(panel).toContainText('已启用')
  await expect(key).toHaveValue('')
  expect(revisions).toEqual(['"2"', '"3"'])
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    await expect(save).toBeInViewport()
    await page.screenshot({
      animations: 'disabled',
      path: info.outputPath('search-settings-' + width + '-' + height + '.png'),
    })
  }
  await buttons(page, '关闭设置窗口').click()
  await expect(buttons(page, '本次联网搜索')).toHaveAttribute('aria-pressed', 'false')
  await expect(input(page)).toHaveValue('帮我搜索周末的公交安排')
  expect(fixture.posts).toHaveLength(0)
  expect(fixture.errors).toEqual([])
})

test('联网搜索限单次发送，保留可核对来源，重开草稿和历史时默认关闭', async ({ page }, info) => {
  const fixture = await setup(page, [], true)
  fixture.answer = '工作日首班车是 6 点。假日请参考公交安排。'
  const web = buttons(page, '本次联网搜索')
  await expect(web).toHaveAttribute('aria-pressed', 'false')
  await web.focus()
  await web.press('Space')
  await expect(web).toHaveAttribute('aria-pressed', 'true')
  await expect(buttons(page, '选择工具')).toHaveText('工具')
  await expect(page.getByText(/仅本次允许向 Brave/)).toBeVisible()
  await input(page).fill('帮我查一下市区交通指南和公共假期公交安排')
  await page.reload()
  await expect(input(page)).toHaveValue('帮我查一下市区交通指南和公共假期公交安排')
  await expect(web).toHaveAttribute('aria-pressed', 'false')
  await buttons(page, '选择工具').click()
  await page
    .getByRole('region', { name: '专项任务' })
    .getByRole('checkbox', { name: '联网搜索', exact: true })
    .check()
  await buttons(page, '完成').click()
  await expect(web).toHaveAttribute('aria-pressed', 'true')
  await page.setViewportSize({ width: 1440, height: 800 })
  await page.screenshot({ animations: 'disabled', path: info.outputPath('web-on.png') })
  await input(page).press('Enter')
  const list = page.getByRole('list', { name: '网页来源' })
  const source = list.getByRole('link').first()
  await expect(source).toBeVisible()
  await expect(source).toHaveAttribute('href', 'https://docs.example.org/report%282027%29')
  await expect(source).toHaveAttribute('rel', 'noopener noreferrer')
  await expect(source).toHaveAttribute('target', '_blank')
  const domain = source.getByText('docs.example.org')
  expect(await domain.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await expect(list.getByRole('link')).toHaveCount(2)
  await expect(page.getByText('已完成预算计算')).toBeVisible()
  await expect(web).toHaveAttribute('aria-pressed', 'false')
  expect(fixture.posts[0]?.agent?.toolIds).toContain('web_search')
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    await expect(input(page)).toBeInViewport()
    await expect(source).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await page.screenshot({
      animations: 'disabled',
      path: info.outputPath(`web-${width}-${height}.png`),
    })
  }
  await page.reload()
  await expect(source).toBeVisible()
  await expect(web).toHaveAttribute('aria-pressed', 'false')
  await input(page).fill('用一句话概括')
  await input(page).press('Enter')
  await expect.poll(() => fixture.posts.length).toBe(2)
  expect(fixture.posts[1]?.agent?.toolIds).not.toContain('web_search')
  expect(fixture.posts[1]?.agent?.toolIds).toContain('calculator')
  await expect(page.getByRole('article')).toHaveCount(2)
  await expect(list).toHaveCount(1)
  expect(fixture.errors).toEqual([])
})

test('通用入口、多轮工具选择、富文本回复、历史搜索与编辑分支', async ({ page }, info) => {
  test.setTimeout(90000)
  const fixture = await setup(page)
  await expect(buttons(page, '本次联网搜索')).toHaveCount(0)
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    await expect(input(page)).toBeInViewport()
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    await page.screenshot({
      animations: 'disabled',
      path: info.outputPath(`welcome-${width}-${height}.png`),
    })
  }
  await buttons(page, '选择工具').click()
  await expect(page.getByRole('heading', { name: '对话工具' })).toBeInViewport({ ratio: 1 })
  await expect(buttons(page, '完成')).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('heading', { name: '专项任务' })).toBeVisible()
  await expect(page.getByRole('checkbox', { name: '演示文稿' })).not.toBeChecked()
  await expect(page.getByRole('checkbox', { name: '计算器' })).toBeChecked()
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  await page.screenshot({ animations: 'disabled', path: info.outputPath('tools.png') })
  await buttons(page, '完成').click()
  await expect(buttons(page, '制作 PPT')).toBeVisible()
  await page.getByRole('button', { name: /选择模型/ }).click()
  await page.getByRole('button', { name: /通用模型 A/ }).click()
  await input(page).fill('如何安排 12 万元的项目预算？')
  await input(page).dispatchEvent('keydown', { key: 'Enter', isComposing: true })
  expect(fixture.posts).toHaveLength(0)
  await input(page).press('Enter')
  await expect(page.getByRole('table')).toBeVisible()
  expect(fixture.posts[0]?.agent?.toolIds).toBeUndefined()
  expect(fixture.posts[0]?.agent?.modelId).toBe(modelId)
  await expect(buttons(page, '复制代码')).toBeVisible()
  await expect(page.getByText('已完成预算计算')).toBeVisible()
  await expect(input(page)).toBeFocused()
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    await expect(input(page)).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    await page.screenshot({
      animations: 'disabled',
      path: info.outputPath(`chat-${width}-${height}.png`),
    })
  }
  await input(page).fill('再给我两点建议')
  await page
    .getByRole('article')
    .getByText('12 万元', { exact: true })
    .evaluate((text) => {
      const range = document.createRange()
      range.selectNodeContents(text)
      window.getSelection()?.removeAllRanges()
      window.getSelection()?.addRange(range)
    })
  await buttons(page, '引用追问').click()
  await expect(input(page)).toHaveValue('> 12 万元\n\n再给我两点建议')
  await expect(input(page)).toBeFocused()
  await input(page).press('Enter')
  await expect(page.getByRole('table')).toHaveCount(2)
  expect(fixture.chats).toHaveLength(1)
  await buttons(page, '编辑并重发').last().click()
  const edit = page.getByRole('textbox', { name: '编辑提问' })
  await edit.fill('假设预算翻倍呢？')
  await edit.press('Enter')
  await expect.poll(() => fixture.chats.length).toBe(2)
  await expect(page.getByRole('table')).toHaveCount(1)
  await page.getByRole('searchbox', { name: '搜索对话' }).fill('项目预算')
  await expect(
    page
      .getByRole('complementary', { name: '对话历史' })
      .getByRole('button', { name: '假设预算翻倍呢？', exact: true })
  ).toHaveCount(0)
  await buttons(page, '如何安排 12 万元的项目预算？').click()
  await expect(page.getByRole('table')).toHaveCount(2)
  await buttons(page, '更多操作 如何安排 12 万元的项目预算？').focus()
  await page.keyboard.press('Enter')
  await page.getByRole('menuitem', { name: '置顶' }).click()
  await expect.poll(() => fixture.chats[1]?.pinned).toBe(true)
  await input(page).fill('先保留这段输入')
  await page.reload()
  await expect(input(page)).toHaveValue('先保留这段输入')
  expect(fixture.errors).toEqual([])
})
test('归档后能搜索原文、键盘撤销和恢复，刷新不丢当前项目和草稿', async ({ page }, info) => {
  const fixture = await setup(page)
  const project = { id: randomUUID(), name: '周末活动', revision: 1 }
  fixture.projects.push(project)
  await page.reload()
  await buttons(page, project.name).first().click()
  fixture.answer = '观鸟导览安排在清晨六点，带上望远镜。'
  const title = '安排一次观鸟活动'
  await input(page).fill(title)
  await input(page).press('Enter')
  await expect(buttons(page, '重新生成回复')).toBeVisible()
  const chat = fixture.chats[0]!
  const row = page.locator('[data-chat-id="' + chat.id + '"]')
  const more = buttons(page, '更多操作 ' + title)
  const archive = async (name: string) => {
    await more.focus()
    await page.keyboard.press('Enter')
    const action = page.getByRole('menuitem', { name, exact: true })
    await action.focus()
    await page.keyboard.press('Enter')
    await expect(row).toHaveCount(0)
  }
  const draft = '继续比较两条观鸟路线'
  await input(page).fill(draft)
  await archive('归档')
  await expect(buttons(page, '撤销')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(row).toBeFocused()
  expect(fixture.archived.size).toBe(0)
  await archive('归档')
  await expect(input(page)).toHaveValue(draft)
  await page.reload()
  await expect(input(page)).toHaveValue(draft)
  await expect(page.getByRole('log')).toContainText(fixture.answer)
  await expect(row).toHaveCount(0)
  const search = page.getByRole('searchbox', { name: '搜索对话' })
  await search.fill('望远镜')
  await expect(page.getByText('没有找到相关对话')).toBeVisible()
  await buttons(page, '已归档').click()
  await expect(search).toBeFocused()
  await expect(row.locator('mark')).toHaveText('望远镜')
  await expect(page.getByRole('heading', { name: '已归档 · 周末活动 · 1' })).toBeVisible()
  await buttons(page, '全部对话').click()
  await expect(row.locator('mark')).toHaveText('望远镜')
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    await expect(row).toBeInViewport()
    await expect(input(page)).toBeInViewport()
    await page.screenshot({ path: info.outputPath('archive-' + width + '-' + height + '.png') })
  }
  await search.press('ArrowDown')
  await expect(row).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('log').locator('.match')).toContainText('望远镜')
  await archive('取消归档')
  await expect(page.getByText('已恢复对话', { exact: false })).toBeVisible()
  await buttons(page, '返回对话历史').click()
  await expect(row.locator('mark')).toHaveText('望远镜')
  await expect(input(page)).toHaveValue(draft)
  expect(chat.projectId).toBe(project.id)
  expect(fixture.archived.size).toBe(0)
  expect(fixture.posts.length).toBe(1)
  expect(fixture.errors).toEqual([])
})
test('归档和撤销丢失响应时只读核实原对话，保留焦点与草稿且不重复写入', async ({ page }) => {
  const fixture = await setup(page)
  const title = '项目里程碑清单'
  await input(page).fill(title)
  await input(page).press('Enter')
  await expect(buttons(page, '重新生成回复')).toBeVisible()
  const chat = fixture.chats[0]!
  const path = '/api/v1/agent/chats/' + chat.id
  const writes: string[] = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.pathname === path + '/archive') writes.push(request.method() + url.search)
  })
  const draft = '明天继续整理'
  await input(page).fill(draft)
  fixture.dropArchive = true
  await buttons(page, '更多操作 ' + title).click()
  await page.getByRole('menuitem', { name: '归档', exact: true }).click()
  await expect(buttons(page, '撤销')).toBeFocused()
  expect(fixture.archived.has(chat.id)).toBe(true)
  fixture.dropArchive = true
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-chat-id="' + chat.id + '"]')).toBeFocused()
  expect(fixture.archived.has(chat.id)).toBe(false)
  await expect(input(page)).toHaveValue(draft)
  expect(writes).toEqual(['PUT?archived=true', 'PUT?archived=false'])
  expect(fixture.posts).toHaveLength(1)
  expect(fixture.errors).toEqual([])
})

test('归档遇到其他窗口的修订会重新读取，正在回复时不可归档', async ({ page }) => {
  const fixture = await setup(page)
  const title = '协同修改确认'
  await input(page).fill(title)
  await input(page).press('Enter')
  await expect(buttons(page, '重新生成回复')).toBeVisible()
  await input(page).fill('下一次追问')
  const more = buttons(page, '更多操作 ' + title)
  await more.click()
  const chat = fixture.chats[0]!
  chat.revision++
  chat.activeTaskIds = [randomUUID()]
  await page.getByRole('menuitem', { name: '归档', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('对话已变更')
  await more.click()
  await expect(page.getByRole('menuitem', { name: '回复结束后可归档' })).toBeDisabled()
  await page.keyboard.press('Escape')
  expect(fixture.archived.size).toBe(0)
  await expect(input(page)).toHaveValue('下一次追问')
  expect(fixture.errors).toEqual([])
})

test('从较早回复开启同项目对话，保留两边的草稿，返回原回答无需重新生成', async ({ page }, info) => {
  const fixture = await setup(page)
  const project = { id: randomUUID(), name: '周末餐单', revision: 1 }
  fixture.projects.push(project)
  await page.reload()
  await buttons(page, project.name).first().click()
  fixture.answer = '早餐可以吃鸡蛋和面包。'
  await input(page).fill('准备明天的早餐')
  await input(page).press('Enter')
  await expect(buttons(page, '从此处开启新对话')).toBeVisible()
  fixture.answer = '晚餐煮番茄汤。'
  await input(page).fill('晚饭吃什么')
  await input(page).press('Enter')
  await expect(buttons(page, '从此处开启新对话')).toHaveCount(2)
  const original = fixture.chats[0]!
  const source = fixture.records.get(original.id)!.find((row) => row.role === 'assistant')!
  await input(page).fill('原对话草稿')
  await buttons(page, '从此处开启新对话').first().focus()
  await page.keyboard.press('Enter')
  const back = buttons(page, '查看原对话')
  await expect(back).toBeVisible()
  const branch = fixture.chats[0]!
  expect(fixture.branchRequests).toEqual([branch.id])
  expect(branch.projectId).toBe(project.id)
  expect(branch.id).not.toBe(original.id)
  expect(fixture.posts).toHaveLength(2)
  const log = page.getByRole('log')
  await expect(log).toContainText('早餐可以吃鸡蛋和面包。')
  await expect(log).not.toContainText('番茄汤')
  await expect(log).not.toContainText('已完成预算计算')
  await expect(input(page)).toHaveValue('')
  await expect(input(page)).toBeFocused()
  await input(page).fill('新分支草稿')
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    await expect(back).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await page.screenshot({
      animations: 'disabled',
      path: info.outputPath('branch-' + width + '-' + height + '.png'),
    })
  }
  await page.reload()
  await expect(input(page)).toHaveValue('新分支草稿')
  await back.click()
  await expect(input(page)).toHaveValue('原对话草稿')
  await expect(log.locator('[data-message-id="' + source.id + '"]')).toBeInViewport()
  await expect(log).toContainText('番茄汤')
  await buttons(page, branch.title).click()
  await expect(input(page)).toHaveValue('新分支草稿')
  await expect(back).toBeVisible()
  await input(page).press('Enter')
  await expect.poll(() => fixture.posts.length).toBe(3)
  expect(fixture.records.get(original.id)).toHaveLength(6)
  expect(fixture.errors).toEqual([])
})

test('创建分支收到回执后暂存失败仍可阅读，恢复输入后能刷新并保留草稿', async ({ page }) => {
  const fixture = await setup(page)
  fixture.answer = '建议选周六上午。'
  await input(page).fill('周末读书会时间')
  await input(page).press('Enter')
  await expect(buttons(page, '从此处开启新对话')).toBeVisible()
  await page.evaluate(() => {
    const save = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      const previous = this.getItem(key)
      if (previous?.includes('"branch":') && !value.includes('"branch":')) {
        Storage.prototype.setItem = save
        throw new DOMException('暂存空间不足', 'QuotaExceededError')
      }
      save.call(this, key, value)
    }
  })
  await buttons(page, '从此处开启新对话').click()
  await expect(page.getByRole('alert')).toContainText('分支已创建')
  await expect(page.getByRole('log')).toContainText(fixture.answer)
  await input(page).fill('我还需要看书单')
  await page.reload()
  await expect(input(page)).toHaveValue('我还需要看书单')
  await expect(buttons(page, '查看原对话')).toBeVisible()
  expect(fixture.branchRequests).toEqual([fixture.chats[0]!.id])
  expect(fixture.posts).toHaveLength(1)
  expect(fixture.errors).toEqual([])
})

test('开启分支回执丢失后刷新沿用创建身份，不发新消息或产生第二条分支', async ({ page }) => {
  const fixture = await setup(page)
  fixture.answer = '把书按颜色排列。'
  await input(page).fill('整理书架')
  await input(page).press('Enter')
  fixture.dropBranch = true
  await buttons(page, '从此处开启新对话').click()
  await expect(buttons(page, '重新加载')).toBeVisible()
  const created = fixture.chats[0]!.id
  await page.reload()
  await expect(buttons(page, '查看原对话')).toBeVisible()
  expect(fixture.branchRequests).toEqual([created, created])
  expect(fixture.posts).toHaveLength(1)
  expect(fixture.chats).toHaveLength(2)
  expect(fixture.errors).toEqual([])
})

test('改写问题遇到分支冲突时，原对话和同项目新对话各自保留草稿与附件', async ({ page }) => {
  const fixture = await setup(page)
  const project = { id: randomUUID(), name: '周末课程', revision: 1 }
  fixture.projects.push(project)
  await page.reload()
  await buttons(page, project.name).first().click()
  await input(page).fill('安排摄影课')
  await input(page).press('Enter')
  await expect(buttons(page, '编辑并重发')).toBeVisible()
  const original = fixture.chats[0]!
  await input(page).fill('原对话的下一问')
  await buttons(page, '新对话').click()
  await input(page).fill('另一份新对话草稿')
  await page.evaluate(
    (files) => {
      for (const { thread, assetId, filename } of files) {
        const key = Object.keys(sessionStorage).find((name) => name.endsWith(':' + thread))!
        const draft = JSON.parse(sessionStorage.getItem(key)!)
        draft.files = [{ assetId, filename }]
        sessionStorage.setItem(key, JSON.stringify(draft))
      }
    },
    [
      { thread: 'new/' + project.id, assetId: randomUUID(), filename: '独立课表.txt' },
      { thread: original.id, assetId: randomUUID(), filename: '摄影安排.txt' },
    ]
  )
  await buttons(page, original.title).click()
  await expect(buttons(page, '移除附件 摄影安排.txt')).toBeVisible()
  await buttons(page, '编辑并重发').click()
  await page.getByRole('textbox', { name: '编辑提问' }).fill('改成周日的摄影课')
  // 模拟原对话在另一个窗口刚开始回复，创建分支的事务先看到了冲突。
  original.activeTaskIds = [randomUUID()]
  let release!: () => void
  fixture.holdBranch = new Promise<void>((resolve) => {
    release = resolve
  })
  try {
    await buttons(page, '作为分支发送').click()
    await expect(input(page)).toHaveValue('')
    await input(page).fill('等待回执时写下的问题')
  } finally {
    release()
  }
  await expect(page.getByRole('alert')).toContainText('原对话已有运行中的回复')
  original.activeTaskIds = []
  await expect(input(page)).toHaveValue('原对话的下一问')
  await expect(page.getByText('未发送消息 · 改成周日的摄影课')).toBeVisible()
  await page.reload()
  await expect(input(page)).toHaveValue('原对话的下一问')
  await expect(buttons(page, '移除附件 摄影安排.txt')).toBeVisible()
  await input(page).clear()
  await buttons(page, '恢复到输入框').click()
  await expect(input(page)).toHaveValue('改成周日的摄影课')
  await expect(page.getByText('未发送消息 · 等待回执时写下的问题')).toBeVisible()
  await input(page).clear()
  await buttons(page, '恢复到输入框').click()
  await expect(input(page)).toHaveValue('等待回执时写下的问题')
  await buttons(page, '新对话').click()
  await expect(input(page)).toHaveValue('另一份新对话草稿')
  await expect(buttons(page, '移除附件 独立课表.txt')).toBeVisible()
  expect(fixture.posts).toHaveLength(1)
  expect(fixture.errors).toEqual([])
})

test('重新生成后能双向切换版本、各存草稿，搜索会翻页并高亮更早的正文', async ({ page }) => {
  const fixture = await setup(page)
  await input(page).fill('摄影周计划')
  await input(page).press('Enter')
  await expect(buttons(page, '重新生成回复')).toBeVisible()
  const one = fixture.chats[0]!.id
  await input(page).fill('保留第一版')
  await buttons(page, '重新生成回复').click()
  await expect.poll(() => fixture.posts.length).toBe(2)
  await expect(buttons(page, '重新生成回复')).toBeVisible()
  const two = fixture.chats[0]!.id
  const rows = fixture.records.get(one)!
  const head = rows[0]!
  const question = fixture.records.get(two)![0]!
  const link = (dest: Message, anchor: Message, relation: 'prev' | 'next', position: number) =>
    '</api/v1/agent/chats/' +
    dest.chatId +
    '/messages#' +
    dest.id +
    '>; rel="' +
    relation +
    '"; anchor="#' +
    anchor.id +
    '"; position=' +
    position +
    '; total=2'
  fixture.links.set(one, link(question, head, 'next', 1))
  fixture.links.set(two, link(head, question, 'prev', 2))
  rows.unshift(
    ...Array.from({ length: 130 }, (_, i): Message => ({
      ...head,
      id: randomUUID(),
      taskId: randomUUID(),
      text: i === 0 || i === 65 ? '云杉摄影社第' + (i + 1) + '期' : '第' + (i + 1) + '条旧消息',
    }))
  )
  await input(page).fill('保留第二版')
  await page.reload()
  await buttons(page, '上一个版本').click()
  await expect(input(page)).toHaveValue('保留第一版')
  await expect(buttons(page, '上一个版本')).toBeDisabled()
  await buttons(page, '下一个版本').focus()
  await page.keyboard.press('Enter')
  await expect(input(page)).toHaveValue('保留第二版')
  await expect(buttons(page, '下一个版本')).toBeDisabled()
  await page.keyboard.press('Control+k')
  const search = page.getByRole('searchbox', { name: '搜索对话' })
  await search.fill('云杉摄影社')
  await search.press('Enter')
  const selected = page.getByRole('log').locator('.match')
  await expect(selected).toContainText('第66期')
  await expect(selected).toBeInViewport()
  await buttons(page, '上一条匹配').click()
  await expect(selected).toContainText('第1期')
  await expect(selected).toBeInViewport()
  expect(await page.evaluate(() => CSS.highlights.get('chat-match')?.size)).toBe(2)
  expect(await page.evaluate(() => CSS.highlights.get('chat-current')?.size)).toBe(1)
  await buttons(page, '下一条匹配').click()
  await expect(selected).toContainText('第66期')
  await buttons(page, '关闭对话内搜索').click()
  expect(await page.evaluate(() => CSS.highlights.has('chat-match'))).toBe(false)
  expect(fixture.posts).toHaveLength(2)
  expect(fixture.errors).toEqual([])
})
test('搜索同名对话时按原文片段和项目辨认，方向键选择并直达四页前的回答', async ({ page }, info) => {
  const fixture = await setup(page)
  const title = '读书会春季活动计划'
  const term = '栀子花'
  const project = { id: randomUUID(), name: '春季共读', revision: 1 }
  fixture.projects.push(project)
  const ids = [randomUUID(), randomUUID(), randomUUID()]
  const replies = [
    '选定栀子花作为共读会的主视觉，封面沿用上一季的版式。',
    '散场前把栀子花交给志愿者，随后归还借用的花瓶。',
    '栀子花展期延长到本月末，周三前更新日程。',
  ]
  for (const [i, id] of ids.entries()) {
    fixture.chats.push({
      id,
      title,
      projectId: i === 1 ? project.id : null,
      deckId: null,
      pinned: false,
      activeTaskIds: [],
      revision: 1,
      updatedAt: draftNow,
      options: {},
    })
    const first: Message = {
      id: randomUUID(),
      role: 'assistant',
      text: replies[i]!,
      chatId: id,
      deckId: null,
      createdAt: draftNow,
      proposal: null,
    }
    fixture.records.set(id, [
      first,
      ...Array.from({ length: i === 1 ? 253 : 2 }, (_, n): Message => ({
        ...first,
        id: randomUUID(),
        role: 'user',
        text: '第 ' + (n + 1) + ' 条活动细节',
      })),
    ])
  }
  await page.reload()
  await input(page).fill('当前草稿不能覆盖')
  await page.keyboard.press('Control+k')
  const search = page.getByRole('searchbox', { name: '搜索对话' })
  await expect(search).toBeFocused()
  await search.fill(term)
  const rows = buttons(page, title)
  await expect(rows).toHaveCount(3)
  await expect(rows.nth(1)).toContainText(replies[1]!)
  await expect(rows.nth(1)).toContainText(project.name)
  await expect(rows.nth(1).locator('mark')).toHaveText(term)
  await search.press('ArrowDown')
  await expect(rows.first()).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(rows.nth(1)).toBeFocused()
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    await expect(rows.nth(1)).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await page.screenshot({
      animations: 'disabled',
      path: info.outputPath('results-' + width + '-' + height + '.png'),
    })
  }
  expect(fixture.matchRequests).toEqual([term])
  await page.keyboard.press('Enter')
  const active = page.getByRole('log').locator('.match')
  await expect(active).toContainText(replies[1]!)
  await expect(active).toBeInViewport()
  await expect(page).toHaveURL(new RegExp('chat\\?id=' + ids[1] + '$'))
  await expect(page.getByRole('searchbox', { name: '在对话中查找' })).toHaveValue(term)
  expect(await page.evaluate(() => CSS.highlights.get('chat-current')?.size)).toBe(1)
  await expect(rows).toHaveCount(1)
  await buttons(page, '全部对话').click()
  await expect(rows).toHaveCount(3)
  await buttons(page, '仅本项目').click()
  await expect(rows).toHaveCount(1)
  await search.press('ArrowDown')
  await page.keyboard.press('Escape')
  await expect(search).toBeFocused()
  await expect(search).toHaveValue('')
  await buttons(page, '全部对话').click()
  await expect(input(page)).toHaveValue('当前草稿不能覆盖')
  expect(fixture.posts).toHaveLength(0)
  expect(fixture.errors).toEqual([])
})

test('搜索重复的提问时展示同轮回答，进入后仍选中原问题', async ({ page }) => {
  const fixture = await setup(page)
  const question = '加上运费是多少'
  for (const answer of ['2090 元', '2280 元']) {
    fixture.answer = answer
    await input(page).fill(question)
    await input(page).press('Enter')
    await expect(page.getByRole('log')).toContainText(answer)
    await buttons(page, '新对话').click()
  }
  const search = page.getByRole('searchbox', { name: '搜索对话' })
  await search.fill('运费')
  const rows = page.locator('[data-chat-result]')
  await expect(rows).toHaveCount(2)
  const result = rows.filter({ hasText: '2090 元' })
  await expect(result).toContainText(question)
  await expect(rows.filter({ hasText: '2280 元' })).toHaveCount(1)
  await result.click()
  await expect(page.getByRole('log').locator('.match')).toContainText(question)
  await expect(page.getByRole('log')).toContainText('2090 元')
  expect(
    await page.evaluate(() => String(CSS.highlights.get('chat-current')?.values().next().value))
  ).toBe('运费')
  expect(fixture.errors).toEqual([])
})

test('搜索命中消息被替换后，进入对话仍能定位当前正文中的同词结果', async ({ page }) => {
  const fixture = await setup(page)
  fixture.answer = '先准备应急储备'
  await input(page).fill('制定活动计划')
  await input(page).press('Enter')
  await expect(buttons(page, '重新生成回复')).toBeVisible()
  await buttons(page, '新对话').click()
  await page.getByRole('searchbox', { name: '搜索对话' }).fill('应急储备')
  const result = page.locator('[data-chat-result]')
  await expect(result).toContainText('先准备应急储备')
  const rows = fixture.records.get(fixture.chats[0]!.id)!
  const reply = rows.find((row) => row.role === 'assistant')!
  reply.id = randomUUID()
  reply.text = '新版计划仍需要应急储备。'
  await result.click()
  await expect(page.getByRole('log').locator('.match')).toContainText('新版计划')
  expect(
    await page.evaluate(() => String(CSS.highlights.get('chat-current')?.values().next().value))
  ).toBe('应急储备')
  expect(fixture.errors).toEqual([])
})

test('搜索片段迟到时可直接用键盘进入，对话中的查找不等片段请求', async ({ page }) => {
  const fixture = await setup(page)
  await input(page).fill('制定活动计划')
  await input(page).press('Enter')
  await expect(buttons(page, '重新生成回复')).toBeVisible()
  await buttons(page, '新对话').click()
  const search = page.getByRole('searchbox', { name: '搜索对话' })
  let release!: () => void
  fixture.holdMatches = new Promise<void>((resolve) => {
    release = resolve
  })
  try {
    await search.fill('应急储备')
    await search.press('ArrowDown')
    await expect(page.locator('[data-chat-result]')).toBeFocused({ timeout: 2500 })
    await page.keyboard.press('Enter')
    await expect(page.getByRole('log').locator('.match')).toContainText('应急储备', {
      timeout: 2500,
    })
    expect(fixture.matchRequests).toEqual(['应急储备'])
  } finally {
    release()
  }
  await expect(page.locator('[data-chat-result] mark')).toHaveText('应急储备')
  expect(fixture.errors).toEqual([])
})

test('搜索快速换词会丢弃过期片段，标题命中不弹空查找，片段读取失败仍可读历史', async ({ page }) => {
  const fixture = await setup(page)
  await input(page).fill('制定活动计划')
  await input(page).press('Enter')
  await expect(buttons(page, '重新生成回复')).toBeVisible()
  const title = '周五会议'
  fixture.chats[0]!.title = title
  await buttons(page, '新对话').click()
  const search = page.getByRole('searchbox', { name: '搜索对话' })
  let done!: () => void
  fixture.holdMatches = new Promise<void>((resolve) => {
    done = resolve
  })
  await search.fill('应急储备')
  await expect.poll(() => fixture.matchRequests.length).toBe(1)
  fixture.holdMatches = undefined
  await search.fill('交付')
  await expect(buttons(page, title).locator('mark')).toHaveText('交付')
  done()
  await expect(buttons(page, title).locator('mark')).toHaveText('交付')
  await search.fill('会议')
  await search.press('Enter')
  await expect(buttons(page, '重新生成回复')).toBeVisible()
  await expect(page.getByRole('searchbox', { name: '在对话中查找' })).toHaveCount(0)
  fixture.excerptError = true
  await search.fill('应急储备')
  await expect(page.getByText('暂时无法读取匹配片段。', { exact: false })).toBeVisible()
  await buttons(page, title).click()
  await expect(page.getByRole('log').locator('.match')).toContainText('应急储备')
  fixture.excerptError = false
  await buttons(page, '重试').click()
  await expect(buttons(page, title).locator('mark')).toHaveText('应急储备')
  expect(fixture.posts).toHaveLength(1)
  expect(fixture.errors).toEqual([])
})

test('清单、可换行代码和表格能在短屏完整阅读，继续回答保留未发出的草稿', async ({ page }, info) => {
  const fixture = await setup(page)
  await page.setViewportSize({ width: 1440, height: 800 })
  await input(page).fill('写出处理步骤')
  await input(page).press('Enter')
  await expect(page.getByRole('table')).toBeVisible()
  const rows = fixture.records.get(fixture.chats[0]!.id)!
  const code = 'const scene = "' + '森林夜景'.repeat(26) + '"'
  rows[2]!.text = [
    '1. 核对',
    '   - 场景',
    '     1. 取景',
    '     2. 对焦',
    '2. 记录',
    '   ```ts',
    '   ' + code,
    '   ```',
    '',
    '类型 | 数量',
    '--- | ---:',
    '`A | B` | 2',
  ].join('\n')
  rows[2]!.stopped = true
  rows.push({ ...rows[1]!, id: randomUUID(), text: '已结束计算' })
  await page.reload()
  const log = page.getByRole('log')
  await expect(log.locator('ol ul ol li')).toHaveCount(2)
  await expect(log.getByRole('cell', { name: '2', exact: true })).toHaveCSS('text-align', 'right')
  const pre = log.locator('pre')
  const overflows = () => pre.evaluate((node) => node.scrollWidth > node.clientWidth)
  await expect(pre.locator('.keyword')).toHaveText('const')
  expect(await overflows()).toBe(true)
  await buttons(page, '自动换行').focus()
  await page.keyboard.press('Space')
  await expect.poll(overflows).toBe(false)
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await buttons(page, '复制代码').click()
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(code)
  await input(page).fill('稍后再问')
  await page.screenshot({ animations: 'disabled', path: info.outputPath('reading-short.png') })
  fixture.drop = true
  await buttons(page, '继续回答').click()
  await expect.poll(() => fixture.posts.length).toBe(2)
  await expect(buttons(page, '重新核对')).toBeVisible()
  await page.reload()
  await expect.poll(() => fixture.keys.length).toBe(3)
  expect(new Set(fixture.keys.slice(1)).size).toBe(1)
  expect(fixture.continuations).toEqual([undefined, rows[2]!.id, rows[2]!.id])
  expect(fixture.posts).toHaveLength(2)
  expect(fixture.posts[1]).toMatchObject({
    text: '请从刚才停止的位置继续回答。',
    attachmentIds: [],
  })
  await expect(input(page)).toHaveValue('稍后再问')
  await expect(page.getByRole('log').locator('.user-message')).toHaveCount(2)
  expect(fixture.errors).toEqual([])
})
test('同一对话两个 Chrome 标签页能双向同步，保持各自的草稿和工具范围', async ({ page }, info) => {
  const first = await setup(page)
  await input(page).fill('给出活动预算')
  await input(page).press('Enter')
  await expect(page.getByRole('table')).toBeVisible()
  const chat = first.chats[0]!
  const rows = first.records.get(chat.id)!
  const other = await page.context().newPage()
  try {
    const second = await setup(other)
    second.chats.push(chat)
    second.records.set(chat.id, rows)
    await other.goto(page.url())
    await expect(other.getByRole('table')).toBeVisible()
    await buttons(other, '选择工具').click()
    await other.getByRole('checkbox', { name: '演示文稿' }).check()
    await buttons(other, '完成').click()
    await input(other).fill('还没写完的报名通知')
    first.answer = '将场地开支控制在一万元以内。'
    await input(page).fill('会场租金呢？')
    await input(page).press('Enter')
    await expect(other.getByText(first.answer)).toBeVisible()
    await expect(input(other)).toHaveValue('还没写完的报名通知')
    expect(second.posts).toHaveLength(0)
    await input(page).fill('甲窗口正在准备的草稿')
    second.answer = '报名截止于周五上午十点。'
    await input(other).fill('什么时候截止报名？')
    await input(other).press('Enter')
    await expect(page.getByText(second.answer)).toBeVisible()
    await expect(page.getByText(first.answer)).toHaveCount(1)
    await expect(input(page)).toHaveValue('甲窗口正在准备的草稿')
    await expect(input(page)).toBeEnabled()
    expect(first.posts).toHaveLength(2)
    expect(second.posts).toHaveLength(1)
    expect(second.posts[0]?.agent?.toolIds).toContain('presentation')
    await buttons(page, '选择工具').click()
    await expect(page.getByRole('checkbox', { name: '演示文稿' })).not.toBeChecked()
    await buttons(page, '完成').click()
    expect([...first.errors, ...second.errors]).toEqual([])
    await page.screenshot({ animations: 'disabled', path: info.outputPath('two-windows.png') })
  } finally {
    await other.close()
  }
})

test('另一个窗口已回答时拒绝旧续写，自动显示最新消息并保留草稿', async ({ page }, info) => {
  const fixture = await setup(page)
  await input(page).fill('给出观鸟活动安排')
  await input(page).press('Enter')
  await expect(page.getByRole('table')).toBeVisible()
  const rows = fixture.records.get(fixture.chats[0]!.id)!
  const partial = rows.at(-1)!
  partial.stopped = true
  partial.text = '一、准备观察笔记。'
  await page.reload()
  await expect(buttons(page, '继续回答')).toBeVisible()
  await input(page).fill('帮我写下一封报名邮件')
  const extra = { ...rows[0]!, taskId: randomUUID(), createdAt: new Date().toISOString() }
  rows.push(
    { ...extra, id: randomUUID(), role: 'user', text: '改到周六上午。' },
    { ...extra, id: randomUUID(), role: 'assistant', text: '周六上午九点在公园北门集合。' }
  )
  await buttons(page, '继续回答').focus()
  await page.keyboard.press('Enter')
  await expect(page.getByText(/未续写这段回答/)).toBeVisible()
  expect(fixture.continuations).toEqual([undefined, partial.id])
  await expect(page.getByText('周六上午九点在公园北门集合。')).toBeVisible()
  await expect(buttons(page, '继续回答')).toHaveCount(0)
  await expect(input(page)).toHaveValue('帮我写下一封报名邮件')
  await expect(input(page)).toBeEnabled()
  expect(fixture.posts).toHaveLength(1)
  await page.screenshot({ animations: 'disabled', path: info.outputPath('latest-reply.png') })
  expect(fixture.errors).toEqual([])
})
test('对话选区存为记忆需确认，切换项目范围、取消和查找都保留输入', async ({ page }, info) => {
  const fixture = await setup(page)
  await buttons(page, '新建项目').click()
  await page.getByRole('textbox', { name: '项目名称' }).fill('明年预算')
  await buttons(page, '创建').click()
  await expect.poll(() => fixture.projects.length).toBe(1)
  await input(page).fill('给我预算安排')
  await input(page).press('Enter')
  const amount = page.getByRole('article').getByText('12 万元', { exact: true })
  await expect(amount).toBeVisible()
  await input(page).fill('这是我的下一问')
  await amount.evaluate((el) => {
    const range = document.createRange()
    range.selectNodeContents(el)
    window.getSelection()?.removeAllRanges()
    window.getSelection()?.addRange(range)
  })
  const modal = page.getByRole('dialog', { name: '管理记忆' })
  const text = modal.getByRole('textbox', { name: '记忆内容' })
  await buttons(page, '存为记忆').click()
  await expect(text).toHaveValue('12 万元')
  await expect(modal.getByRole('button', { name: /项目记忆/ })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await text.fill('新年度总预算为 12 万元')
  await buttons(page, '个人记忆').click()
  await expect(text).toHaveValue('新年度总预算为 12 万元')
  await modal.getByRole('button', { name: /项目记忆/ }).click()
  await page.keyboard.press('Escape')
  await expect(buttons(page, '继续编辑')).toBeVisible()
  await buttons(page, '继续编辑').click()
  await expect(text).toBeFocused()
  expect(fixture.memories).toHaveLength(0)
  await buttons(page, '保存记忆').click()
  await expect.poll(() => fixture.memories.length).toBe(1)
  expect(fixture.memories[0]?.scope).toBe('project')
  await buttons(page, '添加记忆').click()
  await text.fill('支出预留 10% 作为应急储备')
  await buttons(page, '保存记忆').click()
  const search = modal.getByRole('searchbox', { name: '搜索记忆' })
  await expect(modal.getByText('已启用 2 / 2')).toBeVisible()
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    await expect(search).toBeInViewport()
    await expect(modal.getByText('新年度总预算为 12 万元')).toBeInViewport()
    expect(await modal.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    await page.screenshot({
      animations: 'disabled',
      path: info.outputPath(`memory-${width}-${height}.png`),
    })
  }
  await search.fill('火星')
  await expect(modal.getByText('没有匹配的记忆')).toBeVisible()
  await search.fill('预留 储备')
  await expect(modal.getByText('找到 1 条')).toBeVisible()
  await expect(modal.getByText('新年度总预算为 12 万元')).toHaveCount(0)
  await search.press('Escape')
  await expect(search).toHaveValue('')
  await page.keyboard.press('Escape')
  await expect(modal).not.toBeVisible()
  await expect(input(page)).toHaveValue('这是我的下一问')
  expect(fixture.posts).toHaveLength(1)
  expect(fixture.errors).toEqual([])
})

test('记忆编辑发生并发更新或删除后保留原文，核对新版本后才能写入', async ({ page }) => {
  const fixture = await setup(page)
  fixture.memories.push({
    id: randomUUID(),
    scope: 'user',
    content: '使用中文',
    revision: 1,
    enabled: true,
    updatedAt: draftNow,
  })
  await buttons(page, '管理记忆').first().click()
  const modal = page.getByRole('dialog', { name: '管理记忆' })
  const text = modal.getByRole('textbox', { name: '记忆内容' })
  await buttons(page, '编辑记忆').click()
  await text.fill('使用简体中文')
  Object.assign(fixture.memories[0]!, { revision: 2, content: '用中文写作' })
  await buttons(page, '保存记忆').click()
  await expect(modal.getByText('用中文写作')).toBeVisible()
  await expect(text).toHaveValue('使用简体中文')
  expect(fixture.memories[0]?.revision).toBe(2)
  await buttons(page, '基于新版继续编辑').click()
  await buttons(page, '保存记忆').click()
  await expect(modal.getByText('使用简体中文')).toBeVisible()
  expect(fixture.memories[0]?.revision).toBe(3)
  await buttons(page, '编辑记忆').click()
  await text.fill('使用简体中文撰写每周总结')
  fixture.memories.splice(0)
  await buttons(page, '保存记忆').click()
  await buttons(page, '作为新记忆编辑').click()
  await expect(text).toHaveValue('使用简体中文撰写每周总结')
  expect(fixture.memories).toHaveLength(0)
  await page.keyboard.press('Escape')
  await buttons(page, '放弃修改').click()
  await expect(modal).not.toBeVisible()
  expect(fixture.memories).toHaveLength(0)
  expect(fixture.errors).toEqual([])
})

test('项目记忆与个人记忆分开管理，模型建议确认后保存', async ({ page }, info) => {
  const fixture = await setup(page)
  await buttons(page, '新建项目').click()
  await page.getByRole('textbox', { name: '项目名称' }).fill('星图产品发布')
  await buttons(page, '创建').click()
  await expect.poll(() => fixture.projects.length).toBe(1)
  await buttons(page, '管理记忆').first().click()
  const modal = page.getByRole('dialog', { name: '管理记忆' })
  await modal.getByRole('button', { name: /项目记忆/ }).click()
  await buttons(page, '添加记忆').click()
  await page
    .getByRole('textbox', { name: '记忆内容' })
    .fill('发布会面向设计团队，时长控制在 20 分钟。')
  await buttons(page, '保存记忆').click()
  await buttons(page, '暂停').click()
  await expect(buttons(page, '启用')).toBeVisible()
  await buttons(page, '启用').click()
  await expect(buttons(page, '暂停')).toBeVisible()
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  await page.screenshot({ animations: 'disabled', path: info.outputPath('project-memory.png') })
  await page.keyboard.press('Escape')
  await input(page).fill('记住我喜欢短句')
  await input(page).press('Enter')
  await buttons(page, '确认个人记忆').click()
  expect(fixture.memories).toHaveLength(1)
  await expect(page.getByRole('textbox', { name: '记忆内容' })).toHaveValue('偏好短句')
  await buttons(page, '保存记忆').click()
  await expect.poll(() => fixture.memories.length).toBe(2)
  await buttons(page, '删除记忆').click()
  await buttons(page, '确认删除').click()
  await expect.poll(() => fixture.memories.length).toBe(1)
  expect(fixture.chats[0]?.projectId).toBe(fixture.projects[0]?.id)
  expect(fixture.errors).toEqual([])
})
test('首段回复等待十秒后显示用时，写草稿、刷新和重试沿用计时，Esc 停止后提示消失', async ({
  page,
}, info) => {
  const fixture = await setup(page)
  fixture.delay = true
  fixture.waitForText = true
  await input(page).fill('请整理排练日程')
  await input(page).press('Enter')
  await expect(page.getByText('正在准备回复…', { exact: false })).toBeVisible()
  await expect(buttons(page, '停止回复')).toBeVisible()
  await expect(page.getByText('按 Esc 可停止')).toHaveCount(0)
  await expect(page.getByText('按 Esc 可停止')).toBeVisible({ timeout: 16000 })
  await expect(page.getByRole('log')).toContainText(/1\d 秒/)
  await page.screenshot({ animations: 'disabled', path: info.outputPath('waiting.png') })
  const draft = '补上周五晚上的场次'
  await input(page).fill(draft)
  const progress = page.getByRole('group', { name: '回复进度' })
  await expect(progress).toContainText(/\d{2,} 秒/)
  await expect(buttons(page, '停止回复')).toHaveCount(1)
  await page.reload()
  await expect(input(page)).toHaveValue(draft)
  await expect(progress).toContainText(/\d{2,} 秒/)
  await page.screenshot({ animations: 'disabled', path: info.outputPath('waiting-draft.png') })
  await input(page).clear()
  await expect(page.getByRole('log')).toContainText(/\d{2,} 秒/)
  await expect(progress).toHaveCount(0)
  const task = fixture.tasks.get(fixture.chats[0]!.activeTaskIds[0]!)!
  task.progress.message = '模型暂时未能回复，正在重试…'
  task.eventCursor = 'retrying'
  await expect(page.getByRole('log')).toContainText(task.progress.message)
  await expect(page.getByText('按 Esc 可停止')).toBeVisible()
  await page.screenshot({ animations: 'disabled', path: info.outputPath('retrying.png') })
  await input(page).press('Escape')
  await expect(page.getByText('已停止回复')).toBeVisible()
  await expect(page.getByText('按 Esc 可停止')).toHaveCount(0)
  expect(fixture.posts).toHaveLength(1)
  expect(fixture.errors).toEqual([])
})
test('首字前按工具展示准备状态，切换模型沿用原消息和文件名标题', async ({ page }, info) => {
  const fixture = await setup(page)
  fixture.delay = fixture.waitForText = true
  await page.evaluate(() => localStorage.setItem('pagecraft.locale', 'en-US'))
  await page.reload()
  const field = page.getByRole('textbox', { name: 'Message the assistant' })
  await field.fill('Create a CSV named "Supplies.csv" with columns name and count.')
  await field.press('Enter')
  const log = page.getByRole('log')
  await expect(log).toContainText('Preparing a response…')
  const chat = fixture.chats[0]!
  const task = fixture.tasks.get(chat.activeTaskIds[0]!)!
  await expect(page.getByTitle('Supplies.csv', { exact: true })).toBeVisible()
  task.progress.message = '正在准备 CSV 表格…'
  task.eventCursor = 'csv'
  await expect(log).toContainText('Preparing your CSV…')
  task.progress.message = '当前模型不可用，正在换用备用模型…'
  task.eventCursor = 'fallback'
  await expect(log).toContainText('Switching to a backup model…')
  await page.setViewportSize({ width: 1440, height: 800 })
  await expect(field).toBeInViewport()
  await page.screenshot({ animations: 'disabled', path: info.outputPath('fallback-en.png') })
  await field.press('Escape')
  await expect(log).not.toContainText('Switching to a backup model…')
  expect(fixture.posts).toHaveLength(1)
  expect(fixture.errors).toEqual([])
})
function completeReply(fixture: Awaited<ReturnType<typeof setup>>, text: string) {
  const chat = fixture.chats[0]!
  const rows = fixture.records.get(chat.id)!
  const running = fixture.tasks.get(chat.activeTaskIds[0]!)!
  running.state = 'succeeded'
  running.revision++
  running.allowedActions = []
  running.eventCursor = 'cursor-finished'
  rows.push({ ...rows[0]!, role: 'assistant', text, id: randomUUID() })
  chat.activeTaskIds = []
  fixture.delay = false
}

async function leaveRunningChat(page: Page, title: string) {
  const fixture = await setup(page)
  fixture.delay = true
  await input(page).fill(title)
  await input(page).press('Enter')
  await expect(page.getByText('正在分析用户增长的三项因素')).toBeVisible()
  const link = page.getByTitle(title, { exact: true })
  await expect(link.getByLabel('正在运行')).toBeVisible()
  await input(page).fill('下一个问题先留在这里')
  await buttons(page, '新对话').click()
  await expect(input(page)).toHaveValue('')
  return { fixture, link }
}

const resumeLibrary = (page: Page) =>
  page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))

test('后台完成从提问开始读，切换对话保留阅读位置，指定搜索优先', async ({ page }, info) => {
  const { fixture, link } = await leaveRunningChat(page, '整理访谈记录')
  const log = page.getByRole('log', { name: '对话记录' })
  const first = log.getByText('先概括受访者意见。', { exact: true })
  let bodyReads = 0
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.endsWith('/messages')) bodyReads++
  })
  await buttons(page, '收起对话历史').click()
  completeReply(
    fixture,
    '先概括受访者意见。\n\n' + '逐项核对访谈日期与受访者反馈。\n\n'.repeat(45) + '附录：现场记录'
  )
  await resumeLibrary(page)
  const show = buttons(page, '展开对话历史')
  await expect(show).toHaveAccessibleDescription('1 个对话有更新')
  await show.click()
  await expect(link.getByRole('status')).toHaveText('已完成')
  expect(bodyReads).toBe(0)
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    await expect(link.getByRole('status')).toBeInViewport()
    await page.screenshot({
      animations: 'disabled',
      path: info.outputPath('background-' + width + '-' + height + '.png'),
    })
  }
  await link.click()
  await expect(link.getByRole('status')).toHaveCount(0)
  await expect(first).toBeInViewport()
  await expect(input(page)).toHaveValue('下一个问题先留在这里')
  const position = () =>
    log.evaluate(
      (view) =>
        view.querySelectorAll('[data-message-id]')[1]!.getBoundingClientRect().top -
        view.getBoundingClientRect().top
    )
  await log.evaluate((view) => (view.scrollTop = Math.floor(view.scrollHeight / 2)))
  await expect(first).not.toBeInViewport()
  const middle = await position()
  await buttons(page, '新对话').click()
  await expect(input(page)).toHaveValue('')
  await link.click()
  await expect(first).toBeAttached()
  await expect.poll(async () => Math.abs((await position()) - middle)).toBeLessThan(2)
  await buttons(page, '新对话').click()
  const search = page.getByRole('searchbox', { name: '搜索对话' })
  await search.fill('现场记录')
  await search.press('Enter')
  await expect(log.getByText('附录：现场记录')).toBeInViewport()
  await expect(page.getByRole('searchbox', { name: '在对话中查找' })).toHaveValue('现场记录')
  await expect(input(page)).toHaveValue('下一个问题先留在这里')
  expect(fixture.posts).toHaveLength(1)
  expect(fixture.errors).toEqual([])
})

test('后台区分待确认、暂停、失败和取消，重新开始的任务覆盖旧状态', async ({ page }) => {
  const { fixture, link } = await leaveRunningChat(page, '审批下一阶段计划')
  const chat = fixture.chats[0]!
  const task = fixture.tasks.get(chat.activeTaskIds[0]!)!
  const state = link.getByRole('status')
  task.state = 'waiting'
  task.waitReason = 'user_decision'
  await resumeLibrary(page)
  await expect(state).toHaveText('待确认')
  task.waitReason = null
  task.state = 'paused'
  await resumeLibrary(page)
  await expect(state).toHaveText('已暂停')
  task.state = 'failed'
  task.allowedActions = []
  chat.activeTaskIds = []
  await resumeLibrary(page)
  await expect(state).toHaveText('未完成')
  const next = { ...task, id: randomUUID(), state: 'running' as const }
  fixture.tasks.set(next.id, next)
  chat.activeTaskIds = [next.id]
  chat.revision++
  await page.getByRole('searchbox', { name: '搜索对话' }).fill('阶段')
  await expect(link.getByLabel('正在运行')).toBeVisible()
  fixture.tasks.set(next.id, { ...next, state: 'cancelled' })
  chat.activeTaskIds = []
  await resumeLibrary(page)
  await expect(link.getByLabel('正在运行')).toHaveCount(0)
  await expect(state).toHaveCount(0)
  expect(fixture.errors).toEqual([])
})

test('排队发送等待上一问的正文核对完成，再用对应消息 ID 发送一次', async ({ page }, info) => {
  const fixture = await setup(page)
  fixture.delay = true
  await input(page).fill('本月研究预算应该怎么分配？')
  await input(page).press('Enter')
  await expect(buttons(page, '停止回复')).toBeVisible()
  const draft = '如果追加一万元，先投在哪个环节？'
  await input(page).fill(draft)
  await expect(buttons(page, '排队发送')).toBeEnabled()
  await input(page).press('Control+Enter')
  await expect(buttons(page, '取消排队')).toBeVisible()
  await expect(input(page)).not.toBeEditable()
  await expect(buttons(page, '选择工具')).toBeDisabled()
  await input(page).press('Enter')
  await page.screenshot({ animations: 'disabled', path: info.outputPath('queued.png') })
  const first = fixture.records.get(fixture.chats[0]!.id)![0]!
  let release!: () => void
  fixture.holdHistory = new Promise<void>((resolve) => {
    release = resolve
  })
  completeReply(fixture, '优先考察样本质量。\n\n' + '逐项整理调研预算。\n\n'.repeat(30))
  try {
    await expect(buttons(page, '立即补充')).toHaveCount(0)
    await expect(buttons(page, '取消排队')).toBeVisible()
    expect(fixture.posts).toHaveLength(1)
  } finally {
    release()
  }
  await expect(page.getByRole('log')).toContainText('优先考察样本质量。')
  await expect(page.getByRole('log')).toContainText('若要压缩成本')
  await expect(page.getByText('优先考察样本质量。', { exact: true })).toBeInViewport()
  await expect(buttons(page, '有新回复')).toBeVisible()
  await buttons(page, '有新回复').click()
  await expect(page.getByText('若要压缩成本', { exact: false }).last()).toBeInViewport()
  expect(fixture.posts.map((item) => item.text)).toEqual([first.text, draft])
  expect(fixture.previousQuestions).toEqual([undefined, first.id])
  await expect(input(page)).toHaveValue('')
  expect(fixture.errors).toEqual([])
})

test('上一问只有中断片段时取消排队并保留输入', async ({ page }) => {
  const fixture = await setup(page)
  fixture.delay = true
  await input(page).fill('读取文件')
  await input(page).press('Enter')
  await expect(buttons(page, '停止回复')).toBeVisible()
  await input(page).fill('对照上面的结果总结')
  await buttons(page, '排队发送').click()
  await expect(buttons(page, '取消排队')).toBeVisible()
  completeReply(fixture, '正在读取')
  fixture.records.get(fixture.chats[0]!.id)!.at(-1)!.stopped = true
  await expect(page.getByText('排队已取消，草稿已保留。')).toBeVisible()
  await expect(input(page)).toBeEditable()
  await expect(input(page)).toHaveValue('对照上面的结果总结')
  expect(fixture.posts).toHaveLength(1)
  expect(fixture.errors).toEqual([])
})

test('取消排队可改写，刷新不自动发送，停止任务保留草稿', async ({ page }) => {
  const fixture = await setup(page)
  fixture.delay = true
  await input(page).fill('起草项目总结')
  await input(page).press('Enter')
  await expect(buttons(page, '停止回复')).toBeVisible()
  await input(page).fill('另外起草会议纪要')
  await buttons(page, '排队发送').click()
  await buttons(page, '取消排队').click()
  await expect(input(page)).toBeEditable()
  const draft = '改成 150 字的会议纪要'
  await input(page).fill(draft)
  await buttons(page, '排队发送').click()
  await expect(buttons(page, '取消排队')).toBeVisible()
  await page.reload()
  await expect(input(page)).toHaveValue(draft)
  await expect(input(page)).toBeEditable()
  await buttons(page, '排队发送').click()
  await input(page).press('Escape')
  await expect(page.getByText('排队已取消，草稿已保留。')).toBeVisible()
  await expect(input(page)).toHaveValue(draft)
  await expect(input(page)).toBeEditable()
  expect(fixture.posts).toHaveLength(1)
  expect(fixture.errors).toEqual([])
})

test('排队后立即补充走当前任务，不带上一问完成条件', async ({ page }) => {
  const fixture = await setup(page)
  fixture.delay = true
  await input(page).fill('请起草一封邀请信')
  await input(page).press('Enter')
  await expect(buttons(page, '停止回复')).toBeVisible()
  const draft = '请采用轻松的语气'
  await input(page).fill(draft)
  await buttons(page, '排队发送').click()
  await buttons(page, '立即补充').click()
  await expect(input(page)).toHaveValue('')
  await expect.poll(() => fixture.posts.length).toBe(2)
  expect(fixture.posts[1]?.text).toBe(draft)
  expect(fixture.previousQuestions).toEqual([undefined, undefined])
  expect(fixture.errors).toEqual([])
})

test('断网时保留输入且不发送，恢复后核对原任务并能继续停止回复', async ({ page }, info) => {
  const fixture = await setup(page)
  fixture.delay = fixture.waitForText = true
  await input(page).fill('帮我整理一次户外调查的步骤')
  await input(page).press('Enter')
  await expect(buttons(page, '停止回复')).toBeVisible()
  const taskId = fixture.chats[0]!.activeTaskIds[0]!
  const hint = page.getByText(/网络已断开/)
  const draft = '我还想知道下雨怎么办'
  await input(page).fill(draft)
  await buttons(page, '排队发送').click()
  await page.context().setOffline(true)
  try {
    await expect(hint).toContainText('联网后将自动核对进度')
    await expect(buttons(page, '停止回复')).toHaveCount(0)
    await expect(input(page)).toHaveValue(draft)
    await expect(input(page)).toBeEditable()
    await input(page).press('Enter')
    await input(page).press('Escape')
    await expect(buttons(page, '发送消息')).toBeDisabled()
    await expect(input(page)).toHaveValue(draft)
    await page.screenshot({ animations: 'disabled', path: info.outputPath('offline.png') })
  } finally {
    await page.context().setOffline(false)
  }
  await expect(hint).toHaveCount(0)
  await expect(buttons(page, '发送消息')).toBeEnabled()
  await input(page).press('Escape')
  await expect(page.getByText('已停止回复')).toBeVisible()
  expect(fixture.posts).toHaveLength(1)
  expect(fixture.records.get(fixture.chats[0]!.id)?.[0]?.taskId).toBe(taskId)
  await page.reload()
  await expect(input(page)).toHaveValue(draft)
  expect(fixture.errors).toEqual([])
})
test('核对模型结果时保留草稿，Esc 优先收起查找再停止回复', async ({ page }) => {
  const fixture = await setup(page)
  fixture.delay = fixture.waitForText = fixture.checking = true
  await input(page).fill('帮我检查这份采访提纲')
  await input(page).press('Enter')
  await expect(page.getByText(/模型尚未返回完整结果/)).toBeVisible()
  await expect(buttons(page, '停止回复')).toBeVisible()
  await input(page).press('Control+Shift+f')
  const field = page.getByRole('searchbox', { name: '在对话中查找' })
  await field.fill('采访提纲')
  await expect(page.getByRole('log').locator('.match')).toBeVisible()
  await input(page).fill('补充第六个问题')
  await input(page).dispatchEvent('keydown', { key: 'Escape', isComposing: true })
  await expect(field).toBeVisible()
  await input(page).press('Escape')
  await expect(field).toHaveCount(0)
  await expect(input(page)).toBeFocused()
  await expect(buttons(page, '停止回复')).toBeVisible()
  await input(page).press('Escape')
  await expect(page.getByText('已停止回复')).toBeVisible()
  await expect(input(page)).toHaveValue('补充第六个问题')
  expect(fixture.errors).toEqual([])
})

test('请求回执丢失后复用原幂等身份，SSE 增量和 Esc 停止不误清新草稿', async ({ page }) => {
  const fixture = await setup(page)
  fixture.drop = true
  fixture.delay = true
  await input(page).fill('请分析用户增长')
  await input(page).press('Enter')
  await buttons(page, '重新核对').click()
  await expect(page.getByText('正在分析用户增长的三项因素')).toBeVisible()
  await expect(page.getByRole('group', { name: '回复进度' })).toHaveCount(0)
  expect(new Set(fixture.keys).size).toBe(1)
  expect(fixture.posts).toHaveLength(1)
  await input(page).fill('我还想知道渠道分布')
  await expect(buttons(page, '停止回复')).toBeVisible()
  await input(page).press('Escape')
  await expect(page.getByText('已停止回复')).toBeVisible()
  await expect(input(page)).toHaveValue('我还想知道渠道分布')
  await page.reload()
  await expect(buttons(page, '重新回答')).toBeVisible()
  await expect(input(page)).toHaveValue('我还想知道渠道分布')
  fixture.delay = false
  await buttons(page, '重新回答').click()
  await expect(page.getByRole('table')).toBeVisible()
  expect(fixture.posts[1]?.text).toBe(fixture.posts[0]?.text)
  await expect(page.getByRole('log').locator('.user-message')).toHaveCount(1)
  await expect(input(page)).toHaveValue('我还想知道渠道分布')
  expect(fixture.errors).toEqual([])
})
test('提及 PPT 不会挂载专项任务，手动选择保留原开关和草稿，恢复默认可退出', async ({
  page,
}, info) => {
  const fixture = await setup(page)
  const topic = '给我一些做 PPT 的建议'
  await input(page).fill(topic)
  await input(page).press('Enter')
  await expect(page.getByRole('table')).toBeVisible()
  expect(fixture.posts[0]?.agent?.toolIds).toBeUndefined()
  const ppt = buttons(page, 'PPT 制作工具')
  await expect(ppt).toHaveAttribute('aria-pressed', 'false')
  await buttons(page, '选择工具').click()
  await page.getByRole('checkbox', { name: '计算器' }).uncheck()
  await buttons(page, '完成').click()
  const draft = '在原主题的基础上制作三页'
  await input(page).fill(draft)
  await ppt.focus()
  await page.keyboard.press('Space')
  await expect(ppt).toHaveAttribute('aria-pressed', 'true')
  await expect(input(page)).toHaveValue(draft)
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    await expect(ppt).toBeFocused()
    await expect(ppt).toBeInViewport()
    await expect(buttons(page, '发送消息')).toBeInViewport()
    await page.screenshot({
      animations: 'disabled',
      path: info.outputPath(`task-${width}-${height}.png`),
    })
  }
  await buttons(page, '选择工具').click()
  await expect(page.getByRole('checkbox', { name: '演示文稿' })).toBeChecked()
  await expect(page.getByRole('checkbox', { name: '计算器' })).not.toBeChecked()
  await buttons(page, '恢复默认').click()
  await expect(page.getByRole('checkbox', { name: '演示文稿' })).not.toBeChecked()
  await expect(page.getByRole('checkbox', { name: '计算器' })).toBeChecked()
  await buttons(page, '完成').click()
  await expect(input(page)).toHaveValue(draft)
  expect(fixture.posts).toHaveLength(1)
  await ppt.click()
  await buttons(page, '新对话').click()
  await expect(input(page)).toHaveValue('')
  await expect(ppt).toHaveCount(0)
  await expect(buttons(page, '制作 PPT')).toBeVisible()
  expect(fixture.errors).toEqual([])
})

test('工具新建文稿后在编辑器继续同一对话', async ({ page }) => {
  const fixture = await setup(page)
  fixture.present = true
  // 画布先返回、历史页仍在路上时，用户已经能在文稿对话中输入。
  let finishHistory!: () => void
  const waiting = new Promise<void>((resolve) => {
    finishHistory = resolve
  })
  await page.route('**/decks/*/messages*', async (route) => {
    await waiting
    await route.fallback()
  })
  await buttons(page, '制作 PPT').click()
  await expect(buttons(page, 'PPT 制作工具')).toHaveAttribute('aria-pressed', 'true')
  expect(fixture.posts).toHaveLength(0)
  await input(page).press('End')
  await input(page).pressSequentially('AI')
  await input(page).press('Enter')
  await expect(page).toHaveURL(new RegExp('editor\\?deck=' + draftIds.deck))
  await expect(input(page)).toBeVisible()
  await expect(buttons(page, '整份文稿')).toBeVisible()
  await expect(page).toHaveURL(new RegExp('chat=' + fixture.chats[0]?.id))
  expect(fixture.posts[0]?.agent?.toolIds).toEqual(
    expect.arrayContaining(['calculator', 'presentation'])
  )
  await expect(buttons(page, '打开画布')).toBeVisible()
  await input(page).fill('保留这条追问')
  await expect(buttons(page, '发送消息')).toBeDisabled()
  finishHistory()
  await expect(buttons(page, '发送消息')).toBeEnabled()
  await buttons(page, '选择工具').click()
  await buttons(page, '关闭全部工具').click()
  await expect(page.getByRole('checkbox', { name: '演示文稿' })).not.toBeChecked()
  await buttons(page, '恢复默认').click()
  await expect(page.getByRole('checkbox', { name: '演示文稿' })).toBeChecked()
  await expect(page.getByRole('checkbox', { name: '计算器' })).toBeChecked()
  await buttons(page, '完成').click()
  await input(page).press('Control+k')
  await expect(page.getByRole('searchbox', { name: '搜索对话' })).toBeFocused()
  await buttons(page, '打开画布').click()
  await expect(input(page)).toHaveValue('保留这条追问')
  await buttons(page, '展开对话').click()
  await expect(input(page)).toHaveValue('保留这条追问')
  await page.reload()
  await expect(input(page)).toHaveValue('保留这条追问')
  expect(fixture.posts).toHaveLength(1)
  expect(fixture.chats[0]?.deckId).toBe(draftIds.deck)
  expect(fixture.errors).toEqual([])
})

test('后台挂载文稿后从历史栏交接草稿与工具，再次打开保留编辑器新草稿', async ({ page }) => {
  const fixture = await setup(page)
  fixture.delay = true
  const title = '制作季度总结'
  await buttons(page, '制作 PPT').click()
  await input(page).fill(title)
  await input(page).press('Enter')
  await expect(page.getByText('正在分析用户增长的三项因素')).toBeVisible()
  await buttons(page, '选择工具').click()
  await page.getByRole('checkbox', { name: '计算器' }).uncheck()
  await buttons(page, '完成').click()
  await input(page).fill('补充上季度对比')
  await buttons(page, '新对话').click()
  await expect(input(page)).toHaveValue('')
  // 后台任务创建文稿时原会话已经离开，历史列表直接返回已关联的文稿。
  Object.assign(fixture.chats[0]!, { deckId: draftIds.deck, activeTaskIds: [] })
  await page.reload()
  await page.getByTitle(title, { exact: true }).click()
  await expect(page).toHaveURL(new RegExp('editor\\?deck=' + draftIds.deck))
  await expect(input(page)).toHaveValue('补充上季度对比')
  await buttons(page, '选择工具').click()
  await expect(page.getByRole('checkbox', { name: '计算器' })).not.toBeChecked()
  await buttons(page, '完成').click()
  await input(page).fill('编辑器中的新草稿')
  await buttons(page, '新对话').click()
  await page.getByTitle(title, { exact: true }).click()
  await expect(input(page)).toHaveValue('编辑器中的新草稿')
  expect(fixture.posts).toHaveLength(1)
  expect(fixture.errors).toEqual([])
})

test('原消息明确失败后在当前会话重试，保留新草稿和纯对话设置', async ({ page }) => {
  const fixture = await setup(page)
  fixture.fail = true
  await buttons(page, '选择工具').click()
  await buttons(page, '关闭全部工具').click()
  await buttons(page, '完成').click()
  await input(page).fill('请整理会议要点')
  await input(page).press('Enter')
  await expect(page.getByText('暂时无法回答，请重试。')).toBeVisible()
  await input(page).fill('下条问题尚未写完')
  await page.reload()
  await expect(buttons(page, '重新回答')).toBeVisible()
  await expect(input(page)).toHaveValue('下条问题尚未写完')
  fixture.fail = false
  await buttons(page, '重新回答').click()
  await expect(page.getByRole('table')).toBeVisible()
  await expect(input(page)).toHaveValue('下条问题尚未写完')
  await expect(page.getByText('暂时无法回答，请重试。')).toHaveCount(0)
  await expect(page.getByRole('log').locator('.user-message')).toHaveCount(1)
  expect(fixture.posts).toHaveLength(2)
  expect(new Set(fixture.keys).size).toBe(2)
  expect(fixture.chats).toHaveLength(1)
  expect(fixture.posts[1]).toMatchObject({ text: '请整理会议要点', agent: { toolIds: [] } })
  expect(fixture.posts[1]!.clientMessageId).not.toBe(fixture.posts[0]!.clientMessageId)
  expect(fixture.errors).toEqual([])
})

test('长回复停在新提问，从提问目录跳回前文，查找支持键盘、输入法和恢复草稿', async ({
  page,
}, info) => {
  const fixture = await setup(page)
  await page.setViewportSize({ width: 1440, height: 800 })
  const log = page.getByRole('log', { name: '对话记录' })
  const field = page.getByRole('searchbox', { name: '在对话中查找' })
  const send = async (text: string) => {
    await input(page).fill(text)
    await input(page).press('Enter')
    await expect(log.getByText(text, { exact: true })).toBeVisible()
  }
  await send('先列出物资预算')
  await expect(log.getByRole('table')).toBeVisible()
  fixture.answer = Array.from(
    { length: 48 },
    (_, i) => i + 1 + '. ' + (i === 30 ? '分组核对物资预算。' : '记录沿途的树种、树龄和拍摄时间。')
  ).join('\n')
  await send('列出逐日观察清单')
  await expect(log.getByRole('listitem').last()).toContainText('拍摄时间')
  const latest = buttons(page, '回到最新')
  await expect(latest).toBeVisible()
  const position = () =>
    log.evaluate(
      (view) =>
        view.querySelectorAll('[data-question]')[1]!.getBoundingClientRect().top -
        view.getBoundingClientRect().top
    )
  await expect.poll(position).toBeGreaterThan(12)
  await expect.poll(position).toBeLessThan(44)
  await expect(log.getByRole('listitem').last()).not.toBeInViewport()
  await input(page).fill('下一问先放在这里')
  await input(page).press('Control+Shift+f')
  await expect(field).toBeFocused()
  const jump = page.getByRole('navigation', { name: '跳转到提问' })
  await expect(jump.getByRole('button')).toHaveCount(2)
  await field.press('ArrowDown')
  await expect(jump.getByRole('button').first()).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(field).toHaveCount(0)
  await expect(log).toBeFocused()
  await expect(log.getByText('先列出物资预算', { exact: true })).toBeInViewport()
  await input(page).press('Control+Shift+f')
  await field.fill('物资预算')
  const found = log.locator('.match')
  await expect(found).toContainText('分组核对')
  await field.dispatchEvent('keydown', { key: 'Enter', shiftKey: true, isComposing: true })
  await expect(found).toContainText('分组核对')
  await field.press('Shift+Enter')
  await expect(found).toHaveText('先列出物资预算')
  await field.press('Enter')
  await expect(found).toContainText('分组核对')
  await expect(log.getByText('分组核对物资预算。', { exact: true }).last()).toBeInViewport()
  await expect(field).toBeFocused()
  await page.screenshot({ path: info.outputPath('find-short.png') })
  await field.press('Escape')
  await expect(input(page)).toBeFocused()
  await expect(input(page)).toHaveValue('下一问先放在这里')
  await latest.click()
  await expect(log.getByRole('listitem').last()).toBeInViewport()
  await expect(latest).toHaveCount(0)
  await expect(log).toBeFocused()
  await buttons(page, '在对话中查找').click()
  await field.fill('没有这项匹配')
  await expect(page.getByText('无匹配', { exact: true })).toBeVisible()
  await field.press('Escape')
  await expect(buttons(page, '在对话中查找')).toBeFocused()
  await page.reload()
  await expect(log.getByRole('listitem').last()).toBeInViewport()
  await expect(input(page)).toHaveValue('下一问先放在这里')
  expect(fixture.posts).toHaveLength(2)
  expect(fixture.errors).toEqual([])
})

test('同一回复逐处查找可穿过加粗、链接与代码，滚动到实际命中位置', async ({ page }, info) => {
  const fixture = await setup(page)
  await page.setViewportSize({ width: 1440, height: 800 })
  fixture.answer = [
    '先**核对**费用，再核对[费用](https://example.org/)。',
    '```js\nconst amount = 0\n' +
      '// 一行说明\n'.repeat(55) +
      'const memo = "' +
      'a'.repeat(200) +
      '核对费用"\n```',
    '完成后核对费用。请按 A+B (V.2) 复算。',
  ].join('\n\n')
  await input(page).fill('整理出差报销流程')
  await input(page).press('Enter')
  const log = page.getByRole('log')
  await expect(log.getByRole('link', { name: '费用' })).toBeVisible()
  await buttons(page, '在对话中查找').click()
  const field = page.getByRole('searchbox', { name: '在对话中查找' })
  await expect(field).toBeFocused()
  await input(page).click()
  await expect(field).toHaveCount(0)
  await expect(input(page)).toBeFocused()
  await input(page).press('Control+Shift+f')
  await field.fill('核对费用')
  const count = page.getByRole('search', { name: '对话内匹配' }).getByRole('status')
  const current = () =>
    log.evaluate((view) => {
      const range = CSS.highlights.get('chat-current')?.values().next().value as Range | undefined
      if (!range) return
      const box = range.getBoundingClientRect()
      const outer = view.getBoundingClientRect()
      return {
        text: range.toString(),
        visible: box.top >= outer.top && box.bottom <= outer.bottom,
        split: range.startContainer !== range.endContainer,
      }
    })
  await expect(count).toHaveText('4 / 4')
  await field.press('Shift+Enter')
  await expect(count).toHaveText('3 / 4')
  await expect.poll(current).toMatchObject({ text: '核对费用', visible: true })
  expect(await log.locator('pre').evaluate((el) => el.scrollTop > 0 && el.scrollLeft > 0)).toBe(
    true
  )
  await page.screenshot({ path: info.outputPath('find-code.png') })
  for (const position of [2, 1]) {
    await field.press('ArrowUp')
    await expect(count).toHaveText(position + ' / 4')
    await expect.poll(current).toMatchObject({ text: '核对费用', visible: true, split: true })
  }
  await page.screenshot({ path: info.outputPath('find-inline.png') })
  expect(await log.locator('pre').evaluate((el) => el.scrollLeft)).toBe(0)
  await field.press('Shift+Enter')
  await expect(count).toHaveText('4 / 4')
  await field.press('Enter')
  await expect(count).toHaveText('1 / 4')
  await field.fill('a+b (v.2)')
  await expect(count).toHaveText('1 / 1')
  await expect.poll(current).toMatchObject({ text: 'A+B (V.2)', visible: true })
  await field.fill('const amount')
  await expect.poll(current).toMatchObject({ text: 'const amount', visible: true, split: true })
  await log.locator('pre').evaluate((el) => {
    el.scrollLeft = 50
  })
  await field.press('Escape')
  expect(await log.locator('pre').evaluate((el) => el.scrollLeft)).toBe(50)
  expect(await current()).toBeUndefined()
  expect(fixture.errors).toEqual([])
})

test('对话内查找限制单次翻页，继续查找可达最早的记录', async ({ page }) => {
  const fixture = await setup(page)
  await input(page).fill('本周的预算')
  await input(page).press('Enter')
  await expect(page.getByRole('table')).toBeVisible()
  const rows = fixture.records.get(fixture.chats[0]!.id)!
  const head = rows[0]!
  rows.unshift(
    ...Array.from({ length: 246 }, (_, i): Message => ({
      ...head,
      id: randomUUID(),
      taskId: randomUUID(),
      text: i ? '第' + i + '天' : '北区街道花名册',
    }))
  )
  await page.reload()
  const log = page.getByRole('log')
  const field = page.getByRole('searchbox', { name: '在对话中查找' })
  await buttons(page, '在对话中查找').click()
  await field.fill('北区街道')
  await expect(buttons(page, '查找更早的消息')).toBeVisible()
  await expect(log.locator('.user-message')).toHaveCount(238)
  await buttons(page, '查找更早的消息').click()
  await expect(log.locator('.match')).toHaveText('北区街道花名册')
  await expect(log.locator('.match')).toBeInViewport()
  await field.fill('北区')
  await field.fill('第215天')
  await field.press('Enter')
  await expect(log.locator('.match')).toHaveText('第215天')
  await expect(log.locator('.match')).toBeInViewport()
  expect(fixture.errors).toEqual([])
})

test('长粘贴先确认，取消不上传，选区和编辑提问都不会静默截断', async ({ page }) => {
  const fixture = await setup(page)
  const box = input(page)
  const draft = '需要保留的前文'
  const uploads: string[] = []
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().includes('/uploads'))
      uploads.push(request.url())
  })
  const paste = (target: typeof box, text: string) =>
    target.evaluate((el, value) => {
      const data = new DataTransfer()
      data.setData('text/plain', value)
      return el.dispatchEvent(
        new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })
      )
    }, text)
  await box.fill(draft)
  await box.press('End')
  expect(await paste(box, '行\r\n'.repeat(10_000))).toBe(false)
  await expect(buttons(page, '添加完整文本')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(box).toBeFocused()
  await expect(box).toHaveValue(draft)
  await box.selectText()
  expect(await paste(box, '行\r\n'.repeat(10_000))).toBe(true)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await box.press('Enter')
  await expect(page.getByRole('table')).toBeVisible()
  await buttons(page, '编辑并重发').click()
  const edit = page.getByRole('textbox', { name: '编辑提问' })
  await edit.fill('我的修改')
  expect(await paste(edit, '新'.repeat(20_001))).toBe(false)
  await expect(page.getByText(/已保留原文/)).toBeVisible()
  await expect(edit).toHaveValue('我的修改')
  await edit.fill('短文本')
  await expect(page.getByText(/已保留原文/)).toHaveCount(0)
  expect(uploads).toEqual([])
  expect(fixture.errors).toEqual([])
})

test('历史附件可预览下载、再次附加，重发图片保留编辑并校验模型与文件权限', async ({
  page,
}, info) => {
  const fixture = await setup(page)
  await page.setViewportSize({ width: 1440, height: 800 })
  await input(page).fill('检索附件')
  await input(page).press('Enter')
  await expect(page.getByRole('table')).toBeVisible()
  const text = '<strong>标记</strong>\n汇总：5 条'
  const png = Buffer.from(
    await page.evaluate(() => {
      const canvas = document.createElement('canvas')
      canvas.width = 1200
      canvas.height = 460
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#2d4080'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.fillStyle = '#ffee88'
      ctx.font = 'bold 120px Arial'
      ctx.fillText('2027', 120, 295)
      return canvas.toDataURL().split(',')[1]!
    }),
    'base64'
  )
  const asset = (filename: string, body: Buffer, image: boolean): Asset => ({
    filename,
    id: randomUUID(),
    status: 'available',
    purpose: image ? 'material' : 'source',
    mimeType: image ? 'image/png' : 'text/plain',
    sizeBytes: body.length,
    sha256: createHash('sha256').update(body).digest('hex'),
    revision: 1,
    validationTaskId: null,
    failure: null,
    licenseSnapshot: null,
    referenceCount: 1,
    ownerId: draftIds.deck,
    workspaceId: null,
    visibility: 'private',
  })
  const image = asset('海报.png', png, true)
  const document = asset('摘录.txt', Buffer.from(text), false)
  const records = [image, document]
  const row = fixture.records.get(fixture.chats[0]!.id)![0]!
  row.attachmentIds = records.map((item) => item.id)
  row.attachments = records.map((item) => item.filename)
  let revoked = false
  let corrupt = false
  let denyDownload = false
  await page.route('**/api/v1/assets/**', async (route) => {
    const [, id, download] = new URL(route.request().url()).pathname.split('/').slice(3)
    const item = records.find((file) => file.id === id)
    if (!item) return route.fallback()
    if (revoked || (denyDownload && download))
      return route.fulfill(
        protocolResponse({
          status: 403,
          json: {
            code: 'FORBIDDEN',
            message: '附件无权访问',
            requestId: randomUUID(),
            retryable: false,
          },
        })
      )
    const ticket: DownloadTicket = {
      assetId: item.id,
      filename: item.filename,
      sha256: item.sha256,
      url: new URL('/chat-file/' + item.id, page.url()).href,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    }
    return route.fulfill(protocolResponse({ json: download ? ticket : item }))
  })
  await page.route('**/chat-file/**', (route) => {
    const isImage = route.request().url().endsWith(image.id)
    return route.fulfill({
      body: isImage ? png : Buffer.from(corrupt ? text.replace('5', '9') : text),
      contentType: isImage ? image.mimeType : document.mimeType,
    })
  })
  await page.reload()
  const log = page.getByRole('log')
  const pic = log.getByRole('button', { name: '查看附件 海报.png' })
  const file = log.getByRole('button', { name: '查看附件 摘录.txt' })
  const dialog = page.getByRole('dialog')
  const attach = buttons(page, '再次附加')
  await pic.scrollIntoViewIfNeeded()
  await expect(pic.getByRole('img')).toBeVisible()
  await input(page).fill('保留新草稿')
  await pic.click()
  await expect(dialog.getByRole('img')).toBeInViewport({ ratio: 1 })
  await expect(attach).toBeEnabled()
  await page.screenshot({ animations: 'disabled', path: info.outputPath('chat-picture.png') })
  await attach.click()
  await expect(input(page)).toBeFocused()
  await expect(input(page)).toHaveValue('保留新草稿')
  await expect(pic.getByRole('img')).toBeVisible()
  await pic.click()
  await expect(attach).toBeDisabled()
  await expect(dialog).toContainText('已在输入框中')
  await page.keyboard.press('Escape')
  await page.reload()
  await expect(buttons(page, '移除附件 海报.png')).toBeVisible()
  await buttons(page, '移除附件 海报.png').click()
  await buttons(page, '编辑并重发').click()
  const edit = page.getByRole('textbox', { name: '编辑提问' })
  await edit.fill('核对新的图文说明')
  await edit.press('Enter')
  await expect(buttons(page, '查看对话模型')).toBeVisible()
  await expect(page.getByRole('button', { name: /通用模型 A/ })).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(edit).toHaveValue('核对新的图文说明')
  await edit.press('Escape')
  expect(fixture.posts).toHaveLength(1)
  corrupt = true
  await file.click()
  await expect(dialog.getByRole('alert')).toContainText('校验失败')
  await expect(dialog.locator('pre')).toHaveCount(0)
  await buttons(page, '下载').click()
  await expect(buttons(page, '下载')).toBeEnabled()
  await expect(dialog.getByRole('alert')).toContainText('校验失败')
  corrupt = false
  await dialog.getByRole('button', { name: '重试' }).click()
  await expect(dialog.locator('pre')).toHaveText(text)
  await expect(dialog.locator('strong')).toHaveCount(0)
  const [saved] = await Promise.all([page.waitForEvent('download'), buttons(page, '下载').click()])
  expect(await readFile(await saved.path(), 'utf8')).toBe(text)
  denyDownload = true
  await buttons(page, '下载').click()
  await expect(dialog.getByRole('alert')).toBeVisible()
  await expect(attach).toBeEnabled()
  revoked = true
  await attach.click()
  await expect(attach).toHaveCount(0)
  await expect(dialog.locator('pre')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(buttons(page, '移除附件 摘录.txt')).toHaveCount(0)
  expect(fixture.errors).toEqual([])
})

test('长对话首次打开读最近一页，向前翻页保持阅读位置，分支可带原始文件', async ({ page }) => {
  const fixture = await setup(page)
  await input(page).fill('交换材料')
  await input(page).press('Enter')
  await expect(page.getByRole('table')).toBeVisible()
  const chat = fixture.chats[0]!
  const rows = fixture.records.get(chat.id)!
  const file = randomUUID()
  rows.unshift(
    ...Array.from({ length: 74 }, (_, i): Message => ({
      ...rows[0]!,
      id: randomUUID(),
      taskId: randomUUID(),
      role: 'user',
      text: '第 ' + (i + 1) + ' 条对话',
      ...(i === 0 ? { attachmentIds: [file], attachments: ['原始预算.txt'] } : {}),
    }))
  )
  rows.push({
    ...rows[2]!,
    role: 'assistant',
    id: randomUUID(),
    text: '可核对公式 $x^2 + y^2$。\n\n[不要跳转](https://abc:xyz@example.org/)',
  })
  await page.reload()
  const log = page.getByRole('log', { name: '对话记录' })
  await expect(log.locator('math')).toHaveCount(1)
  await expect(log.getByRole('link')).toHaveCount(0)
  await expect(log.getByText('第 1 条对话', { exact: true })).toHaveCount(0)
  const earlier = buttons(page, '加载更早的消息')
  await earlier.scrollIntoViewIfNeeded()
  await log.evaluate((element) => (element.scrollTop = 0))
  const anchor = log.getByText('第 19 条对话', { exact: true })
  const original = await anchor.evaluate((node) => node.getBoundingClientRect().top)
  await earlier.click()
  await expect(earlier).toHaveCount(0)
  await expect
    .poll(async () =>
      Math.abs((await anchor.evaluate((node) => node.getBoundingClientRect().top)) - original)
    )
    .toBeLessThan(3)
  await expect(log.getByText('第 1 条对话', { exact: true })).toBeVisible()
  await buttons(page, '编辑并重发').first().click()
  const include = page.getByRole('checkbox', { name: /附上原文件/ })
  await expect(include).toBeChecked()
  await include.uncheck()
  await include.check()
  await page.getByRole('textbox', { name: '编辑提问' }).fill('用这份材料核对差异')
  await buttons(page, '作为分支发送').click()
  await expect.poll(() => fixture.posts.length).toBe(2)
  expect(fixture.posts.at(-1)).toMatchObject({ text: '用这份材料核对差异', attachmentIds: [file] })
  expect(fixture.chats).toHaveLength(2)
  expect(fixture.errors).toEqual([])
})

test('文件回执可以跨刷新预览、下载、复制，聊天可导出表格及 Markdown', async ({ page }, info) => {
  const fixture = await setup(page)
  await input(page).fill('整理本季度预算并生成表格')
  await input(page).press('Enter')
  await expect(page.getByRole('table')).toBeVisible()
  const chat = fixture.chats[0]!
  const rows = fixture.records.get(chat.id)!
  const content = '"项目","预算"\r\n"工作坊","1440"\r\n"采购,其余","36"\r\n'
  const markdown = '## 团队工作坊\n\n今天 **完成** 了采购。\n\n<script>bad()</script>'
  rows.splice(
    2,
    0,
    ...(
      [
        { name: '经费明细.csv', format: 'csv', content },
        { name: '会议纪要.md', format: 'md', content: markdown },
      ] as const
    ).map((file): Message => ({
      ...rows[1]!,
      id: randomUUID(),
      activity: {
        tool: file.format === 'csv' ? 'create_spreadsheet' : 'create_document',
        label: '生成文件',
        status: 'completed',
        file,
      },
      text: '已生成文件',
    }))
  )
  fixture.tools = fixture.tools.filter((t) => t.id !== 'presentation')
  await page.reload()
  const preview = buttons(page, '预览 经费明细.csv')
  await expect(preview).toBeVisible()
  await preview.focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: '经费明细.csv' })
  await expect(dialog.getByRole('cell', { name: '采购,其余' })).toBeVisible()
  await expect(dialog.getByRole('cell', { name: '1440' })).toBeVisible()
  await page.screenshot({ animations: 'disabled', path: info.outputPath('file-preview.png') })
  const download = async (label: string, name: string) => {
    const [file] = await Promise.all([page.waitForEvent('download'), buttons(page, label).click()])
    expect(file.suggestedFilename()).toBe(name)
    return readFile(await file.path(), 'utf8')
  }
  expect(await download('下载', '经费明细.csv')).toBe('\uFEFF' + content)
  await page.keyboard.press('Escape')
  await expect(preview).toBeFocused()
  await buttons(page, '预览 会议纪要.md').click()
  await expect(page.getByRole('dialog').getByRole('heading', { name: '团队工作坊' })).toBeVisible()
  await expect(page.getByRole('dialog').getByText('<script>bad()</script>')).toBeVisible()
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await buttons(page, '复制文件内容').click()
  // Windows 剪贴板使用 CRLF，下载文件仍按原始字节检查。
  await expect
    .poll(() =>
      page.evaluate(async () => (await navigator.clipboard.readText()).replaceAll('\r\n', '\n'))
    )
    .toBe(markdown)
  await page.keyboard.press('Escape')
  await buttons(page, '复制表格').click()
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toContain('项目\t占比\t金额')
  expect(await download('下载 CSV 表格', '表格.csv')).toContain('"设计与开发","60%","72,000 元"')
  expect(await download('下载为 Markdown', '回复.md')).toBe(responseText)
  await buttons(page, '新对话').click()
  await expect(buttons(page, '帮我写作')).toBeVisible()
  await expect(buttons(page, '制作 PPT')).toHaveCount(0)
  expect(fixture.errors).toEqual([])
})

test('回答中的表格可直接编辑并用保存键下载，预览内不再打开编辑器', async ({ page }, info) => {
  const fixture = await setup(page)
  await input(page).fill('整理预算安排')
  await input(page).press('Enter')
  const edit = buttons(page, '编辑表格')
  await expect(edit).toBeVisible()
  await edit.focus()
  await edit.press('Enter')
  const dialog = page.getByRole('dialog')
  await expect(dialog).toHaveAccessibleName('表格.csv')
  await expect(dialog.getByRole('textbox', { name: '第 1 列标题' })).toBeFocused()
  const cell = dialog.getByRole('textbox', { name: '第 2 行 · 金额' })
  await expect(cell).toHaveValue('30,000 元')
  await cell.fill('36,000 元')
  await page.screenshot({ animations: 'disabled', path: info.outputPath('reply-table.png') })
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 5500 }),
    cell.press('Control+s'),
  ])
  expect(download.suggestedFilename()).toBe('表格 - 副本.csv')
  expect(await readFile(await download.path(), 'utf8')).toContain('"用户研究","25%","36,000 元"')
  await cell.press('Escape')
  await expect(edit).toBeFocused()
  await expect(page.getByRole('log')).not.toContainText('36,000 元')
  await buttons(page, '编辑为文档').click()
  await expect(dialog.getByRole('table')).toBeVisible()
  await expect(dialog.getByRole('button', { name: '编辑表格' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(buttons(page, '编辑为文档')).toBeFocused()
  expect(fixture.posts).toHaveLength(1)
  expect(fixture.errors).toEqual([])
})

test('普通回答可编辑为文档，保留原回答和草稿，失败重试后只附上私有副本', async ({ page }, info) => {
  const fixture = await setup(page)
  fixture.answer = '## 月度复盘\n\n先讨论项目时间。'
  await input(page).fill('整理会议安排')
  await input(page).press('Enter')
  const start = buttons(page, '编辑为文档')
  await expect(start).toBeVisible()
  const draft = '根据附件安排会前准备。'
  await input(page).fill(draft)
  const assetId = randomUUID()
  const revision = '## 团队会议\n\n- 9 点讨论 **预算**\n- 10 点讨论进度\n\n明天见。'
  const uploads: string[] = []
  await page.route('**/api/v1/uploads', (route) => {
    const body = route.request().postDataJSON()
    expect(body).toMatchObject({
      visibility: 'private',
      workspaceId: null,
      mimeType: 'text/markdown',
      purpose: 'source',
      filename: '回复 - 副本.md',
      sha256: createHash('sha256').update(revision).digest('hex'),
    })
    uploads.push(body.filename)
    if (uploads.length === 1)
      return route.fulfill(
        protocolResponse({ status: 503, json: { code: 'UNAVAILABLE', message: '暂时无法上传' } })
      )
    return route.fulfill(
      protocolResponse({
        json: {
          id: randomUUID(),
          purpose: 'source',
          status: 'ready',
          assetId,
          taskId: null,
          failure: null,
          revision: 1,
          configVersion: 1,
          actualSha256: body.sha256,
          pagePreview: null,
          parts: [],
          expiresAt: '2099-01-01T00:00:00Z',
        },
      })
    )
  })
  await start.focus()
  await start.press('Enter')
  const source = page.getByRole('textbox', { name: '文档内容' })
  await expect(source).toHaveValue(fixture.answer)
  await expect(source).toBeFocused()
  await source.fill('临时想法')
  await source.press('Escape')
  await expect(page.getByRole('alertdialog')).toBeVisible()
  await buttons(page, '继续编辑').click()
  await expect(source).toHaveValue('临时想法')
  await source.fill(revision)
  const preview = page.getByRole('region', { name: '文档预览' })
  await expect(preview.getByRole('heading', { name: '团队会议' })).toBeVisible()
  await expect(preview.locator('strong')).toHaveText('预算')
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    await expect(buttons(page, '添加到提问')).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await page.screenshot({
      animations: 'disabled',
      path: info.outputPath('document-' + width + '-' + height + '.png'),
    })
  }
  expect(uploads).toEqual([])
  await buttons(page, '添加到提问').click()
  await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible()
  await expect(source).toHaveValue(revision)
  await buttons(page, '添加到提问').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(input(page)).toBeFocused()
  await expect(input(page)).toHaveValue(draft)
  await expect(buttons(page, '移除附件 回复 - 副本.md')).toBeVisible()
  expect(uploads.length).toBe(2)
  expect(fixture.posts).toHaveLength(1)
  await page.reload()
  await expect(page.getByRole('log')).toContainText('先讨论项目时间')
  await expect(page.getByRole('log')).not.toContainText('团队会议')
  await expect(buttons(page, '移除附件 回复 - 副本.md')).toBeVisible()
  await expect(input(page)).toHaveValue(draft)
  await input(page).press('Enter')
  await expect.poll(() => fixture.posts.length).toBe(2)
  expect(fixture.posts.at(-1)).toMatchObject({ text: draft, attachmentIds: [assetId] })
  expect(fixture.errors).toEqual([])
})

test('编辑表格单元格和行，下载修订版后预览原文件不受影响', async ({ page }, info) => {
  const fixture = await setup(page)
  await input(page).fill('导出采购清单')
  await input(page).press('Enter')
  await expect(page.getByRole('table')).toBeVisible()
  const messages = fixture.records.get(fixture.chats[0]!.id)!
  const content = '"项目","单价"\r\n"铅笔","10"\r\n"本子","20"\r\n'
  messages.splice(2, 0, {
    ...messages[1]!,
    id: randomUUID(),
    activity: {
      tool: 'create_spreadsheet',
      status: 'completed',
      label: '制作表格',
      file: { name: '采购.csv', format: 'csv', content },
    },
  })
  await page.reload()
  const open = buttons(page, '预览 采购.csv')
  await open.click()
  await buttons(page, '编辑副本').click()
  const cell = (name: string) => page.getByRole('textbox', { name })
  await cell('第 1 行 · 单价').fill('16')
  await buttons(page, '删除第 2 行').click()
  await expect(cell('第 2 行 · 项目')).toHaveCount(0)
  await buttons(page, '撤销删行').click()
  await expect(cell('第 2 行 · 项目')).toHaveValue('本子')
  await buttons(page, '添加一行').click()
  await expect(cell('第 3 行 · 项目')).toBeFocused()
  await cell('第 3 行 · 项目').fill('收纳"箱",\n袋子')
  await cell('第 3 行 · 单价').fill('=2+2')
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    await expect(buttons(page, '添加到提问')).toBeInViewport()
    await page.screenshot({
      animations: 'disabled',
      path: info.outputPath('sheet-' + width + '-' + height + '.png'),
    })
  }
  await buttons(page, '预览').click()
  await expect(page.getByRole('dialog').getByRole('cell', { name: '16' })).toBeVisible()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    buttons(page, '下载').click(),
  ])
  expect(download.suggestedFilename()).toBe('采购 - 副本.csv')
  expect(await readFile(await download.path(), 'utf8')).toBe(
    '\uFEFF"项目","单价"\r\n"铅笔","16"\r\n"本子","20"\r\n"收纳""箱"",\n袋子","\'=2+2"\r\n'
  )
  await page.keyboard.press('Escape')
  await expect(open).toBeFocused()
  await open.click()
  await expect(page.getByRole('dialog').getByRole('cell', { name: '10' })).toBeVisible()
  await expect(page.getByRole('dialog').getByRole('row')).toHaveCount(3)
  expect(fixture.posts).toHaveLength(1)
  expect(fixture.errors).toEqual([])
})

test('输入时可搜索、收起历史和新建，快捷建议与重复新建保留草稿', async ({ page }) => {
  const fixture = await setup(page)
  await buttons(page, '收起对话历史').click()
  const search = page.getByRole('searchbox', { name: '搜索对话' })
  await input(page).fill('团队协作手册')
  await input(page).press('Control+/')
  await expect(search).toBeFocused()
  await search.fill('预算')
  await search.press('Control+Shift+o')
  await expect(input(page)).toBeFocused()
  await expect(input(page)).toHaveValue('团队协作手册')
  await expect(search).toHaveValue('')
  await buttons(page, '帮我写作').click()
  await expect(input(page)).toHaveValue('帮我写一份团队协作手册')
  await buttons(page, '梳理思路').click()
  await expect(input(page)).toHaveValue('帮我梳理一下思路，主题是团队协作手册')
  await input(page).press('Shift+Enter')
  await input(page).pressSequentially('v2')
  expect(fixture.posts).toHaveLength(0)
  await input(page).press('Enter')
  await expect(page.getByRole('table')).toBeVisible()
  const title = fixture.chats[0]!.title
  await input(page).fill('准备下一轮')
  await input(page).press('Control+Shift+o')
  await expect(input(page)).toHaveValue('')
  await expect(input(page)).toBeFocused()
  await buttons(page, title).click()
  await expect(input(page)).toHaveValue('准备下一轮')
  expect(fixture.posts[0]?.text).toBe('帮我梳理一下思路，主题是团队协作手册\nv2')
  expect(fixture.errors).toEqual([])
})

test('历史选择的工具失效时保留草稿，用户确认移除后维持其余开关', async ({ page }) => {
  const fixture = await setup(page)
  await buttons(page, '选择工具').click()
  await page.getByRole('checkbox', { name: '日期与时区' }).uncheck()
  await page.getByRole('checkbox', { name: '演示文稿' }).check()
  await buttons(page, '完成').click()
  await input(page).fill('核对活动预算')
  fixture.tools = fixture.tools.filter((tool) => tool.id !== 'presentation')
  await page.reload()
  await expect(input(page)).toHaveValue('核对活动预算')
  await expect(page.getByRole('button', { name: /选择模型，自动选择/ })).toBeVisible()
  await input(page).press('Enter')
  await expect(page.getByRole('alert').filter({ hasText: 'presentation' })).toBeVisible()
  expect(fixture.posts).toHaveLength(0)
  await buttons(page, '移除不可用工具').click()
  await expect(page.getByRole('checkbox', { name: '日期与时区' })).not.toBeChecked()
  await buttons(page, '完成').click()
  await input(page).press('Enter')
  await expect(page.getByRole('table')).toBeVisible()
  expect(fixture.posts[0]?.agent?.toolIds).toEqual(
    fixture.tools.map((t) => t.id).filter((id) => id !== 'clock')
  )
  expect(fixture.errors).toEqual([])
})

test('英文深色短屏下工具说明与状态可读，扩展使用目录中的新名称', async ({ page }, info) => {
  const fixture = await setup(page)
  fixture.tools.push({
    id: 'calendar',
    label: 'Team calendar',
    description: 'List scheduled appointments',
    defaultEnabled: false,
    skill: null,
  })
  await page.evaluate(() => {
    localStorage.setItem('pagecraft:theme-mode', 'dark')
    localStorage.setItem('pagecraft.locale', 'en-US')
  })
  await page.setViewportSize({ width: 1440, height: 800 })
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-US')
  await buttons(page, 'Select tools').click()
  const title = page.getByRole('heading', { name: 'Conversation tools' })
  await expect(title).toBeInViewport({ ratio: 1 })
  await expect(buttons(page, 'Done')).toBeInViewport({ ratio: 1 })
  const tasks = page.getByRole('region', { name: 'Specialized tasks' })
  const extension = tasks.getByRole('checkbox', { name: 'Team calendar' })
  await expect(tasks.getByRole('checkbox', { name: 'Presentations' })).not.toBeChecked()
  await expect(extension).not.toBeChecked()
  await expect(
    page
      .getByRole('region', { name: 'General tools' })
      .getByRole('checkbox', { name: 'Calculator' })
  ).toBeChecked()
  await expect(
    page.getByText('Create, read and download Markdown, text or CSV files')
  ).toBeVisible()
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  await page.screenshot({
    animations: 'disabled',
    path: info.outputPath('tools-dark-en-1440-800.png'),
  })
  await extension.focus()
  await expect(extension).toBeInViewport({ ratio: 1 })
  await expect(title).toBeInViewport({ ratio: 1 })
  await extension.press('Space')
  await expect(extension).toBeChecked()
  await buttons(page, 'Done').click()
  const field = page.getByRole('textbox', { name: 'Message the assistant' })
  await field.fill('Can we plan the team budget?')
  await field.press('Enter')
  await expect(page.getByText('Calculation · Done')).toBeVisible()
  expect(fixture.posts[0]?.agent?.toolIds).toContain('calendar')
  expect(fixture.posts[0]?.agent?.toolIds).not.toContain('presentation')
  await expect(field).toBeInViewport()
  expect(fixture.errors).toEqual([])
})

test('移动项目保留聊天和输入，跨项目发送核对范围，移出后不自动改用个人记忆', async ({
  page,
}, info) => {
  const fixture = await setup(page)
  const first = '整理春季工坊安排'
  await input(page).fill(first)
  await input(page).press('Enter')
  await expect(page.getByRole('table')).toBeVisible()
  await input(page).fill('接下来请复核周五的计划')
  await buttons(page, '新建项目').click()
  await page.getByRole('textbox', { name: '项目名称' }).fill('春季活动')
  await buttons(page, '创建').click()
  await buttons(page, '全部对话').click()
  await buttons(page, first).click()
  await expect(input(page)).toHaveValue('接下来请复核周五的计划')
  const move = async (target: string) => {
    await buttons(page, '更多操作 ' + first).click()
    await page.getByRole('menuitem', { name: '移动到项目' }).click()
    await page.getByRole('radio', { name: target }).check()
    await buttons(page, '移动').click()
    await expect(page.getByRole('dialog', { name: '移动对话' })).toHaveCount(0)
  }
  await move('春季活动')
  await expect(buttons(page, '全部对话')).toBeVisible()
  await expect(input(page)).toHaveValue('接下来请复核周五的计划')
  await buttons(page, '管理记忆').first().click()
  await buttons(page, '项目').click()
  await page.keyboard.press('Escape')
  await input(page).press('Enter')
  await expect(page.getByRole('table')).toHaveCount(2)
  expect(fixture.posts[1]).toMatchObject({
    expectedProjectId: fixture.projects[0]!.id,
    agent: { memory: 'project' },
  })
  await page.screenshot({ animations: 'disabled', path: info.outputPath('moved-to-project.png') })
  await move('不归入项目')
  await expect(buttons(page, '全部对话')).toHaveCount(0)
  await expect(page.getByText('记忆已关', { exact: true })).toBeVisible()
  await expect(page.getByRole('table')).toHaveCount(2)
  await input(page).fill('这次单独讨论')
  await input(page).press('Enter')
  await expect(page.getByRole('table')).toHaveCount(3)
  expect(fixture.posts[2]?.expectedProjectId).toBeNull()
  expect(fixture.errors).toEqual([])
})
