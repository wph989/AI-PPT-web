import { createHash } from 'node:crypto'
import { browserExportFixture } from './browser-export-fixture'
import { blankLocalPptistDocument } from '../src/modules/exports/local-document'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import PptxGenJS from 'pptxgenjs'
import type {
  AgentPolicy,
  AiCallLog,
  AiFeature,
  AiModel,
  AiProvider,
  AiRemoteModel,
  Citation,
  Deck,
  DeckImportInput,
  DeckVersion,
  DocumentModel,
  ExportDownloadItem,
  Finding,
  KnowledgeBase,
  KnowledgeIndex,
  ManualDocumentOperationInput,
  Message,
  MessageInput,
  Proposal,
  QualityCheck,
  Schedule,
  SourceChunk,
  SourceDocument,
  SourceInput,
  SourcePolicyRevision,
  Task,
  TaskStep,
  Template,
  TemplateInput,
  UploadInput,
  WorkspaceSnapshot,
} from '@aippt/protocol/types'
import { applyDocumentChanges } from '@aippt/protocol/operations'
import { publicValidator } from '@aippt/protocol/validate'
import { draftFixture, draftIds, draftNow } from './page-draft-fixture'
import { protocolResponse, unloadFixturePage } from './protocol-fixture'
import { buildCoverModel } from './cover-fixture'

test.afterEach(unloadFixturePage)

const screenDir = resolve(process.cwd(), 'test-results/flagship-screens')

async function interruptedDeck(page: Page, conflict = false) {
  await installWorkflowFixtures(page)
  const { workspace, task } = draftFixture()
  workspace.writeControl.mode = 'editable'
  workspace.writeControl.generationTaskId = null
  workspace.activeTaskIds = []
  const deckId = workspace.deck.id
  const base = { deckId, proposal: null, createdAt: draftNow }
  const messages: Message[] = [
    { ...base, id: draftIds.slide, role: 'user', text: '写一段开场白。' },
    {
      ...base,
      id: draftIds.shape,
      role: 'assistant',
      text: '早上好，今天要分享的是',
      stopped: true,
    },
  ]
  const attempts: string[] = []
  const requests: MessageInput[] = []
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    const send = (json: unknown, status = 200) => route.fulfill(protocolResponse({ json, status }))
    if (path.endsWith('/workspace')) return send(workspace)
    if (path.endsWith('/tasks/' + task.id))
      return send({ ...task, state: 'succeeded', waitReason: null, allowedActions: [] })
    if (path.endsWith('/proposals'))
      return send({ items: [], nextCursor: null, totalCount: 0, snapshotAt: draftNow })
    if (!path.endsWith('/messages')) return route.fallback()
    if (request.method() === 'GET')
      return send({
        items: messages,
        nextCursor: null,
        totalCount: messages.length,
        snapshotAt: draftNow,
      })
    const input = request.postDataJSON() as MessageInput
    requests.push(input)
    expect(request.headers()['x-aippt-after-message']).toBeUndefined()
    expect(request.headers()['x-aippt-authoring-mode']).toBeUndefined()
    if (!conflict || !attempts.length) {
      expect(input.text).toBe('请从刚才停止的位置继续回答。')
      expect(input.attachmentIds).toEqual([])
      expect(request.headers()['x-aippt-continue-from']).toBe(draftIds.shape)
    } else expect(request.headers()['x-aippt-continue-from']).toBeUndefined()
    attempts.push(request.headers()['idempotency-key']!)
    if (conflict && attempts.length === 1) {
      messages.push(
        { ...base, id: crypto.randomUUID(), role: 'user', text: '换成下午的开场。' },
        { ...base, id: crypto.randomUUID(), role: 'assistant', text: '各位来宾，下午好。' }
      )
      return send(
        {
          requestId: crypto.randomUUID(),
          code: 'CHAT_CONTINUE_CHANGED',
          message: '对话已有变化，未续写这段回答。请核对最新消息。',
          retryable: false,
        },
        409
      )
    }
    if (conflict || attempts.length === 1) {
      messages.push(
        { ...base, id: draftIds.step, role: 'user', text: input.text, taskId: task.id },
        {
          ...base,
          id: task.id,
          role: 'assistant',
          text: '如何用一张图说明产品价值。',
          taskId: task.id,
        }
      )
      if (!conflict) return route.abort('connectionreset')
    }
    return send(
      {
        requestId: draftIds.step,
        resourceId: draftIds.step,
        messageId: draftIds.step,
        taskId: task.id,
        statusUrl: '/api/v1/tasks/' + task.id,
        resourceUrl: '/api/v1/decks/' + deckId + '/messages',
      },
      202
    )
  })
  await page.goto('/#/editor?deck=' + deckId)
  const box = page.getByRole('textbox', { name: '给助手发消息' })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await box.fill('不要发送这份草稿')
  await page.evaluate((id) => {
    const key = Object.keys(sessionStorage).find((key) => key.endsWith('deck/' + id))!
    const snapshot = JSON.parse(sessionStorage.getItem(key)!)
    snapshot.files = [{ assetId: id, filename: '新问题.txt' }]
    sessionStorage.setItem(key, JSON.stringify(snapshot))
  }, deckId)
  await page.reload()
  await expect(button('移除附件 新问题.txt')).toBeVisible()
  return { attempts, requests, box, button }
}

test('文稿对话续写绑定中断回复，回执丢失后刷新仍保留下一问和附件', async ({ page }, info) => {
  const { attempts, box, button } = await interruptedDeck(page)
  await button('继续回答').click()
  await expect(button('重新核对')).toBeVisible()
  await page.reload()
  await expect.poll(() => attempts.length).toBe(2)
  await expect(page.getByText('如何用一张图说明产品价值。')).toBeVisible()
  await expect(box).toHaveValue('不要发送这份草稿')
  await expect(box).toBeEnabled()
  await expect(button('移除附件 新问题.txt')).toBeVisible()
  await expect(button('继续回答')).toHaveCount(0)
  expect(new Set(attempts).size).toBe(1)
  await page.screenshot({ animations: 'disabled', path: info.outputPath('editor-continued.png') })
})

test('文稿对话在续写冲突后回读，编辑重发不带走下一问的附件和授权', async ({ page }, info) => {
  const { button, box, requests } = await interruptedDeck(page, true)
  await page.getByRole('combobox', { name: '权限模式' }).selectOption({ label: '全部权限' })
  await button('继续回答').focus()
  await page.keyboard.press('Enter')
  await expect(page.getByText(/未续写这段回答/)).toBeVisible()
  await expect(page.getByText('各位来宾，下午好。')).toBeVisible()
  await expect(button('继续回答')).toHaveCount(0)
  await expect(box).toHaveValue('不要发送这份草稿')
  await button('编辑并重发').last().focus()
  await page.keyboard.press('Enter')
  const edit = page.getByRole('textbox', { name: '编辑提问' })
  await edit.fill('用一个问题作为开场白')
  await edit.press('Enter')
  await expect(page.getByText('如何用一张图说明产品价值。')).toBeVisible()
  await expect(box).toHaveValue('不要发送这份草稿')
  await expect(box).toBeEnabled()
  await expect(button('移除附件 新问题.txt')).toBeVisible()
  expect(requests).toHaveLength(2)
  expect(requests[1]).toMatchObject({ text: '用一个问题作为开场白', attachmentIds: [] })
  await page.screenshot({ animations: 'disabled', path: info.outputPath('editor-resend.png') })
})

async function queueInEditor(page: Page) {
  await installWorkflowFixtures(page)
  const { workspace, task } = draftFixture()
  workspace.writeControl.mode = 'editable'
  workspace.writeControl.generationTaskId = null
  const deckId = workspace.deck.id
  const base = { deckId, proposal: null, createdAt: draftNow }
  const first = {
    ...base,
    taskId: task.id,
    id: draftIds.slide,
    role: 'user',
    text: '怎么开场？',
  } as const
  const messages: Message[] = [first]
  const next = crypto.randomUUID()
  const requests: { input: MessageInput; previous?: string }[] = []
  const state = {
    phase: 'deck_conversation',
    status: 'running' as Task['state'],
    holdHistory: Promise.resolve(),
  }
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    const send = (json: unknown, status = 200) => route.fulfill(protocolResponse({ json, status }))
    if (path.endsWith('/workspace')) return send(workspace)
    if (path.endsWith('/tasks/' + task.id) || path.endsWith('/tasks/' + next)) {
      const id = path.split('/').at(-1)!
      const done = state.status === 'succeeded'
      return send({
        ...task,
        id,
        state: state.status,
        waitReason: state.status === 'waiting' ? 'external_reconciliation' : null,
        allowedActions: done ? [] : ['cancel'],
        eventCursor: id + '-' + state.phase + '-' + state.status,
        stepsUrl: '/api/v1/tasks/' + id + '/steps',
        progress: {
          phase: state.phase,
          pageProgress: null,
          completedUnits: done ? 1 : 0,
          totalUnits: 1,
          message: done ? '已完成' : '正在回复你的要求…',
        },
      } satisfies Task)
    }
    if (path.endsWith('/proposals'))
      return send({ items: [], nextCursor: null, totalCount: 0, snapshotAt: draftNow })
    if (!path.endsWith('/messages')) return route.fallback()
    if (request.method() === 'GET') {
      await state.holdHistory
      return send({
        items: messages,
        nextCursor: null,
        totalCount: messages.length,
        snapshotAt: draftNow,
      })
    }
    const input = request.postDataJSON() as MessageInput
    requests.push({ input, previous: request.headers()['x-aippt-after-message'] })
    const id = crypto.randomUUID()
    messages.push(
      { ...base, id, role: 'user', text: input.text, taskId: next },
      {
        ...base,
        id: crypto.randomUUID(),
        role: 'assistant',
        text: '你上一次坐地铁是什么时候？',
        taskId: next,
      }
    )
    return send(
      {
        requestId: next,
        resourceId: id,
        messageId: id,
        taskId: next,
        statusUrl: '/api/v1/tasks/' + next,
        resourceUrl: '/api/v1/decks/' + deckId + '/messages',
      },
      202
    )
  })
  await page.goto('/#/editor?deck=' + deckId)
  const box = page.getByRole('textbox', { name: '给助手发消息' })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const draft = '用地铁举一个例子。'
  await box.fill(draft)
  await expect(button('排队发送')).toBeEnabled()
  await box.press('Control+Enter')
  await expect(button('取消排队')).toBeVisible()
  await expect(box).not.toBeEditable()
  return {
    state,
    box,
    button,
    requests,
    draft,
    finish: () => {
      messages.push({
        ...base,
        id: draftIds.shape,
        role: 'assistant',
        text: '可以先问一个问题。',
        taskId: task.id,
      })
      workspace.activeTaskIds = []
      state.status = 'succeeded'
    },
  }
}

test('文稿问答排队等正文到达后携带上一问身份发送一次', async ({ page }, info) => {
  const { state, box, button, requests, draft, finish } = await queueInEditor(page)
  for (const [width, height] of [
    [1440, 800],
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
  ]) {
    await page.setViewportSize({ width, height })
    await expect(box).toBeInViewport()
    await expect(button('取消排队')).toBeInViewport()
    await expect(button('立即补充')).toBeInViewport()
    await page.screenshot({
      animations: 'disabled',
      path: info.outputPath(`editor-queue-${width}-${height}.png`),
    })
  }
  let release!: () => void
  state.holdHistory = new Promise<void>((resolve) => {
    release = resolve
  })
  finish()
  try {
    await expect(button('立即补充')).toHaveCount(0)
    await expect(button('取消排队')).toBeVisible()
    expect(requests).toHaveLength(0)
  } finally {
    release()
  }
  await expect(page.getByText('可以先问一个问题。')).toBeVisible()
  await expect(page.getByText('你上一次坐地铁是什么时候？')).toBeVisible()
  await expect(box).toHaveValue('')
  expect(requests).toMatchObject([
    { previous: draftIds.slide, input: { text: draft, target: { scope: 'deck' } } },
  ])
})

test('文稿问答转为改稿时取消排队并保留下一问', async ({ page }) => {
  const { state, box, button, requests, draft } = await queueInEditor(page)
  state.status = 'waiting'
  await expect(page.getByText(/模型尚未返回完整结果，正在核对/).first()).toBeVisible()
  await expect(button('取消排队')).toBeVisible()
  state.status = 'running'
  state.phase = 'slide_edit'
  await expect(page.getByText('排队已取消，草稿已保留。')).toBeVisible()
  await expect(button('排队发送')).toHaveCount(0)
  await expect(box).toBeEditable()
  await expect(box).toHaveValue(draft)
  expect(requests).toHaveLength(0)
})

test('普通对话原位增长，终态回读失败后自动补齐回复', async ({ page }, info) => {
  test.setTimeout(90_000)
  await installWorkflowFixtures(page)
  const { workspace, task } = draftFixture()
  workspace.writeControl.mode = 'editable'
  workspace.writeControl.generationTaskId = null
  let phase = 0
  let failed = false
  let workspaces = 0
  const reply = '建议先明确听众，再组织内容。'
  const partial = '建议先明确听众'
  task.createdAt = new Date().toISOString()
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    const send = (json: unknown, status = 200) => route.fulfill(protocolResponse({ json, status }))
    if (path.endsWith('/workspace')) {
      workspaces++
      return send(workspace)
    }
    const done = phase === 3
    if (path.endsWith('/tasks/' + task.id))
      return send({
        ...task,
        eventCursor: 'reply-' + phase,
        state: done ? 'succeeded' : 'running',
        waitReason: null,
        allowedActions: done ? [] : ['cancel'],
        progress: {
          phase: 'deck_conversation',
          pageProgress: null,
          completedUnits: done ? 1 : 0,
          totalUnits: 1,
          message: done ? '已完成' : phase === 1 ? '正在检索参考资料…' : '正在回复你的要求…',
        },
      } satisfies Task)
    if (path.endsWith('/messages') || path.endsWith('/proposals')) {
      const final = done && path.endsWith('/messages')
      if (final && !failed) {
        failed = true
        return send({ code: 'UNAVAILABLE', message: '对话暂时不可用' }, 503)
      }
      const items =
        phase >= 2 && path.endsWith('/messages')
          ? [
              {
                id: draftIds.shape,
                role: 'system',
                text: '已完成读取当前文稿。',
                proposal: null,
                deckId: workspace.deck.id,
                createdAt: draftNow,
              },
              {
                id: draftIds.step,
                role: 'system',
                text: '已完成检索参考资料。',
                proposal: null,
                deckId: workspace.deck.id,
                createdAt: draftNow,
              },
              {
                id: task.id,
                role: 'assistant',
                text: final ? reply : partial,
                proposal: null,
                deckId: workspace.deck.id,
                createdAt: draftNow,
              },
            ]
          : []
      return send({ items, nextCursor: null, totalCount: items.length, snapshotAt: draftNow })
    }
    return route.fallback()
  })
  await page.goto('/#/editor?deck=' + workspace.deck.id)
  await expect(page.getByText('正在回复你的要求…', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '停止回复', exact: true })).toBeVisible()
  await expect(page.getByText(/PPT 正在生成|停止生成/)).toHaveCount(0)
  await page.getByRole('button', { name: '收起协作面板' }).click()
  await page.getByRole('button', { name: '查看对话进度' }).click()
  const beforeStreaming = workspaces
  phase = 1
  await expect(page.getByText('正在检索参考资料…', { exact: true })).toBeVisible()
  phase = 2
  const history = page.getByRole('log', { name: '对话记录' })
  const liveText = history.getByText(partial, { exact: true })
  await expect(liveText).toBeVisible()
  const liveNode = await liveText.elementHandle()
  expect(workspaces).toBe(beforeStreaming)
  const activity = history.locator('summary').filter({ hasText: '2 次工具调用' })
  const search = history.locator('ol').getByText('已完成检索参考资料。')
  await expect(activity.getByText('已完成检索参考资料。')).toBeVisible()
  await expect(activity).toBeVisible()
  await expect(search).toBeHidden()
  await activity.press('Enter')
  await expect(search).toBeVisible()
  for (const [width, height] of [
    [1440, 800],
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
  ]) {
    await page.setViewportSize({ width, height })
    const stop = page.getByRole('button', { name: '停止回复', exact: true })
    await expect(stop).toHaveAttribute('aria-keyshortcuts', 'Escape')
    await expect(stop).toBeInViewport()
    await expect(page.getByRole('textbox', { name: '给助手发消息' })).toBeInViewport()
    await expect(liveText).toBeInViewport()
    await page.screenshot({ path: info.outputPath(`ordinary-chat-${width}-${height}.png`) })
  }
  phase = 3
  await expect(page.getByText(reply)).toBeVisible({ timeout: 12000 })
  await expect(search).toBeVisible()
  await activity.press('Space')
  await expect(search).toBeHidden()
  expect(await liveNode?.evaluate((node) => node.isConnected && node.textContent)).toBe(reply)
  expect(failed).toBe(true)
  await expect(page.getByText('对话暂时不可用')).toHaveCount(0)
  await expect(page.getByText('回复已完成')).toHaveCount(0)
  await expect(page.getByRole('status').filter({ hasText: '助手已回复。' })).toHaveCount(1)
  await expect(page.getByText(/PPT 已生成/)).toHaveCount(0)
})

function customBranch(title: string, maxLength = 20000) {
  return {
    type: 'object',
    title,
    properties: { text: { type: 'string', minLength: 1, maxLength } },
    required: ['text'],
    additionalProperties: false,
  }
}

test('三题可切换改选、自填和一次提交，断线重试沿用整组答案', async ({ page }, info) => {
  await installWorkflowFixtures(page)
  const { workspace, task } = draftFixture()
  workspace.writeControl.mode = 'editable'
  workspace.writeControl.generationTaskId = null
  const interrupts = [
    { message: '听众是谁？', options: ['客户', '管理层'] },
    { message: '计划讲多久？', options: ['5 分钟', '15 分钟'] },
    { message: '重点讲什么？', options: ['营收', '增长'] },
  ].map(({ message, options }, i) => ({
    id: `00000000-0000-4000-8000-00000000000${i}`,
    reason: 'scope_required',
    message,
    metadata: { basisHash: String(i + 1).repeat(64) },
    responseSchema: {
      oneOf: [
        ...options.map((title, n) => ({ title, const: 'choice-' + (n + 1) })),
        customBranch('自定义回答', 6662),
      ],
    },
  }))
  const attempts: unknown[] = []
  const reply = '收到，我会按管理层、15 分钟、客户留存来拟方案。'
  let done = false
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    const send = (json: unknown, status = 200) => route.fulfill(protocolResponse({ status, json }))
    if (path.endsWith('/workspace')) return send(workspace)
    if (path.endsWith('/tasks/' + task.id))
      return send({
        ...task,
        eventCursor: done ? 'done' : 'waiting',
        state: done ? 'succeeded' : 'waiting',
        waitReason: done ? null : 'user_decision',
        allowedActions: done ? [] : ['cancel'],
        progress: {
          phase: done ? 'succeeded' : 'waiting',
          pageProgress: null,
          completedUnits: done ? 1 : 0,
          totalUnits: 1,
          message: '核对需求',
        },
      } satisfies Task)
    if (path.endsWith('/proposals') || path.endsWith('/messages')) {
      expect(request.method()).toBe('GET')
      const items =
        done && path.endsWith('/messages')
          ? [
              {
                id: task.id,
                role: 'assistant',
                text: reply,
                proposal: null,
                deckId: workspace.deck.id,
                createdAt: draftNow,
              },
            ]
          : []
      return send({ items, nextCursor: null, totalCount: items.length, snapshotAt: draftNow })
    }
    if (!path.endsWith('/agent/decisions')) return route.fallback()
    const { threadId, runId, resume } = request.postDataJSON()
    expect(threadId).toBe(task.id)
    if (resume) {
      attempts.push({ key: request.headers()['idempotency-key'], body: request.postDataJSON() })
      expect(resume).toEqual(
        interrupts.map(({ id, metadata }, i) => ({
          interruptId: id,
          status: 'resolved',
          metadata,
          payload: ['choice-2', 'choice-2', { text: '客户留存' }][i],
        }))
      )
      if (attempts.length === 1)
        return send({ code: 'SERVICE_UNAVAILABLE', message: '暂时未收到回执' }, 503)
      expect(attempts[1]).toEqual(attempts[0])
      done = true
    }
    const result = done
      ? {
          requestId: runId,
          resourceId: runId,
          messageId: runId,
          taskId: task.id,
          statusUrl: '/api/v1/tasks/' + task.id,
          resourceUrl: '/api/v1/messages/' + runId,
        }
      : undefined
    return route.fulfill(
      protocolResponse({
        status: 200,
        contentType: 'text/event-stream',
        body: [
          { type: 'RUN_STARTED', threadId, runId, protocolVersion: '1.0' },
          {
            type: 'RUN_FINISHED',
            threadId,
            runId,
            outcome: done ? { type: 'success' } : { type: 'interrupt', interrupts },
            result,
          },
        ]
          .map((e) => 'data: ' + JSON.stringify(e) + '\n\n')
          .join(''),
      })
    )
  })
  await page.goto('/#/editor?deck=' + workspace.deck.id)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const composer = page.getByRole('textbox', { name: '给助手发消息' })
  const custom = page.getByRole('textbox', { name: '自定义回答' })
  const submit = button('提交回答')
  await expect(submit).toBeDisabled()
  await composer.fill('稍后再聊')
  await button('第 3 题，待答').click()
  await button('自定义回答').click()
  await expect(custom).toBeFocused()
  await expect(custom).toHaveValue('')
  await expect(composer).toHaveValue('稍后再聊')
  await expect(page.getByText('已答 0/3')).toBeVisible()
  await custom.fill('   ')
  await custom.press('Enter')
  await expect(button('完成填写')).toBeDisabled()
  await expect(page.getByText('已答 0/3')).toBeVisible()
  await custom.press('1')
  await expect(custom).toHaveValue('   1')
  await custom.fill('客户留存')
  await custom.press('Enter')
  await expect(composer).toHaveValue('稍后再聊')
  await button('第 1 题，待答').click()
  await button('客户').click()
  await expect(submit).toBeDisabled()
  await button('第 2 题，待答').click()
  await button('15 分钟').click()
  await expect(submit).toBeEnabled()
  await button('第 1 题，已答').click()
  await expect(button('客户')).toHaveAttribute('aria-pressed', 'true')
  await button('管理层').click()
  await expect(button('客户')).toHaveAttribute('aria-pressed', 'false')
  await button('自定义回答').click()
  await expect(submit).toBeDisabled()
  await expect(custom).toHaveValue('')
  await button('管理层').click()
  await button('第 3 题，已答').click()
  await button('自定义回答').click()
  await expect(custom).toHaveValue('客户留存')
  await custom.press('Escape')
  await button('稍后回答').click()
  await button('查看待答问题').click()
  await expect(button('自定义回答')).toHaveText('客户留存')
  for (const [width, height] of [
    [1440, 800],
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
  ]) {
    await page.setViewportSize({ width, height })
    await expect(submit).toBeInViewport()
    await expect(composer).toBeInViewport()
    await page.screenshot({ path: info.outputPath(`decision-multi-${width}-${height}.png`) })
    await button('自定义回答').click()
    await expect(custom).toBeFocused()
    await expect(custom).toHaveValue('客户留存')
    await expect(composer).toBeInViewport()
    await expect(button('完成填写')).toBeInViewport()
    await page.screenshot({ path: info.outputPath(`decision-custom-${width}-${height}.png`) })
    await button('完成填写').click()
  }
  expect(attempts).toHaveLength(0)
  await submit.click()
  await button('重新核对').click()
  await expect(page.getByText(reply)).toBeVisible()
  await expect(composer).toHaveValue('稍后再聊')
  await expect(submit).toHaveCount(0)
  expect(attempts).toHaveLength(2)
})

test('确认方案后异步生成，提问、追问和调整都保留原任务', async ({ page }, info) => {
  test.setTimeout(90_000)
  const { workspace, task } = draftFixture()
  workspace.activeTaskIds = []
  await installWorkflowFixtures(page)
  const id = (seq: number) => `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`
  const messages: Message[] = []
  const inputs: MessageInput[] = []
  const controls: Task['allowedActions'][number][] = []
  const replies = new Map<string, Task>()
  const stopped: string[] = []
  const decision = {
    decisionId: id(701),
    reason: 'high_impact_confirmation',
    message: '为管理团队制作两页，先讲年度目标，再说明行动计划。',
    options: ['确认，开始生成', '先调整需求'],
    basisHash: 'a'.repeat(64),
    status: 'waiting',
  }
  let questionRunId = ''
  let answerCount = 0
  let phase: 'confirm' | 'running' | 'paused' | 'done' = 'confirm'
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname.replace('/api/v1', '')
    const send = (json: unknown, status = 200) => route.fulfill(protocolResponse({ status, json }))
    if (path.endsWith('/workspace')) return send(workspace)
    if (path.endsWith('/agent/decisions')) {
      const { threadId, runId, protocolVersion, resume, forwardedProps } = request.postDataJSON()
      expect(threadId).toBe(task.id)
      expect(protocolVersion).toBe('1.0')
      expect(request.headers()['idempotency-key']).toBeTruthy()
      expect(request.headers()['x-csrf-token']).toBeTruthy()
      const events = (outcome: unknown, result?: unknown) =>
        route.fulfill(
          protocolResponse({
            status: 200,
            contentType: 'text/event-stream',
            body: [
              { type: 'RUN_STARTED', threadId, runId, protocolVersion },
              { type: 'RUN_FINISHED', threadId, runId, outcome, result },
            ]
              .map((event) => 'data: ' + JSON.stringify(event) + '\n\n')
              .join(''),
          })
        )
      if (!resume) {
        questionRunId = runId
        return events({
          type: 'interrupt',
          interrupts: [
            {
              id: decision.decisionId,
              reason: decision.reason,
              message: decision.message,
              metadata: { basisHash: decision.basisHash },
              responseSchema: {
                oneOf: [
                  { title: decision.options[0], const: 'choice-1' },
                  customBranch('自定义要求'),
                ],
              },
            },
          ],
        })
      }
      expect(runId).not.toBe(questionRunId)
      expect(resume).toEqual([
        {
          interruptId: decision.decisionId,
          status: 'resolved',
          payload: 'choice-1',
          metadata: { basisHash: decision.basisHash },
        },
      ])
      expect(forwardedProps.basis.contentRevision).toBe(workspace.documentModel.contentRevision)
      answerCount++
      const messageId = id(712)
      phase = 'running'
      messages.push({
        id: messageId,
        role: 'user',
        text: decision.options[0]!,
        createdAt: draftNow,
        deckId: workspace.deck.id,
        proposal: null,
      })
      return events(
        { type: 'success' },
        {
          requestId: messageId,
          resourceId: messageId,
          messageId,
          taskId: task.id,
          statusUrl: '/api/v1/tasks/' + task.id,
          resourceUrl: '/api/v1/messages/' + messageId,
        }
      )
    }
    if (path.endsWith('/proposals')) {
      return send({ items: [], nextCursor: null, totalCount: 0, snapshotAt: draftNow })
    }
    if (path.endsWith('/messages')) {
      if (request.method() === 'GET') {
        return send({
          items: messages,
          nextCursor: null,
          totalCount: messages.length,
          snapshotAt: draftNow,
        })
      }
      const input = request.postDataJSON() as MessageInput
      expect(publicValidator.check('MessageInput', input)).toEqual([])
      inputs.push(input)
      const n = inputs.length + answerCount
      const messageId = id(710 + n)
      messages.push({
        id: messageId,
        role: 'user',
        text: input.text,
        createdAt: draftNow,
        deckId: task.deckId!,
        proposal: null,
      })
      const taskId = n > 2 ? id(720 + n) : task.id
      if (n > 2) {
        const running = input.text === '介绍一下行动计划'
        replies.set(taskId, {
          ...task,
          id: taskId,
          state: running ? 'running' : 'succeeded',
          allowedActions: running ? ['cancel'] : [],
          waitReason: null,
          progress: {
            phase: 'conversation',
            message: running ? '正在回复你的要求…' : '回复完成',
            completedUnits: running ? 0 : 1,
            totalUnits: 1,
            pageProgress: null,
          },
          stepsUrl: `/api/v1/tasks/${taskId}/steps`,
        })
        if (!running)
          messages.push({
            id: id(730 + n),
            role: 'assistant',
            createdAt: draftNow,
            deckId: task.deckId!,
            proposal: null,
            text:
              [
                '还在制作行动计划。',
                '你想讨论配色，还是让我改正在做的页面？',
                '已把配色调整转交给生成任务。',
              ][n - 3] ?? '可以，暂停期间仍然可以继续讨论。',
          })
      }
      return send(
        {
          requestId: taskId,
          resourceId: messageId,
          messageId,
          taskId,
          statusUrl: `/api/v1/tasks/${taskId}`,
          resourceUrl: `/api/v1${path}`,
        },
        202
      )
    }
    if (path === `/tasks/${task.id}`) {
      const pages = task.progress.pageProgress!
      const current = {
        ...task,
        eventCursor: 'fixture',
        state:
          phase === 'confirm'
            ? 'waiting'
            : phase === 'running'
              ? 'running'
              : phase === 'paused'
                ? 'paused'
                : 'succeeded',
        waitReason: phase === 'confirm' ? 'user_decision' : null,
        allowedActions:
          phase === 'running' || phase === 'confirm'
            ? ['pause', 'cancel']
            : phase === 'paused'
              ? ['resume', 'cancel']
              : [],
        progress: {
          ...task.progress,
          phase:
            phase === 'confirm'
              ? 'waiting'
              : phase === 'done'
                ? 'succeeded'
                : phase === 'paused'
                  ? 'paused'
                  : 'running',
          completedUnits: phase === 'done' ? 1 : 0,
          totalUnits: phase === 'confirm' ? null : 1,
          message:
            phase === 'confirm'
              ? '等待确认方案'
              : phase === 'done'
                ? '所有页面已写入画布'
                : phase === 'paused'
                  ? '生成已暂停'
                  : '正在制作行动计划',
          pageProgress:
            phase === 'confirm'
              ? null
              : {
                  ...pages,
                  plannedPages: 2,
                  adoptedPages: phase === 'done' ? 2 : 1,
                  awaitingConversionPages: 0,
                },
        },
      } satisfies Task
      expect(publicValidator.check('Task', current)).toEqual([])
      return send(current)
    }
    if (path === `/tasks/${task.id}/controls` && request.method() === 'POST') {
      const body = request.postDataJSON() as {
        commandId: string
        action: Task['allowedActions'][number]
      }
      expect(request.headers()['idempotency-key']).toBe(body.commandId)
      controls.push(body.action)
      if (body.action === 'pause') phase = 'paused'
      if (body.action === 'resume') phase = 'running'
      if (body.action === 'cancel') phase = 'done'
      return send({
        id: body.commandId,
        taskId: task.id,
        action: body.action,
        status: 'accepted',
        taskState: phase === 'paused' ? 'paused' : phase === 'done' ? 'cancelled' : 'running',
        taskRevision: 2,
        reason: null,
      })
    }
    const reply = replies.get(path.split('/').at(-2) ?? '')
    if (reply && path.endsWith('/controls') && request.method() === 'POST') {
      const { action, commandId } = request.postDataJSON()
      expect(action).toBe('cancel')
      stopped.push(reply.id)
      reply.state = 'cancelled'
      reply.revision++
      reply.allowedActions = []
      return send({
        id: commandId,
        taskId: reply.id,
        action,
        status: 'accepted',
        taskState: reply.state,
        taskRevision: reply.revision,
        reason: null,
      })
    }
    if (replies.has(path.split('/').at(-1) ?? '')) return send(replies.get(path.split('/').at(-1)!))
    return route.fallback()
  })
  await page.goto('/#/editor?deck=' + workspace.deck.id)
  const composer = page.getByRole('textbox', { name: '给助手发消息' })
  async function say(text: string) {
    await composer.fill(text)
    await composer.press('Enter')
    await expect(composer).toHaveValue('')
  }
  await say('做一份两页的年度计划 PPT')
  await expect(page.getByRole('heading', { name: '请确认方案' })).toBeVisible()
  await expect(page.getByRole('progressbar', { name: '已写入页面' })).toHaveCount(0)
  const reopenQuestion = page.getByRole('button', { name: '查看待答问题' })
  const choices = page.getByRole('region', { name: '请确认方案' })
  const confirm = choices.getByRole('button', { name: '确认，开始生成' })
  const revise = choices.getByRole('button', { name: '自定义要求' })
  await composer.fill('暂存的追问')
  await expect(choices).toBeVisible()
  await expect(composer).toBeFocused()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('button', { name: '创作计划', exact: true }).click()
  await expect(choices).toBeHidden()
  await page.getByRole('button', { name: '对话', exact: true }).click()
  await expect(choices).toBeVisible()
  await expect(composer).toHaveValue('暂存的追问')
  for (const [width, height] of [
    [1440, 800],
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
  ]) {
    await page.setViewportSize({ width, height })
    await expect(choices.getByRole('button', { name: '稍后回答' })).toBeInViewport()
    await expect(confirm).toBeInViewport()
    expect((await choices.boundingBox())!.y + (await choices.boundingBox())!.height).toBeLessThan(
      (await composer.boundingBox())!.y
    )
    await expect(page.getByRole('group', { name: '任务进度' })).toHaveCount(0)
    await expect(composer).toBeInViewport()
    await page.screenshot({ path: info.outputPath(`decision-options-${width}-${height}.png`) })
  }
  await confirm.focus()
  await confirm.press('ArrowDown')
  await expect(revise).toBeFocused()
  await revise.press('1')
  await expect(confirm).toBeFocused()
  expect(inputs).toHaveLength(1)
  await confirm.press('Escape')
  await expect(choices).toHaveCount(0)
  await expect(reopenQuestion).toBeFocused()
  await expect(composer).toHaveValue('暂存的追问')
  expect(inputs).toHaveLength(1)
  await reopenQuestion.press('Enter')
  await expect(confirm).toBeFocused()
  await choices.getByRole('button', { name: '稍后回答' }).click()
  await expect(choices).toHaveCount(0)
  await expect(reopenQuestion).toBeFocused()
  await expect(composer).toHaveValue('暂存的追问')
  expect(inputs).toHaveLength(1)
  await reopenQuestion.click()
  await revise.click()
  const custom = page.getByRole('textbox', { name: '自定义要求' })
  await expect(custom).toBeFocused()
  await expect(composer).toHaveValue('暂存的追问')
  await expect(page.getByRole('button', { name: '提交回答' })).toBeDisabled()
  await custom.fill('换成季度计划')
  await custom.press('Escape')
  await expect(revise).toBeFocused()
  await expect(composer).toHaveValue('暂存的追问')
  await revise.click()
  await expect(custom).toHaveValue('换成季度计划')
  await custom.press('Escape')
  expect(inputs).toHaveLength(1)
  expect(answerCount).toBe(0)
  await confirm.press('Enter')
  await expect(choices).toHaveCount(0)
  await expect(page.getByText('已写入画布 1/2 页')).toBeVisible()
  expect(answerCount).toBe(1)
  expect(inputs).toHaveLength(1)
  await expect(composer).toHaveValue('暂存的追问')
  await say('进度如何？')
  await expect(page.getByText('还在制作行动计划。')).toBeVisible()
  await say('感觉配色有点奇怪')
  await expect(page.getByText('你想讨论配色，还是让我改正在做的页面？')).toBeVisible()
  await expect(page.getByText('已写入画布 1/2 页')).toHaveCount(1)
  await expect(page.getByText('阶段 0/1')).toHaveCount(0)
  await say('把第二页改成深蓝色')
  await expect(page.getByText('已把配色调整转交给生成任务。')).toBeVisible()
  await page.getByRole('button', { name: '创作计划', exact: true }).click()
  const taskStatus = page.getByRole('group', { name: 'PPT 生成任务状态' })
  await expect(taskStatus).toContainText('正在制作行动计划')
  await page.screenshot({ path: info.outputPath('task-progress-while-planning.png') })
  await taskStatus.getByRole('button', { name: '查看对话' }).click()
  await expect(page.getByRole('textbox', { name: '给助手发消息' })).toBeVisible()
  await page.getByRole('button', { name: '收起协作面板' }).click()
  const runningTaskLink = page.getByRole('button', { name: 'PPT 正在生成 · 查看进度' })
  await expect(runningTaskLink).toBeVisible()
  await page.screenshot({ path: info.outputPath('task-progress-with-chat-collapsed.png') })
  await runningTaskLink.click()
  await expect(page.getByRole('textbox', { name: '给助手发消息' })).toBeVisible()
  await expect(page.getByRole('button', { name: '停止生成' })).toBeVisible()
  await expect(page.getByText('已写入画布 1/2 页')).toBeVisible()
  await page.getByRole('button', { name: '暂停生成' }).click()
  await expect(page.getByText('生成已暂停', { exact: true })).toBeVisible()
  await expect(composer).toBeEditable()
  await expect(page.getByRole('button', { name: '继续生成' })).toBeVisible()
  await page.screenshot({ path: info.outputPath('generation-paused-chat-available.png') })
  await page.getByRole('button', { name: '收起协作面板' }).click()
  const pausedTaskLink = page.getByRole('button', { name: 'PPT 已暂停 · 查看进度' })
  await expect(pausedTaskLink).toBeVisible()
  await pausedTaskLink.click()
  await say('暂停期间我可以继续讨论吗？')
  await expect(page.getByText('可以，暂停期间仍然可以继续讨论。')).toBeVisible()
  await page.getByRole('button', { name: '继续生成' }).click()
  await expect(page.getByText('已写入画布 1/2 页')).toBeVisible()
  expect(controls).toEqual(['pause', 'resume'])
  await say('介绍一下行动计划')
  await expect(page.getByRole('button', { name: '停止回复' })).toBeVisible()
  await composer.fill('下一条尚未发送')
  await composer.press('Escape')
  await expect(page.getByText('已停止回复', { exact: true })).toBeVisible()
  await expect(composer).toHaveValue('下一条尚未发送')
  await expect(composer).toBeFocused()
  await composer.press('Escape')
  await expect(page.getByRole('button', { name: '停止生成' })).toBeVisible()
  await expect(page.getByText('已写入画布 1/2 页')).toBeVisible()
  expect(stopped).toEqual([id(727)])
  expect(controls).toEqual(['pause', 'resume'])
  await page.screenshot({ path: info.outputPath('generation-and-conversation.png') })
  phase = 'done'
  await expect(page.getByText('PPT 已生成，已写入画布', { exact: true })).toBeVisible({
    timeout: 10000,
  })
  await expect(page.getByText('PPT 已生成', { exact: true })).toBeVisible()
  const continueEditing = page.getByRole('button', { name: '继续修改第 1 页' })
  await expect(continueEditing).toBeVisible()
  await continueEditing.click()
  // 快捷操作应保留未发送的内容，重复点击也只加入一次提示。
  const pageDraft = '请帮我继续优化第 1 页。\n下一条尚未发送'
  await expect(composer).toHaveValue(pageDraft)
  await expect(page.getByRole('button', { name: '当前第 1 页' })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await continueEditing.click()
  await expect(composer).toHaveValue(pageDraft)
  await expect(composer).toBeFocused()
  await page.screenshot({ path: info.outputPath('completed-task-follow-up-edit.png') })
  for (const [width, height] of [
    [1440, 800],
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
  ]) {
    await page.setViewportSize({ width, height })
    await expect(continueEditing).toBeInViewport()
    await expect(composer).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`completed-follow-up-${width}-${height}.png`) })
  }
  await expect(composer).toBeEditable()
})

async function installWorkflowFixtures(
  page: Page,
  options: {
    guest?: boolean
    teamWorkspaceId?: string
    teamName?: string
    canExport?: boolean
    templateFile?: { buffer: Buffer; sha256: string }
    menuIds?: string[]
    publishedExport?: boolean
  } = {}
) {
  const ownerId = draftIds.deck
  const { workspace: baseWorkspace, task: baseTask, envelope: baseEnvelope } = draftFixture()
  // 已完成文稿要带有实际页面，编辑器截图和预览才能核对真实画布层级。
  baseWorkspace.documentModel.pages = [baseEnvelope.draft.semanticPage]
  baseWorkspace.documentModel.slideOrder = [baseEnvelope.draft.semanticPage.slideId]

  const deckId = '00000000-0000-4000-8000-000000000101'
  const importedDeckId = '00000000-0000-4000-8000-000000000109'
  const versionId = '00000000-0000-4000-8000-000000000201'
  const tplVersionId = '00000000-0000-4000-8000-000000000301'

  let importedTitle = '人工智能'
  let importedModel: DocumentModel | null = null
  const importedMessages: Message[] = []
  const importedProposals: Proposal[] = []
  function refinedSlideModel(source: DocumentModel) {
    const model = structuredClone(source)
    const firstEl = model.pages[0].elements.find(
      (e) => e.kind === 'text' || (e.kind === 'shape' && e.content.text)
    )
    if (firstEl) {
      const targetText =
        firstEl.kind === 'text'
          ? firstEl.content
          : firstEl.kind === 'shape'
            ? firstEl.content.text
            : null
      const existingPara = targetText?.paragraphs[0]
      const existingRun = existingPara?.runs.find((r) => r.kind === 'text')
      if (targetText) {
        targetText.paragraphs = [
          {
            paragraphId: existingPara?.paragraphId ?? '00000000-0000-4000-8000-000000000551',
            paragraphStyle: existingPara?.paragraphStyle ?? {},
            runs: [
              {
                kind: 'text',
                runId: existingRun?.runId ?? '00000000-0000-4000-8000-000000000552',
                text: '2026 人工智能原生产品战略全景（AI 精修版）',
                runStyle: existingRun?.runStyle ?? {},
              },
            ],
          },
        ]
        firstEl.elementRevision += 1
      }
    }

    model.contentRevision++
    return model
  }

  const uploadSessions = new Map<
    string,
    {
      pagePreview?: UploadInput['pagePreview']
      purpose: UploadInput['purpose']
      sizeBytes: number
      sha256: string
      stage: 'uploading' | 'verifying' | 'ready'
      readsAfterComplete: number
      assetId: string
    }
  >()
  let uploadSeq = 1
  function testTemplateVersion(templateId: string, id: string) {
    return {
      id,
      templateId,
      revision: 1,
      sourceAssetId: '00000000-0000-4000-8000-000000008001',
      status: 'published',
      mapping: null,
      validationId: null,
      blockingIssueCount: 0,
      parserSnapshot: null,
      capabilityReport: null,
      contentSha256: null,
      fontManifestHash: null,
      mappingHash: null,
      generationReadiness: { state: 'ready', packageHash: '2'.repeat(64), issues: [] },
    }
  }

  let deckTitle = '2026 集团 AI 原生战略与经营路线图'
  let deckFavorite = true

  const getDeck = (): Deck => ({
    id: deckId,
    workspaceId: null,
    title: deckTitle,
    revision: 3,
    status: 'completed',
    currentVersionId: versionId,
    templateVersionId: null,
    favorite: deckFavorite,
    updatedAt: '2026-12-20T08:00:00Z',
    trashedAt: null,
    ownerId,
  })

  const templates: Template[] = [
    {
      id: '00000000-0000-4000-8000-000000000311',
      name: '深海青 · 董事会高管战略汇报母版',
      revision: 2,
      status: 'published',
      publishedVersionId: tplVersionId,
      ownerId,
      workspaceId: null,
      visibility: 'private',
      catalogMetadata: { purpose: '战略汇报', style: '深海流光' },
    },
    {
      id: '00000000-0000-4000-8000-000000000312',
      name: '晴空蓝 · A 轮商业融资路演 Deck',
      revision: 1,
      status: 'published',
      publishedVersionId: '00000000-0000-4000-8000-000000000302',
      ownerId,
      workspaceId: null,
      visibility: 'private',
      catalogMetadata: { purpose: '商业路演', style: '现代极简' },
    },
    {
      id: '00000000-0000-4000-8000-000000000313',
      name: '曜石黑 · 企业级多模态架构白皮书',
      revision: 1,
      status: 'published',
      publishedVersionId: '00000000-0000-4000-8000-000000000303',
      ownerId,
      workspaceId: null,
      visibility: 'private',
      catalogMetadata: { purpose: '技术白皮书', style: '暗夜精密' },
    },
  ]

  const knowledgeBases: KnowledgeBase[] = [
    {
      id: '00000000-0000-4000-8000-000000000601',
      name: '2026 战略研报与经营资料库',
      description: '年度财务指引、行业白皮书与核心经营数据。',
      revision: 4,
      documentCount: 6,
      enabledDocumentCount: 6,
      ownerId,
      updatedAt: '2026-12-20T07:30:00Z',
      workspaceId: null,
      visibility: 'private',
    },
  ]

  const sourceDocs: SourceDocument[] = [
    {
      id: '00000000-0000-4000-8000-000000000701',
      knowledgeBaseId: knowledgeBases[0]!.id,
      title: '2026 集团 AI 原生产品战略规划白皮书',
      assetName: '2026-AI-Strategy.pdf',
      fileType: 'pdf',
      revision: 2,
      status: 'available',
      enabled: true,
      currentVersionId: '00000000-0000-4000-8000-000000000801',
      indexGeneration: 3,
      activeTaskId: null,
      updatedAt: '2026-12-20T07:20:00Z',
      permissionVersion: 1,
      deletionRevision: 0,
      excerptPolicy: null,
      cleanupTaskId: null,
    },
  ]

  const sourceChunks: SourceChunk[] = Array.from({ length: 12 }, (_, index) => {
    const chunkNumber = index + 1
    return {
      id: `00000000-0000-4000-8000-${String(900 + chunkNumber).padStart(12, '0')}`,
      versionId: sourceDocs[0]!.currentVersionId!,
      text:
        chunkNumber === 1
          ? '第四季度亚太区企业级订阅 ARR 同比增长 142%，净金额留存率稳定在 124%。'
          : `第 ${chunkNumber} 节围绕企业战略执行与 AI 产品路线展开，保留原文页码和章节定位。`,
      page: chunkNumber < 4 ? 4 : chunkNumber + 1,
      section: chunkNumber === 1 ? '§2.1 核心指标' : `§${chunkNumber}.0 战略执行`,
      ocrConfidence: null,
      needsReview: chunkNumber === 12,
      location: {
        kind: 'paragraph',
        page: chunkNumber < 4 ? 4 : chunkNumber + 1,
        section: chunkNumber === 1 ? '§2.1 核心指标' : `§${chunkNumber}.0 战略执行`,
        sourcePart: null,
        structuralId: `paragraph-${chunkNumber}`,
        startOffset: 0,
        endOffset: 80,
        bboxPt: null,
      },
      contentSha256: String(chunkNumber).padStart(64, '0'),
      generation: 3,
      chunkerVersion: 'semantic-v1',
      unitContext: '2026 战略研报与经营资料库',
      mediaAssetId: null,
    }
  })

  const kbIndexes: KnowledgeIndex[] = [
    {
      id: '00000000-0000-4000-8000-000000000891',
      knowledgeBaseId: knowledgeBases[0]!.id,
      generation: 3,
      state: 'active',
      modelId: '00000000-0000-4000-8000-000000000504',
      modelRevision: 1,
      vectorSpaceId: 'bge-m3-1024',
      dimensions: 1024,
      embeddingInputType: 'text',
      adapterVersion: 'v1',
      preprocessVersion: 'v2',
      taskId: null,
      activatedAt: draftNow,
      sourceSetHash: 'b'.repeat(64),
      manifestHash: 'a'.repeat(64),
      chunkCount: 42,
      completedChunkCount: 42,
      configVersion: 1,
      configHash: 'c'.repeat(64),
      permissionVersion: 1,
      failure: null,
      algorithmVersion: 'hybrid-rrf-v1',
      lexicalTokenizerVersion: 'jieba-v1',
      lexicalDictionaryHash: 'd'.repeat(64),
    },
  ]

  const sourcePolicy: SourcePolicyRevision = {
    deckId,
    version: 2,
    revision: 2,
    policy: {
      mode: 'selected_only',
      knowledgeBaseIds: [knowledgeBases[0]!.id],
      sourceVersionIds: [],
      webSearch: false,
      knowledgeBaseImages: false,
      imageSearch: false,
      priority: ['user_material'],
    },
    affectedCitationCount: 0,
  }

  let taskState: Task['state'] = options.publishedExport ? 'succeeded' : 'running'
  let taskDeleted = false
  const modelTestTaskId = '00000000-0000-4000-8000-000000000965'
  const getTasks = (): Task[] => [
    {
      ...baseTask,
      id: '00000000-0000-4000-8000-000000000901',
      revision: 2,
      capability: options.publishedExport ? 'deck.export' : 'ppt.author',
      state: taskState,
      deckId,
      ownerId,
      workspaceId: null,
      waitReason: null,
      progress: {
        phase: 'compose_slide',
        completedUnits: 4,
        totalUnits: 10,
        message: '正在合成第 4/10 页图表排版',
        pageProgress: null,
      },
      allowedActions:
        taskState === 'running'
          ? ['pause', 'cancel']
          : taskState === 'paused'
            ? ['resume', 'cancel']
            : [],
    },
  ]

  const taskSteps: TaskStep[] = [
    {
      id: '00000000-0000-4000-8000-000000000921',
      taskId: '00000000-0000-4000-8000-000000000901',
      stepKey: 'execute',
      stepGeneration: 1,
      handlerVersion: 'v1',
      inputHash: 'c'.repeat(64),
      state: 'succeeded',
      waitReason: null,
      executionEpoch: 1,
      nextAttemptAt: null,
      checkpoint: null,
      artifactIds: [],
      operationId: null,
      invocationIds: [],
      error: null,
      updatedAt: draftNow,
      planVersion: 1,
    },
  ]

  const schedules: Schedule[] = [
    {
      id: '00000000-0000-4000-8000-000000000951',
      revision: 1,
      name: '每周一高管经营周报自动刷新',
      kind: 'cron',
      cron: '0 9 * * 1',
      timezone: 'Asia/Shanghai',
      enabled: true,
      overlapPolicy: 'skip',
      misfirePolicy: 'skip',
      dstPolicy: 'once_skip_missing',
      nextPlannedAt: '2026-12-21T01:00:00Z',
      calculation: {
        algorithmVersion: 'cron-v1',
        parserVersion: 'v1',
        timezoneDataVersion: '2026a',
        effectiveFrom: draftNow,
        scanCursorAt: draftNow,
        nextLocalTime: '2026-12-21T09:00:00+08:00',
      },
      payload: {
        capability: 'ppt.author',
        deckId,
        prompt: '基于最新周度财务快报更新营收趋势页',
        target: { scope: 'deck' },
        sourcePolicyMode: 'current_at_trigger',
      },
    },
  ]

  const exportsItems: ExportDownloadItem[] = [
    {
      id: '00000000-0000-4000-8000-000000000971',
      deckId,
      deckTitle: '2026 集团 AI 原生战略与经营路线图',
      deckVersionId: versionId,
      filename: '2026-AI-Strategy-Roadmap.pptx',
      sizeBytes: 2457600,
      pageCount: 12,
      contentRevision: 3,
      publishedAt: '2026-12-20T06:30:00Z',
      isHistorical: false,
      finalAssetId: '00000000-0000-4000-8000-000000000981',
      finalSha256: 'd'.repeat(64),
      resourceWorkspaceId: null,
      downloadEligible: true,
    },
  ]

  const citations: Citation[] = [
    {
      id: '00000000-0000-4000-8000-000000000441',
      deckId,
      target: { scope: 'deck' },
      claim: '2026 Q4 亚太区订阅 ARR 同比增长 142%，净金额留存率达 124%。',
      sourceVersionId: '00000000-0000-4000-8000-000000000801',
      location: 'P4 · §2.1 核心指标',
      excerpt: '第四季度亚太区企业订阅年经常性收入（ARR）同比增长 142%，NDR 稳定在 124%。',
      status: 'valid',
      sourceChunkId: '00000000-0000-4000-8000-000000000851',
      generation: 3,
      excerptSha256: 'e'.repeat(64),
      excerptRetained: true,
      deletionRevision: 0,
      retentionPolicyVersion: 1,
      sourceMetadata: {
        title: '2026 集团 AI 原生产品战略规划白皮书',
        originUrl: null,
        publishedAt: null,
      },
    },
  ]

  const qualityChecks: QualityCheck[] = [
    {
      id: '00000000-0000-4000-8000-000000000451',
      taskId: '00000000-0000-4000-8000-000000000902',
      deckVersionId: versionId,
      status: 'completed',
      stale: false,
      findingCount: 1,
      blockingCount: 0,
      contentRevision: 3,
      sourcePolicyVersion: 2,
      checkerVersion: 'v1',
      target: { scope: 'deck' },
      completedChecks: ['narrative', 'terminology', 'evidence', 'consistency'],
      failedChecks: [],
      error: null,
    },
  ]

  const findings: Finding[] = [
    {
      id: '00000000-0000-4000-8000-000000000461',
      revision: 1,
      kind: 'terminology',
      inputVersionId: versionId,
      detectorVersion: 'v1',
      evidenceCitationIds: [citations[0]!.id],
      suggestion: '建议在第 3 页统一使用「净金额留存率 (NDR)」标准缩写。',
      severity: 'warning',
      target: { scope: 'deck' },
      message: '前后页面对留存率指标简称略有差异',
      basis: { contentRevision: 3, slideRevisions: [], elementRevisions: [] },
      sourcePolicyVersion: 2,
      claimKind: 'semantic_suggestion',
    },
  ]

  let outlinePages = [
    {
      clientItemId: '00000000-0000-4000-8000-000000000471',
      title: '2026 战略北极星指标总览',
      purpose: '对齐全年 ARR 增长目标与三大战略飞轮',
      points: ['ARR +142%', 'NDR 124%'],
    },
  ]

  const versions: DeckVersion[] = [
    {
      id: versionId,
      deckId,
      sha256: 'f'.repeat(64),
      createdAt: '2026-12-20T07:00:00Z',
      contentRevision: 2,
      schemaVersion: 1,
      snapshotEncodingVersion: 'jcs-utf8-v1',
      reason: 'manual',
      snapshot: {
        model: { ...baseWorkspace.documentModel, deckId, contentRevision: 2 },
        brief: {
          topic: deckTitle,
          audience: '集团经营管理委员会',
          goal: '对齐 2026 核心增长飞轮',
          language: 'zh-CN',
          pageCount: 10,
          tone: '专业精炼',
          constraints: [],
        },
        outline: { pages: outlinePages },
        sourcePolicy: sourcePolicy.policy,
      },
    },
  ]

  const aiModels: AiModel[] = [
    {
      id: '00000000-0000-4000-8000-000000000501',
      revision: 1,
      scope: 'personal',
      workspaceId: null,
      access: 'owned',
      providerName: '薄荷聚合 API',
      protocol: 'openai_compatible',
      providerId: '00000000-0000-4000-8000-000000000401',
      modelKey: 'claude-sonnet-4-20250514',
      displayName: 'Claude Sonnet 4',
      kind: 'language',
      apiMode: 'chat_completions',
      capabilities: ['text_input', 'text_output', 'tool_calling', 'streaming'],
      timeoutSeconds: 60,
      temperature: 0.3,
      maxTokens: 8192,
      extraRetries: 1,
      parameters: {},
      embeddingSpaceId: null,
      enabled: true,
      availability: 'available',
      embeddingCompatibility: 'not_applicable',
      lastTest: null,
      deletedAt: null,
      createdAt: draftNow,
      updatedAt: draftNow,
      supportedParameters: ['temperature'],
      deletionImpact: null,
      embeddingInputType: null,
      contextWindowTokens: 200000,
      tokenCountingMode: 'conservative_estimate',
      ownerId,
      visibility: 'private',
    },
  ]

  const aiProviders: AiProvider[] = [
    {
      id: '00000000-0000-4000-8000-000000000401',
      revision: 1,
      scope: 'personal',
      workspaceId: null,
      name: '薄荷聚合 API',
      protocol: 'openai_compatible',
      baseUrl: 'https://api.example.com/v1',
      authMode: 'api_key',
      enabled: true,
      credentialState: 'configured',
      apiKeyHint: 'sk-...cwPo',
      apiKeyUpdatedAt: draftNow,
      credentialRevision: 1,
      lastTest: null,
      deletedAt: null,
      createdAt: draftNow,
      updatedAt: draftNow,
      deletionImpact: null,
      ownerId,
      visibility: 'private',
    },
  ]

  const remoteModels: AiRemoteModel[] = Array.from({ length: 68 }, (_, index) => {
    const number = index + 1
    const suggestedKind =
      number % 12 === 0 ? 'embedding' : number % 17 === 0 ? 'rerank' : 'language'
    const modelKey =
      number === 1
        ? 'gpt-4.1-mini-2025-04-14'
        : number === 2
          ? 'claude-opus-4-20250514'
          : number === 3
            ? 'qwen2.5-vl-72b-instruct'
            : `${suggestedKind}-model-${String(number).padStart(2, '0')}`
    return {
      modelKey,
      displayName: number <= 3 ? modelKey : `兼容模型 ${String(number).padStart(2, '0')}`,
      suggestedKind,
    }
  })

  const aiFeatures: AiFeature[] = [
    {
      key: 'conversation',
      name: '幻灯片创作与改稿 Agent',
      description: '负责大纲推演、知识库工具检索与结构化版面生成',
      revision: 1,
      scope: 'personal',
      workspaceId: null,
      failoverLimit: 2,
      maxTotalRequests: 6,
      bindings: [
        {
          modelId: aiModels[0]!.id,
          priority: 1,
          modelName: aiModels[0]!.displayName,
          providerName: aiModels[0]!.providerName,
          source: 'workspace',
          extraRetries: 1,
          availability: 'available',
        },
      ],
    },
  ]

  const callLogs: AiCallLog[] = [
    {
      id: '00000000-0000-4000-8000-000000000591',
      invocationId: '00000000-0000-4000-8000-000000000592',
      scope: 'personal',
      workspaceId: null,
      providerId: '00000000-0000-4000-8000-000000000401',
      providerName: '薄荷聚合 API',
      modelId: aiModels[0]!.id,
      modelKey: aiModels[0]!.modelKey,
      modelName: aiModels[0]!.displayName,
      featureKey: 'conversation',
      purpose: 'execute',
      taskId: null,
      stepId: null,
      deckId: null,
      pageId: null,
      protocol: 'openai_compatible',
      adapterVersion: 'v1',
      providerRevision: 1,
      modelRevision: 1,
      credentialRevision: 1,
      candidateOrdinal: 1,
      retryOrdinal: 0,
      requestOrdinal: 1,
      providerRequestId: 'req-101',
      status: 'succeeded',
      resultDisposition: 'used',
      httpStatus: 200,
      latencyMs: 840,
      usage: {
        promptTokens: 2400,
        completionTokens: 680,
        imageCount: null,
        vectorCount: null,
        documentCount: null,
        costAmount: null,
        currency: null,
        estimated: false,
      },
      authorizationSnapshot: {
        authorizationVersion: 1,
        sourcePolicyVersion: null,
        taskControlEpoch: null,
        planVersion: null,
      },
      error: null,
      createdAt: '2026-12-20T07:55:00Z',
      startedAt: '2026-12-20T07:55:00Z',
      finishedAt: '2026-12-20T07:55:01Z',
      revision: 1,
      physicalState: 'ended',
    },
  ]

  const agentPolicy: AgentPolicy = {
    revision: 1,
    effectiveVersion: 1,
    updatedAt: draftNow,
    values: {
      contextMaxInputTokens: 64000,
      reservedOutputTokens: 4000,
      taskMaxModelRequests: 24,
      taskMaxToolCalls: 32,
      taskMaxSearchItems: 20,
      taskExecutionSeconds: 600,
      qualityRepairLimit: 2,
    },
  }

  await page.route('https://assets.example.test/**', (route) => {
    if (options.templateFile && new URL(route.request().url()).pathname === '/template.pptx')
      return route.fulfill({
        status: 200,
        body: options.templateFile.buffer,
        headers: { 'Access-Control-Allow-Origin': '*' },
      })
    return route.fulfill({
      status: 200,
      headers: {
        ETag: '"part-etag-1"',
        'Access-Control-Expose-Headers': 'ETag',
        'Access-Control-Allow-Origin': '*',
      },
      body: '',
    })
  })

  await page.route('**/api/v1/**', async (route) => {
    const reqUrl = new URL(route.request().url())
    const method = route.request().method()
    const path = reqUrl.pathname.replace('/api/v1', '')
    const wsHeader = route.request().headers()['x-workspace-id'] ?? null
    if (path === '/agent/capabilities')
      return route.fulfill(
        protocolResponse({
          json: {
            tools: [
              {
                id: 'presentation',
                label: '演示文稿',
                description: '制作和编辑幻灯片',
                defaultEnabled: true,
                skill: 'ppt-master',
              },
            ],
            models: [{ id: draftIds.slide, provider: '本地测试', name: '对话模型' }],
          },
        })
      )

    const rejectInvalid = (message: string) =>
      route.fulfill(
        protocolResponse({
          status: 422,
          json: {
            code: 'REQUEST_INVALID',
            message,
            requestId: 'req-invalid',
            retryable: false,
          },
        })
      )

    if (path.endsWith('/events')) {
      return route.fulfill(protocolResponse({ contentType: 'text/event-stream', body: '' }))
    }

    if (path === '/me') {
      if (options.guest) {
        return route.fulfill(
          protocolResponse({
            status: 401,
            json: {
              code: 'AUTH_REQUIRED',
              message: 'Authentication required',
              requestId: 'req-guest',
              retryable: false,
            },
          })
        )
      }
      return route.fulfill(
        protocolResponse({
          json: {
            user: { id: ownerId, displayName: '林知微' },
            csrfToken: 'studio-csrf',
            menuIds: options.menuIds ?? ['home', 'templates', 'knowledge', 'tasks', 'downloads'],
            personalActions: [
              'deck.read',
              'deck.create',
              'deck.edit',
              'deck.save',
              'deck.manage',
              'authoring.read',
              'authoring.write',
              'ai.use',
              'ai.read',
              'ai.manage',
              'ai.test',
              'task.read',
              'task.control',
              'schedule.read',
              'schedule.manage',
              'source.read',
              'source.manage',
              'knowledge.read',
              'knowledge.create',
              'knowledge.manage',
              'template.create',
              'template.read',
              'template.manage',
              'asset.read',
              'export.read',
              ...(options.canExport
                ? ['export.create', 'asset.create', 'asset.owner', 'asset.download']
                : []),
              'quality.read',
              'quality.run',
            ],
            platformActions: [
              'platform.identity.read',
              'platform.identity.manage',
              'platform.roles.manage',
              'platform.status.read',
              'queue.read',
              'platform.manage',
              'runtime.read',
            ],
            session: {
              createdAt: draftNow,
              idleExpiresAt: '2026-12-22T12:00:00Z',
              absoluteExpiresAt: '2026-12-25T12:00:00Z',
              authorizationRevision: 1,
              identityCheckedAt: draftNow,
            },
          },
        })
      )
    }

    const teamActions = [
      'deck.read',
      'deck.create',
      'deck.edit',
      'deck.save',
      'deck.manage',
      'authoring.read',
      'authoring.write',
      'ai.use',
      'ai.read',
      'ai.manage',
      'task.read',
      'task.control',
      'source.read',
      'source.manage',
      'knowledge.read',
      'knowledge.create',
      'knowledge.manage',
      'template.create',
      'template.read',
      'template.manage',
      'asset.read',
      'export.read',
      'quality.read',
      'quality.run',
    ]

    if (path === '/workspaces') {
      const wsItems = options.teamWorkspaceId
        ? [
            {
              id: options.teamWorkspaceId,
              name: options.teamName ?? '11',
              status: 'active',
              revision: 1,
              actions: teamActions,
            },
          ]
        : []
      return route.fulfill(
        protocolResponse({
          json: {
            items: wsItems,
            nextCursor: null,
            totalCount: wsItems.length,
            snapshotAt: draftNow,
          },
        })
      )
    }

    if (/^\/workspaces\/[^/]+$/.test(path) && method === 'GET' && options.teamWorkspaceId) {
      return route.fulfill(
        protocolResponse({
          json: {
            id: options.teamWorkspaceId,
            name: options.teamName ?? '11',
            status: 'active',
            revision: 1,
            actions: teamActions,
          },
        })
      )
    }

    if (options.teamWorkspaceId && path === `/workspaces/${options.teamWorkspaceId}/members`) {
      return route.fulfill(
        protocolResponse({
          json: {
            items: [
              {
                userId: ownerId,
                workspaceId: options.teamWorkspaceId,
                status: 'active',
                revision: 1,
                roleIds: ['00000000-0000-4000-8000-000000000991'],
                displayName: '林知微',
              },
              {
                userId: '00000000-0000-4000-8000-000000000993',
                workspaceId: options.teamWorkspaceId,
                status: 'active',
                revision: 1,
                roleIds: ['00000000-0000-4000-8000-000000000991'],
                displayName: '周沐白（视觉设计师）',
              },
            ],
            nextCursor: null,
            totalCount: 2,
            snapshotAt: draftNow,
          },
        })
      )
    }
    if (path === '/decks' && method === 'POST') {
      const body = route.request().postDataJSON() as { title?: string }
      importedTitle = body.title || '导入演示文稿'
      return route.fulfill(
        protocolResponse({
          status: 201,
          json: {
            deck: {
              id: importedDeckId,
              workspaceId: wsHeader,
              title: importedTitle,
              revision: 1,
              status: 'draft',
              currentVersionId: null,
              templateVersionId: null,
              favorite: false,
              updatedAt: draftNow,
              trashedAt: null,
              ownerId,
            },
            initializationTaskId: null,
          },
        })
      )
    }

    if (path === '/decks' && method === 'GET') {
      const query = reqUrl.searchParams.get('q')?.toLowerCase()
      const status = reqUrl.searchParams.get('status')
      const items = [getDeck()].filter(
        (deck) =>
          (!query || deck.title.toLowerCase().includes(query)) &&
          (!status || deck.status === status)
      )
      return route.fulfill(
        protocolResponse({
          json: { items, nextCursor: null, totalCount: items.length, snapshotAt: draftNow },
        })
      )
    }

    if (path === `/decks/${deckId}` && method === 'GET') {
      return route.fulfill(protocolResponse({ json: getDeck(), headers: { ETag: '"d3"' } }))
    }

    if (path === `/decks/${deckId}` && method === 'PATCH') {
      const body = route.request().postDataJSON() as { title?: string; favorite?: boolean }
      if (body.title) deckTitle = body.title
      if (typeof body.favorite === 'boolean') deckFavorite = body.favorite
      return route.fulfill(protocolResponse({ json: getDeck(), headers: { ETag: '"d4"' } }))
    }

    if (path === `/decks/${deckId}/cover`) {
      return route.fulfill(protocolResponse({ json: { ...baseWorkspace.documentModel, deckId } }))
    }

    if (path === `/decks/${deckId}/workspace`) {
      const wsSnap: WorkspaceSnapshot = {
        ...baseWorkspace,
        deck: getDeck(),
        outline: { deckId, revision: 1, planVersion: 1, content: { pages: outlinePages } },
        sourcePolicy,
        documentModel: { ...baseWorkspace.documentModel, deckId, contentRevision: 3 },
      }
      return route.fulfill(protocolResponse({ json: wsSnap }))
    }

    if (path === `/decks/${deckId}/brief`) {
      if (method === 'PUT') {
        const settledTaskId = '00000000-0000-4000-8000-000000000908'
        return route.fulfill(
          protocolResponse({
            status: 202,
            json: {
              requestId: settledTaskId,
              resourceId: deckId,
              taskId: settledTaskId,
              statusUrl: `/api/v1/tasks/${settledTaskId}`,
              resourceUrl: `/api/v1/decks/${deckId}/brief`,
            },
          })
        )
      }
      return route.fulfill(
        protocolResponse({
          json: {
            deckId,
            revision: 1,
            planVersion: 1,
            content: {
              topic: deckTitle,
              audience: '集团经营管理委员会',
              goal: '对齐 2026 核心增长飞轮',
              language: 'zh-CN',
              pageCount: 10,
              tone: '专业精炼',
              constraints: [],
            },
          },
          headers: { ETag: '"b1"' },
        })
      )
    }

    if (path === `/decks/${deckId}/outline`) {
      if (method === 'PUT') {
        const body = route.request().postDataJSON() as { pages: typeof outlinePages }
        outlinePages = body.pages
        const settledTaskId = '00000000-0000-4000-8000-000000000908'
        return route.fulfill(
          protocolResponse({
            status: 202,
            json: {
              requestId: settledTaskId,
              resourceId: deckId,
              taskId: settledTaskId,
              statusUrl: `/api/v1/tasks/${settledTaskId}`,
              resourceUrl: `/api/v1/decks/${deckId}/outline`,
            },
          })
        )
      }
      return route.fulfill(
        protocolResponse({
          json: { deckId, revision: 2, planVersion: 1, content: { pages: outlinePages } },
          headers: { ETag: '"o2"' },
        })
      )
    }

    if (path === `/decks/${deckId}/citations`) {
      return route.fulfill(
        protocolResponse({
          json: { items: citations, nextCursor: null, totalCount: 1, snapshotAt: draftNow },
        })
      )
    }

    if (path === `/decks/${deckId}/quality-checks`) {
      return route.fulfill(
        protocolResponse({
          json: { items: qualityChecks, nextCursor: null, totalCount: 1, snapshotAt: draftNow },
        })
      )
    }

    if (/^\/quality-checks\/[^/]+\/findings$/.test(path)) {
      return route.fulfill(
        protocolResponse({
          json: { items: findings, nextCursor: null, totalCount: 1, snapshotAt: draftNow },
        })
      )
    }

    if (path === `/decks/${deckId}/versions`) {
      if (method === 'POST') {
        const created: DeckVersion = {
          ...versions[0]!,
          id: '00000000-0000-4000-8000-000000000299',
          contentRevision: route.request().postDataJSON().expectedContentRevision,
          snapshot: {
            ...versions[0]!.snapshot,
            model: { ...baseWorkspace.documentModel, deckId, contentRevision: 3 },
          },
        }
        versions.unshift(created)
        return route.fulfill(protocolResponse({ json: created }))
      }
      return route.fulfill(
        protocolResponse({
          json: {
            items: versions,
            nextCursor: null,
            totalCount: versions.length,
            snapshotAt: draftNow,
          },
        })
      )
    }

    if (path === `/decks/${deckId}/source-policy`) {
      return route.fulfill(protocolResponse({ json: sourcePolicy }))
    }

    if (path === '/uploads' && method === 'POST') {
      const body = route.request().postDataJSON() as UploadInput
      const errors = publicValidator.check('UploadInput', body)
      if (errors.length) {
        return rejectInvalid(`UploadInput schema failed: ${errors.join('; ')}`)
      }
      const expectedVis = wsHeader ? 'workspace' : 'private'
      if (
        (body.visibility ?? 'private') !== expectedVis ||
        (body.workspaceId ?? null) !== wsHeader
      ) {
        return rejectInvalid(
          `UploadInput scope mismatch: visibility=${String(body.visibility)} workspaceId=${String(body.workspaceId)} header=${String(wsHeader)}`
        )
      }
      if (body.filename.endsWith('.md') && body.mimeType !== 'text/markdown') {
        return rejectInvalid(`Markdown MIME mismatch: ${body.mimeType}`)
      }
      const n = String(uploadSeq++).padStart(3, '0')
      const sessionId = `00000000-0000-4000-8000-000000007${n}`
      const assetId = `00000000-0000-4000-8000-000000008${n}`
      uploadSessions.set(sessionId, {
        pagePreview: body.pagePreview,
        purpose: body.purpose,
        sizeBytes: body.sizeBytes,
        sha256: body.sha256,
        stage: 'uploading',
        readsAfterComplete: 0,
        assetId,
      })
      return route.fulfill(
        protocolResponse({
          status: 201,
          json: {
            id: sessionId,
            status: 'uploading',
            expiresAt: '2026-12-22T12:00:00Z',
            parts: [
              {
                partNumber: 1,
                offsetBytes: 0,
                lengthBytes: body.sizeBytes,
                url: `https://assets.example.test/signed/${sessionId}/1`,
              },
            ],
            assetId: null,
            purpose: body.purpose,
            revision: 1,
            taskId: null,
            failure: null,
            configVersion: 1,
            actualSha256: null,
            pagePreview: body.pagePreview ?? null,
          },
        })
      )
    }

    if (/^\/uploads\/[^/]+\/completion$/.test(path) && method === 'POST') {
      const sessionId = path.split('/')[2]!
      const body = route.request().postDataJSON() as {
        sha256: string
        parts: Array<{ partNumber: number; etag: string }>
      }
      const sess = uploadSessions.get(sessionId)!
      if (body.sha256 !== sess.sha256 || !Array.isArray(body.parts) || body.parts.length !== 1) {
        return rejectInvalid('Upload completion payload invalid')
      }
      sess.stage = 'verifying'
      sess.readsAfterComplete = 0
      const verifyTaskId = '00000000-0000-4000-8000-000000000908'
      return route.fulfill(
        protocolResponse({
          status: 202,
          json: {
            requestId: verifyTaskId,
            resourceId: sessionId,
            taskId: verifyTaskId,
            statusUrl: `/api/v1/tasks/${verifyTaskId}`,
            resourceUrl: `/api/v1/uploads/${sessionId}`,
          },
        })
      )
    }

    if (/^\/uploads\/[^/]+$/.test(path) && method === 'GET') {
      const sessionId = path.split('/')[2]!
      const sess = uploadSessions.get(sessionId)!
      sess.readsAfterComplete += 1
      const isReady = sess.readsAfterComplete >= 2
      sess.stage = isReady ? 'ready' : 'verifying'
      return route.fulfill(
        protocolResponse({
          json: {
            id: sessionId,
            status: isReady ? 'ready' : 'verifying',
            expiresAt: '2026-12-22T12:00:00Z',
            parts: [],
            assetId: isReady ? sess.assetId : null,
            purpose: sess.purpose,
            revision: isReady ? 3 : 2,
            taskId: '00000000-0000-4000-8000-000000000908',
            failure: null,
            configVersion: 1,
            actualSha256: isReady ? sess.sha256 : null,
            pagePreview: sess.pagePreview ?? null,
          },
        })
      )
    }

    if (path === '/deck-imports' && method === 'POST') {
      const body = route.request().postDataJSON() as DeckImportInput
      const errors = publicValidator.check('DeckImportInput', body)
      if (errors.length) {
        return rejectInvalid(`DeckImportInput schema failed: ${errors.join('; ')}`)
      }
      importedTitle = body.title || '导入演示文稿'
      importedModel = {
        ...body.normalizedModel!,
        deckId: importedDeckId,
      }
      const importTaskId = '00000000-0000-4000-8000-000000000918'
      return route.fulfill(
        protocolResponse({
          status: 202,
          json: {
            requestId: importTaskId,
            resourceId: importTaskId,
            taskId: importTaskId,
            statusUrl: `/api/v1/tasks/${importTaskId}`,
            resourceUrl: `/api/v1/deck-imports/${importTaskId}`,
          },
        })
      )
    }

    if (/^\/deck-imports\/[^/]+$/.test(path) && method === 'GET') {
      const runId = path.split('/')[2]!
      return route.fulfill(
        protocolResponse({
          json: {
            id: runId,
            revision: 2,
            taskId: runId,
            sourceAssetId: '00000000-0000-4000-8000-000000008001',
            state: 'completed',
            origin: {
              status: 'not_provided',
              originalDeckId: null,
              originalDeckVersionId: null,
              exportId: null,
              method: 'none',
              reason: null,
            },
            capabilityReport: null,
            differenceReportHash: null,
            differences: [],
            resultDeckId: importedDeckId,
            resultDeckVersionId: '00000000-0000-4000-8000-000000000209',
            failure: null,
            createdAt: draftNow,
            updatedAt: draftNow,
          },
        })
      )
    }

    if (path === `/decks/${importedDeckId}/workspace` && method === 'GET') {
      const activeImportedModel = importedModel ?? {
        ...baseWorkspace.documentModel,
        deckId: importedDeckId,
        contentRevision: 0,
      }
      const importedDeck: Deck = {
        id: importedDeckId,
        workspaceId: wsHeader,
        title: importedTitle,
        revision: 1,
        status: 'completed',
        currentVersionId: '00000000-0000-4000-8000-000000000209',
        templateVersionId: null,
        favorite: false,
        updatedAt: draftNow,
        trashedAt: null,
        ownerId,
      }
      const wsSnap: WorkspaceSnapshot = {
        ...baseWorkspace,
        deck: importedDeck,
        writeControl: { ...baseWorkspace.writeControl, mode: 'editable', generationTaskId: null },
        activeTaskIds: [],
        outline: {
          deckId: importedDeckId,
          revision: 1,
          planVersion: 1,
          content: {
            pages: activeImportedModel.pages.map((pg, idx) => ({
              clientItemId: pg.slideId,
              title: `导入第 ${idx + 1} 页`,
              purpose: '导入幻灯片可继续 AI 编辑',
              points: [],
            })),
          },
        },
        sourcePolicy: { ...sourcePolicy, deckId: importedDeckId },
        documentModel: activeImportedModel,
      }
      return route.fulfill(protocolResponse({ json: wsSnap }))
    }

    if (path === `/decks/${importedDeckId}/operations` && importedModel) {
      const command = route.request().postDataJSON() as ManualDocumentOperationInput
      const result = applyDocumentChanges(importedModel, command.basis, command.changes)
      importedModel = result.model
      return route.fulfill(
        protocolResponse({
          json: {
            operationId: command.operationId,
            deckId: importedDeckId,
            origin: 'manual',
            schemaVersion: 1,
            inputRevision: command.basis.contentRevision,
            manualContext: command.manualContext,
            confirmedAt: draftNow,
            writeControl: {
              mode: 'editable',
              controlEpoch: 1,
              generationTaskId: null,
              revision: 1,
            },
            cursor: command.operationId,
            status: 'committed',
            resultRevision: result.model.contentRevision,
            structureRevision: result.model.structureRevision,
            environmentRevision: result.model.environmentRevision,
            elementRevisions: [],
            removedElementIds: result.removedElementIds,
            removedSlideIds: result.removedSlideIds,
            normalizedChanges: command.changes,
            ruleVersion: 'document-rules.v1',
          },
        })
      )
    }

    if (path === `/decks/${importedDeckId}/messages`) {
      if (method === 'POST') {
        const body = route.request().postDataJSON() as MessageInput
        const errors = publicValidator.check('MessageInput', body)
        if (errors.length) {
          return rejectInvalid(`MessageInput schema failed: ${errors.join('; ')}`)
        }
        const userMsgId = '00000000-0000-4000-8000-000000000611'
        const aiMsgId = '00000000-0000-4000-8000-000000000612'
        const agentTaskId = '00000000-0000-4000-8000-000000000919'
        const firstPage = importedModel?.pages[0]
        const firstEl = firstPage?.elements.find((e) => e.kind === 'text' || e.kind === 'shape')
        const basis = {
          contentRevision: importedModel?.contentRevision ?? 0,
          elementRevisions: firstEl
            ? [{ elementId: firstEl.elementId, elementRevision: firstEl.elementRevision }]
            : [],
        }
        const prop: Proposal = {
          id: aiMsgId,
          deckId: importedDeckId,
          revision: 1,
          status: 'awaiting_confirmation',
          impact: 'low',
          summary: 'AI 已将第 1 页标题精修为战略发布口径',
          target: body.target,
          basis,
          patches: [],
          requiresConfirmation: true,
          messageId: aiMsgId,
        }
        importedProposals.splice(0, importedProposals.length, prop)
        importedMessages.push(
          {
            id: userMsgId,
            role: 'user',
            text: body.text,
            createdAt: draftNow,
            deckId: importedDeckId,
            proposal: null,
          },
          {
            id: aiMsgId,
            role: 'assistant',
            text: '待确认：' + prop.summary + '。请预览后应用，当前正文保持不变。',
            createdAt: draftNow,
            deckId: importedDeckId,
            proposal: prop,
          }
        )
        return route.fulfill(
          protocolResponse({
            status: 202,
            json: {
              requestId: agentTaskId,
              resourceId: aiMsgId,
              taskId: agentTaskId,
              statusUrl: `/api/v1/tasks/${agentTaskId}`,
              resourceUrl: `/api/v1/decks/${importedDeckId}/messages`,
              messageId: userMsgId,
            },
          })
        )
      }
      return route.fulfill(
        protocolResponse({
          json: {
            items: importedMessages,
            nextCursor: null,
            totalCount: importedMessages.length,
            snapshotAt: draftNow,
          },
        })
      )
    }

    if (path === `/decks/${importedDeckId}/proposals` && method === 'GET') {
      return route.fulfill(
        protocolResponse({
          json: {
            items: importedProposals,
            nextCursor: null,
            totalCount: importedProposals.length,
            snapshotAt: draftNow,
          },
        })
      )
    }

    if (/^\/messages\/[^/]+\/proposal$/.test(path) && method === 'GET') {
      return route.fulfill(
        protocolResponse({
          json: {
            ...importedProposals[0],
            preview: {
              candidateSha256: (route.request().headers()['x-test-new-preview'] ? 'f' : 'd').repeat(
                64
              ),
              environment: {
                ...baseEnvelope.draft.environment,
                pageSize: importedModel!.pageSize,
                theme: importedModel!.theme,
              },
              pages: refinedSlideModel(importedModel!).pages.map((page) => ({
                page,
                baselineSha256: 'e'.repeat(64),
              })),
            },
          },
          headers: { ETag: '"prop-1"' },
        })
      )
    }

    if (/^\/messages\/[^/]+\/proposal\/applications$/.test(path) && method === 'POST') {
      const body = route.request().postDataJSON() as {
        operationId: string
        manualContext: { clientInstanceId: string; clientSequence: number; undoGroupId: string }
      }
      if (importedModel) importedModel = refinedSlideModel(importedModel)
      if (importedProposals[0]) {
        importedProposals[0] = { ...importedProposals[0], status: 'applied', revision: 2 }
      }
      return route.fulfill(
        protocolResponse({
          json: {
            operationId: body.operationId,
            deckId: importedDeckId,
            origin: 'userAi',
            schemaVersion: 1,
            inputRevision: 0,
            manualContext: body.manualContext,
            confirmedAt: draftNow,
            writeControl: {
              mode: 'editable',
              controlEpoch: 1,
              generationTaskId: null,
              revision: 1,
            },
            cursor: 'cursor-imported-1',
            status: 'committed',
            resultRevision: importedModel?.contentRevision ?? 1,
            structureRevision: importedModel?.structureRevision ?? 0,
            environmentRevision: importedModel?.environmentRevision ?? 0,
            elementRevisions: [],
            removedElementIds: [],
            removedSlideIds: [],
            normalizedChanges: [],
            ruleVersion: 'v1',
          },
        })
      )
    }

    if (path === '/templates' && method === 'POST') {
      const body = route.request().postDataJSON() as TemplateInput
      const errors = publicValidator.check('TemplateInput', body)
      if (errors.length) {
        return rejectInvalid(`TemplateInput schema failed: ${errors.join('; ')}`)
      }
      const expectedVis = wsHeader ? 'workspace' : 'private'
      if (
        (body.visibility ?? 'private') !== expectedVis ||
        (body.workspaceId ?? null) !== wsHeader
      ) {
        return rejectInvalid('TemplateInput scope mismatch')
      }
      const createdTplId = '00000000-0000-4000-8000-000000000399'
      const settledTaskId = '00000000-0000-4000-8000-000000000908'
      templates.unshift({
        id: createdTplId,
        name: body.name,
        revision: 1,
        status: 'published',
        publishedVersionId: '00000000-0000-4000-8000-000000000309',
        ownerId,
        workspaceId: wsHeader,
        visibility: expectedVis,
        catalogMetadata: body.catalogMetadata ?? { purpose: '战略汇报', style: '极简商务' },
      })
      return route.fulfill(
        protocolResponse({
          status: 202,
          json: {
            requestId: settledTaskId,
            resourceId: createdTplId,
            taskId: settledTaskId,
            statusUrl: `/api/v1/tasks/${settledTaskId}`,
            resourceUrl: `/api/v1/templates/${createdTplId}`,
          },
        })
      )
    }

    if (path === '/templates' || path === '/public/templates') {
      const q = (reqUrl.searchParams.get('query') ?? '').toLowerCase()
      const purpose = (reqUrl.searchParams.get('purpose') ?? '').toLowerCase()
      const style = (reqUrl.searchParams.get('style') ?? '').toLowerCase()
      const status = reqUrl.searchParams.get('status') ?? ''
      const items = templates.filter(
        (template) =>
          (!q || template.name.toLowerCase().includes(q)) &&
          (!purpose || (template.catalogMetadata?.purpose ?? '').toLowerCase().includes(purpose)) &&
          (!style || (template.catalogMetadata?.style ?? '').toLowerCase().includes(style)) &&
          (!status || template.status === status)
      )
      return route.fulfill(
        protocolResponse({
          json: { items, nextCursor: null, totalCount: items.length, snapshotAt: draftNow },
        })
      )
    }

    if (/^\/templates\/[^/]+$/.test(path)) {
      const templateId = path.split('/').at(-1)
      const index = templates.findIndex((template) => template.id === templateId)
      const template = templates[index]
      if (!template)
        return route.fulfill(protocolResponse({ status: 404, json: { code: 'NOT_FOUND' } }))
      const etag = `"${template.revision}"`
      if (route.request().headers()['if-match'] && route.request().headers()['if-match'] !== etag)
        return route.fulfill(
          protocolResponse({
            status: 412,
            json: { code: 'PRECONDITION_FAILED', message: 'Template changed' },
          })
        )
      if (method === 'PATCH') {
        const body = route.request().postDataJSON() as { name: string }
        template.name = body.name
        template.revision++
        return route.fulfill(
          protocolResponse({ json: template, headers: { ETag: `"${template.revision}"` } })
        )
      }
      if (method === 'DELETE') {
        templates.splice(index, 1)
        return route.fulfill(protocolResponse({ status: 204 }))
      }
      return route.fulfill(protocolResponse({ json: template, headers: { ETag: etag } }))
    }

    if (/^\/templates\/[^/]+\/activation$/.test(path) && method === 'POST') {
      const template = templates.find((item) => item.id === path.split('/')[2])!
      template.status = 'published'
      template.revision++
      return route.fulfill(protocolResponse({ json: template }))
    }
    if (/^\/templates\/[^/]+\/deactivation$/.test(path) && method === 'POST') {
      const template = templates.find((item) => item.id === path.split('/')[2])!
      template.status = 'inactive'
      template.revision++
      return route.fulfill(protocolResponse({ json: template }))
    }

    if (/^\/templates\/[^/]+\/catalog$/.test(path) && method === 'PUT') {
      const template = templates.find((item) => item.id === path.split('/')[2])!
      const body = route.request().postDataJSON() as { purpose: string; style: string }
      template.catalogMetadata = body
      template.revision++
      return route.fulfill(
        protocolResponse({ json: template, headers: { ETag: `"${template.revision}"` } })
      )
    }

    if (/^\/templates\/[^/]+\/versions$/.test(path) && method === 'GET') {
      const template = templates.find((item) => item.id === path.split('/')[2])!
      return route.fulfill(
        protocolResponse({
          json: {
            items: [testTemplateVersion(template.id, template.publishedVersionId ?? tplVersionId)],
            nextCursor: null,
            totalCount: 1,
            snapshotAt: draftNow,
          },
        })
      )
    }

    if (/^\/template-versions\/[^/]+$/.test(path) && method === 'GET') {
      return route.fulfill(
        protocolResponse({ json: testTemplateVersion(templates[0]!.id, path.split('/')[2]!) })
      )
    }

    if (/^\/assets\/[^/]+\/download$/.test(path)) {
      return route.fulfill(
        protocolResponse({
          json: {
            url: 'https://assets.example.test/template.pptx',
            expiresAt: '2027-12-22T12:00:00Z',
            assetId: '00000000-0000-4000-8000-000000008001',
            sha256: options.templateFile?.sha256 ?? '0'.repeat(64),
            filename: 'master.pptx',
          },
        })
      )
    }

    if (/^\/assets\/[^/]+$/.test(path)) {
      return route.fulfill(
        protocolResponse({
          json: {
            id: '00000000-0000-4000-8000-000000008001',
            purpose: 'template',
            status: 'available',
            filename: 'master.pptx',
            mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
            sizeBytes: options.templateFile?.buffer.length ?? 1,
            sha256: options.templateFile?.sha256 ?? '0'.repeat(64),
            revision: 1,
            validationTaskId: null,
            failure: null,
            licenseSnapshot: null,
            referenceCount: 1,
            ownerId,
            workspaceId: null,
            visibility: 'private',
          },
        })
      )
    }

    if (/^\/(public\/)?template(-versions|s)\/[^/]+\/preview$/.test(path)) {
      const version = path.split('/').at(-2)!
      const index = templates.findIndex((template) => template.publishedVersionId === version)
      if (index < 0) {
        return route.fulfill(
          protocolResponse({
            status: 404,
            json: { code: 'NOT_FOUND', message: 'No preview', requestId: 'r1', retryable: false },
          })
        )
      }
      const template = templates[index]!
      return route.fulfill(
        protocolResponse({
          json: {
            templateVersionId: version,
            revision: template.revision,
            inputHash: '1'.repeat(64),
            packageHash: '2'.repeat(64),
            bundleHash: '3'.repeat(64),
            samples: [
              {
                sampleId: '00000000-0000-4000-8000-000000000888',
                prototypeId: '00000000-0000-4000-8000-000000000889',
                kind: 'original',
                model: buildCoverModel(
                  template.id,
                  index + 51,
                  ['#e7f5f1', '#e4effc', '#102034'][index % 3]!,
                  ['#0f766e', '#0369a1', '#5eead4'][index % 3]!,
                  template.name,
                  template.catalogMetadata?.purpose ?? '演示文稿'
                ),
              },
            ],
          },
        })
      )
    }

    if (method === 'PATCH' && path === '/knowledge-bases/' + knowledgeBases[0]!.id) {
      const input = route.request().postDataJSON()
      if (publicValidator.check('KnowledgePatch', input).length)
        return rejectInvalid('KnowledgePatch')
      Object.assign(knowledgeBases[0]!, input, { revision: knowledgeBases[0]!.revision + 1 })
      return route.fulfill(protocolResponse({ json: knowledgeBases[0] }))
    }
    if (method === 'PATCH' && path === '/source-documents/' + sourceDocs[0]!.id) {
      const input = route.request().postDataJSON()
      if (publicValidator.check('SourcePatch', input).length) return rejectInvalid('SourcePatch')
      Object.assign(sourceDocs[0]!, input, { revision: sourceDocs[0]!.revision + 1 })
      return route.fulfill(protocolResponse({ json: sourceDocs[0] }))
    }
    if (path === '/knowledge-bases') {
      const query = reqUrl.searchParams.get('query')?.toLowerCase()
      const scopedKbs = knowledgeBases
        .filter((kb) => !query || kb.name.toLowerCase().includes(query))
        .map((kb) => ({
          ...kb,
          workspaceId: wsHeader,
          visibility: wsHeader ? ('workspace' as const) : ('private' as const),
        }))
      return route.fulfill(
        protocolResponse({
          json: {
            items: scopedKbs,
            nextCursor: null,
            totalCount: scopedKbs.length,
            snapshotAt: draftNow,
          },
        })
      )
    }

    if (/^\/knowledge-bases\/[^/]+\/documents$/.test(path)) {
      if (method === 'POST') {
        const kbId = path.split('/')[2]!
        const body = route.request().postDataJSON() as SourceInput
        const errors = publicValidator.check('SourceInput', body)
        if (errors.length) {
          return rejectInvalid(`SourceInput schema failed: ${errors.join('; ')}`)
        }
        const createdDocId = '00000000-0000-4000-8000-000000000799'
        const settledTaskId = '00000000-0000-4000-8000-000000000908'
        sourceDocs.unshift({
          id: createdDocId,
          knowledgeBaseId: kbId,
          title: body.title ?? '上传文档',
          assetName: `${body.title ?? 'doc'}.md`,
          fileType: 'md',
          revision: 1,
          status: 'available',
          enabled: true,
          currentVersionId: '00000000-0000-4000-8000-000000000809',
          indexGeneration: 3,
          activeTaskId: null,
          updatedAt: draftNow,
          permissionVersion: 1,
          deletionRevision: 0,
          excerptPolicy: null,
          cleanupTaskId: null,
        })
        return route.fulfill(
          protocolResponse({
            status: 202,
            json: {
              requestId: settledTaskId,
              resourceId: createdDocId,
              taskId: settledTaskId,
              statusUrl: `/api/v1/tasks/${settledTaskId}`,
              resourceUrl: `/api/v1/knowledge-bases/${kbId}/documents`,
            },
          })
        )
      }
      const query = reqUrl.searchParams.get('query')?.toLowerCase()
      const fileType = reqUrl.searchParams.get('fileType')
      const items = sourceDocs.filter(
        (doc) =>
          (!query || doc.title.toLowerCase().includes(query)) &&
          (!fileType || doc.fileType === fileType)
      )
      return route.fulfill(
        protocolResponse({
          json: {
            items,
            nextCursor: null,
            totalCount: items.length,
            snapshotAt: draftNow,
          },
        })
      )
    }

    if (/^\/knowledge-bases\/[^/]+\/indexes$/.test(path)) {
      return route.fulfill(
        protocolResponse({
          json: {
            activeGeneration: 3,
            items: kbIndexes,
            nextCursor: null,
            totalCount: kbIndexes.length,
            snapshotAt: draftNow,
          },
        })
      )
    }

    const chunksMatch = path.match(/^\/source-documents\/[^/]+\/versions\/([^/]+)\/chunks$/)
    if (chunksMatch) {
      const requestedVersionId = chunksMatch[1]
      const cursor = new URL(route.request().url()).searchParams.get('cursor')
      const versionChunks = sourceChunks.filter((chunk) => chunk.versionId === requestedVersionId)
      const offset = cursor === 'chunks-2' ? 10 : 0
      const items = versionChunks.slice(offset, offset + 10)
      return route.fulfill(
        protocolResponse({
          json: {
            items,
            nextCursor: offset === 0 && versionChunks.length > 10 ? 'chunks-2' : null,
            totalCount: versionChunks.length,
            snapshotAt: draftNow,
          },
        })
      )
    }

    if (path === '/searches' && method === 'POST') {
      const searchId = '00000000-0000-4000-8000-000000000881'
      const searchTaskId = '00000000-0000-4000-8000-000000000909'
      return route.fulfill(
        protocolResponse({
          status: 202,
          json: {
            requestId: searchId,
            resourceId: searchId,
            taskId: searchTaskId,
            statusUrl: `/api/v1/tasks/${searchTaskId}`,
            resourceUrl: `/api/v1/searches/${searchId}`,
          },
        })
      )
    }

    if (/^\/searches\/[^/]+$/.test(path) && method === 'GET') {
      return route.fulfill(
        protocolResponse({
          json: {
            id: '00000000-0000-4000-8000-000000000881',
            taskId: '00000000-0000-4000-8000-000000000909',
            status: 'completed',
            sourcePolicyVersion: 2,
            hits: [
              {
                id: '00000000-0000-4000-8000-000000000882',
                kind: 'source',
                title: '2026 集团 AI 原生产品战略规划白皮书',
                location: 'P4 · §2.1',
                excerpt: '第四季度亚太区企业级订阅 ARR 同比增长 142%，核心续约率稳定于 124%。',
                licenseStatus: 'verified',
                sourceChunkId: '00000000-0000-4000-8000-000000000851',
                generation: 3,
                locationDetail: null,
                licenseSnapshot: null,
                autoUseEligible: true,
                retrievalStages: ['lexical', 'vector', 'rerank'],
                providerRequestId: null,
                fetchedAt: draftNow,
                permissionVersion: 1,
              },
            ],
            warnings: [],
            degradedStages: [],
            aiInvocationIds: [],
            executionSnapshot: {
              deckId,
              permissionVersion: 1,
              retrieverVersion: 'v1',
              configVersion: 1,
              configHash: 'a'.repeat(64),
              indexIds: [kbIndexes[0]!.id],
              sourceVersionIds: [],
              modelSnapshots: [],
            },
            outcome: 'matched',
            failure: null,
          },
        })
      )
    }

    if (path === '/tasks' && method === 'GET') {
      const state = reqUrl.searchParams.get('state')
      const items = taskDeleted ? [] : getTasks().filter((task) => !state || task.state === state)
      return route.fulfill(
        protocolResponse({
          json: { items, nextCursor: null, totalCount: items.length, snapshotAt: draftNow },
        })
      )
    }

    if (path === '/tasks/' + getTasks()[0]!.id && method === 'DELETE') {
      expect(taskState).toBe('cancelled')
      expect(route.request().headers()['if-match']).toBe('"2"')
      taskDeleted = true
      return route.fulfill(protocolResponse({ status: 204 }))
    }
    if (/^\/tasks\/[^/]+$/.test(path) && method === 'GET') {
      const requestedId = path.split('/').pop()!
      if (requestedId === modelTestTaskId) {
        return route.fulfill(
          protocolResponse({
            json: {
              ...baseTask,
              id: modelTestTaskId,
              revision: 2,
              capability: 'ai.model.test',
              state: 'succeeded',
              deckId: null,
              ownerId,
              workspaceId: null,
              scope: 'personal',
              waitReason: null,
              allowedActions: [],
              result: {
                id: modelTestTaskId,
                scope: 'personal',
                workspaceId: null,
                providerId: '00000000-0000-4000-8000-000000000401',
                modelId: '00000000-0000-4000-8000-000000000501',
                capability: 'text',
                status: 'succeeded',
                configRevision: 1,
                credentialRevision: 1,
                stale: false,
                callLogId: null,
                previewAssetId: null,
                error: null,
                createdAt: draftNow,
                finishedAt: draftNow,
                statusUrl: `/api/v1/tasks/${modelTestTaskId}`,
                validity: {
                  configFingerprint: 'a'.repeat(64),
                  adapterVersion: 'ai-test-v1',
                  policyRevision: 1,
                  validForSeconds: 3600,
                  state: 'valid',
                  validFrom: draftNow,
                  expiresAt: '2026-12-26T13:00:00Z',
                  invalidatedAt: null,
                  reasons: [],
                },
              },
            },
            headers: { ETag: '"model-test-task"' },
          })
        )
      }
      if (
        requestedId === '00000000-0000-4000-8000-000000000908' ||
        requestedId === '00000000-0000-4000-8000-000000000919'
      ) {
        const isImportedAgent = requestedId === '00000000-0000-4000-8000-000000000919'
        return route.fulfill(
          protocolResponse({
            json: {
              ...baseTask,
              id: requestedId,
              revision: 2,
              capability: isImportedAgent ? 'agent.execute' : 'authoring.revise',
              state: 'succeeded',
              deckId: isImportedAgent ? importedDeckId : deckId,
              ownerId,
              workspaceId: wsHeader,
              waitReason: null,
              allowedActions: [],
            },
            headers: { ETag: '"tk-settled"' },
          })
        )
      }
      return route.fulfill(protocolResponse({ json: getTasks()[0], headers: { ETag: '"tk1"' } }))
    }

    if (/^\/tasks\/[^/]+\/controls$/.test(path) && method === 'POST') {
      const body = route.request().postDataJSON() as {
        commandId: string
        action: Task['allowedActions'][number]
      }
      if (body.action === 'pause') taskState = 'paused'
      if (body.action === 'resume') taskState = 'running'
      if (body.action === 'cancel') taskState = 'cancelled'
      return route.fulfill(
        protocolResponse({
          json: {
            id: body.commandId,
            taskId: '00000000-0000-4000-8000-000000000901',
            action: body.action,
            status: 'accepted',
            taskState,
            taskRevision: 3,
            reason: null,
          },
        })
      )
    }

    if (/^\/tasks\/[^/]+\/steps$/.test(path)) {
      return route.fulfill(
        protocolResponse({
          json: { items: taskSteps, nextCursor: null, totalCount: 1, snapshotAt: draftNow },
        })
      )
    }

    if (path === '/schedules' && method === 'GET') {
      return route.fulfill(
        protocolResponse({
          json: {
            items: schedules,
            nextCursor: null,
            totalCount: schedules.length,
            snapshotAt: draftNow,
          },
        })
      )
    }

    if (path === '/schedules' && method === 'POST') {
      const body = route.request().postDataJSON() as {
        name: string
        cron: string
        timezone: string
        payload: Schedule['payload']
      }
      const created: Schedule = {
        ...schedules[0]!,
        id: '00000000-0000-4000-8000-000000000952',
        name: body.name,
        cron: body.cron,
        timezone: body.timezone,
        payload: body.payload,
      }
      schedules.unshift(created)
      return route.fulfill(protocolResponse({ json: created }))
    }

    if (path === '/exports' && method === 'GET') {
      const query = (reqUrl.searchParams.get('q') ?? '').toLowerCase()
      const items = exportsItems.filter(
        (item) =>
          item.deckTitle.toLowerCase().includes(query) ||
          item.filename.toLowerCase().includes(query)
      )
      return route.fulfill(
        protocolResponse({
          json: {
            items,
            nextCursor: null,
            totalCount: items.length,
            snapshotAt: draftNow,
          },
        })
      )
    }

    if (path === '/ai/features') {
      return route.fulfill(protocolResponse({ json: { items: aiFeatures } }))
    }

    if (path === '/ai/providers') {
      return route.fulfill(
        protocolResponse({
          json: {
            items: aiProviders,
            nextCursor: null,
            totalCount: aiProviders.length,
            snapshotAt: draftNow,
          },
        })
      )
    }

    const providerDetailMatch = path.match(/^\/ai\/providers\/([^/]+)$/)
    if (providerDetailMatch) {
      const provider = aiProviders.find((item) => item.id === providerDetailMatch[1])
      if (!provider)
        return route.fulfill(protocolResponse({ status: 404, json: { code: 'NOT_FOUND' } }))
      if (method === 'PATCH') {
        const patch = route.request().postDataJSON() as Partial<AiProvider>
        Object.assign(provider, patch, { revision: provider.revision + 1, updatedAt: draftNow })
      }
      return route.fulfill(
        protocolResponse({ json: provider, headers: { ETag: `"provider-${provider.revision}"` } })
      )
    }

    const remoteProviderMatch = path.match(/^\/ai\/providers\/([^/]+)\/remote-models$/)
    if (remoteProviderMatch) {
      const hasCursor = new URL(route.request().url()).searchParams.has('cursor')
      const items = hasCursor ? remoteModels.slice(40) : remoteModels.slice(0, 40)
      return route.fulfill(
        protocolResponse({
          json: {
            items,
            nextCursor: hasCursor ? null : 'page2',
            totalCount: remoteModels.length,
            snapshotAt: draftNow,
          },
        })
      )
    }

    if (path === '/ai/models/00000000-0000-4000-8000-000000000501/tests' && method === 'POST') {
      return route.fulfill(
        protocolResponse({
          status: 202,
          json: {
            requestId: modelTestTaskId,
            resourceId: modelTestTaskId,
            taskId: modelTestTaskId,
            statusUrl: `/api/v1/tasks/${modelTestTaskId}`,
            resourceUrl: `/api/v1/tasks/${modelTestTaskId}`,
          },
        })
      )
    }

    const modelDetailMatch = path.match(/^\/ai\/models\/([^/]+)$/)
    if (modelDetailMatch) {
      const model = aiModels.find((item) => item.id === modelDetailMatch[1])
      if (!model)
        return route.fulfill(protocolResponse({ status: 404, json: { code: 'NOT_FOUND' } }))
      return route.fulfill(
        protocolResponse({ json: model, headers: { ETag: `"model-${model.revision}"` } })
      )
    }

    if (path === '/ai/models') {
      return route.fulfill(
        protocolResponse({
          json: { items: aiModels, nextCursor: null, totalCount: 1, snapshotAt: draftNow },
        })
      )
    }

    if (path === '/ai/call-logs') {
      return route.fulfill(
        protocolResponse({
          json: { items: callLogs, nextCursor: null, totalCount: 1, snapshotAt: draftNow },
        })
      )
    }

    if (path === '/agent/policy') {
      return route.fulfill(protocolResponse({ json: agentPolicy, headers: { ETag: '"ap1"' } }))
    }

    if (path === '/search/providers/brave') {
      return route.fulfill(
        protocolResponse({
          json: {
            provider: 'brave',
            enabled: true,
            configured: true,
            hint: 'BSA-...92K',
            revision: 1,
            updatedAt: draftNow,
          },
          headers: { ETag: '"br1"' },
        })
      )
    }

    if (path === '/platform/users' && method === 'GET') {
      return route.fulfill(
        protocolResponse({
          json: {
            items: [
              {
                id: ownerId,
                displayName: '林知微',
                status: 'active',
                revision: 1,
                authorizationRevision: 1,
                platformActions: ['platform.admin', 'user.manage', 'role.manage', 'runtime.read'],
                roleIds: ['00000000-0000-4000-8000-000000000991'],
              },
              {
                id: '00000000-0000-4000-8000-000000000995',
                displayName: '周沐白（视觉设计师）',
                status: 'active',
                revision: 1,
                authorizationRevision: 1,
                platformActions: [],
                roleIds: ['00000000-0000-4000-8000-000000000992'],
              },
            ],
            nextCursor: null,
            totalCount: 2,
            snapshotAt: draftNow,
          },
        })
      )
    }

    if (path === '/roles' && method === 'GET') {
      return route.fulfill(
        protocolResponse({
          json: {
            items: [
              {
                id: '00000000-0000-4000-8000-000000000991',
                code: 'workspace.owner',
                name: '空间首席架构师',
                menuIds: ['home', 'templates', 'knowledge'],
                scope: 'business',
                system: false,
                revision: 2,
                permissionIds: [
                  '00000000-0000-4000-8000-000000000981',
                  '00000000-0000-4000-8000-000000000982',
                ],
              },
              {
                id: '00000000-0000-4000-8000-000000000992',
                code: 'platform.super_admin',
                name: '平台超级管理员',
                menuIds: ['home', 'templates', 'knowledge', 'tasks', 'downloads'],
                scope: 'platform',
                system: true,
                revision: 1,
                permissionIds: ['00000000-0000-4000-8000-000000000983'],
              },
            ],
            nextCursor: null,
            totalCount: 2,
          },
        })
      )
    }

    if (path === '/permissions' && method === 'GET') {
      return route.fulfill(
        protocolResponse({
          json: {
            items: [
              {
                id: '00000000-0000-4000-8000-000000000981',
                code: 'deck.manage',
                name: '演示文稿全生命周期管理',
                scope: 'business',
                description: '创建、重命名、复制、归档、移入回收站与版本恢复',
              },
              {
                id: '00000000-0000-4000-8000-000000000982',
                code: 'knowledge.manage',
                name: '知识库原件与混合向量索引管理',
                scope: 'business',
                description: '上传多格式原件、调整启用状态及触发向量索引重建',
              },
              {
                id: '00000000-0000-4000-8000-000000000984',
                code: 'template.manage',
                name: '品牌母版导入与发布管理',
                scope: 'business',
                description: '导入 PPTX 母版、维护用途与视觉风格编目及上下架',
              },
              {
                id: '00000000-0000-4000-8000-000000000983',
                code: 'platform.admin',
                name: '平台全局治理',
                scope: 'platform',
                description: '管理系统账号、安全策略与核心运行队列配置',
              },
            ],
            nextCursor: null,
            totalCount: 4,
          },
        })
      )
    }

    if (path === '/runtime/status') {
      return route.fulfill(
        protocolResponse({
          json: {
            api: 'healthy',
            worker: 'healthy',
            database: 'healthy',
            queue: 'healthy',
            minio: 'healthy',
          },
        })
      )
    }

    if (path === '/queues') {
      return route.fulfill(
        protocolResponse({
          json: {
            items: [
              {
                id: 'ppt-authoring',
                revision: 1,
                state: 'running',
                waitingJobs: 1,
                activeJobs: 2,
                runningTasks: 2,
                oldestWaitingSeconds: 3,
                runtimeConfigId: '00000000-0000-4000-8000-000000000975',
              },
              {
                id: 'source-indexing',
                revision: 1,
                state: 'running',
                waitingJobs: 0,
                activeJobs: 1,
                runningTasks: 1,
                oldestWaitingSeconds: 0,
                runtimeConfigId: '00000000-0000-4000-8000-000000000976',
              },
            ],
            nextCursor: null,
            totalCount: 2,
            snapshotAt: draftNow,
          },
        })
      )
    }

    if (path === '/retention-setting') {
      return route.fulfill(
        protocolResponse({
          json: {
            revision: 1,
            values: {
              trashDays: 30,
              temporaryHours: 24,
              failedArtifactDays: 7,
              taskDays: 30,
              callDays: 30,
            },
          },
          headers: { ETag: '"ret1"' },
        })
      )
    }

    return route.fulfill(
      protocolResponse({
        json: { items: [], nextCursor: null, totalCount: 0, snapshotAt: draftNow },
      })
    )
  })
}

test('角色隐藏的页面也从命令面板导航中移除', async ({ page }) => {
  await installWorkflowFixtures(page, { menuIds: ['home'] })
  await page.goto('/#/home')
  await page.keyboard.press('Control+k')
  const commands = page.getByRole('dialog', { name: '全局命令与跳转面板' })
  await expect(commands.getByRole('button', { name: 'AI 创作主页与文稿库' })).toBeVisible()
  await expect(commands.getByRole('button', { name: '精品演示模板画廊' })).toHaveCount(0)
  await expect(commands.getByRole('button', { name: '后台任务与定时规则' })).toHaveCount(0)
})

test('verifies guest showcase, starter chip ripple, login modal, and local 16:9 canvas', async ({
  page,
}) => {
  test.setTimeout(90_000)
  mkdirSync(screenDir, { recursive: true })
  await installWorkflowFixtures(page, { guest: true })
  await page.setViewportSize({ width: 1440, height: 980 })
  await page.goto('/#/')

  await expect(page.getByText('精选演示样稿（免登录可直接打开体验）')).toBeVisible()
  await captureReview(page, page.getByRole('main'), 'guest-home')
  const sample = page.getByRole('button', { name: '打开样例：年度经营战略与增长路线图' })
  await sample.focus()
  await sample.press('Enter')
  await expect(page.getByText(/本地画布 · 2 页/)).toBeVisible()
  await expect(page.getByText('年度经营战略与增长路线图', { exact: true }).first()).toBeVisible()
  await captureReview(page, page.locator('body'), 'guest-sample')
  await expect(page.locator('.thumbnail-slide')).toHaveCount(2)
  await page.getByRole('button', { name: '全屏放映' }).click()
  const presentation = page.getByRole('main', { name: '幻灯片放映' })
  const fullscreen = presentation.getByRole('button', { name: '退出全屏', exact: true })
  if (await fullscreen.isVisible()) {
    await fullscreen.press('Enter')
    await expect(fullscreen).toBeHidden()
  }
  const pickerButton = presentation.getByRole('button', { name: /幻灯片 1 \/ 2/ })
  await pickerButton.press('Enter')
  const picker = page.getByRole('dialog', { name: '全部幻灯片' })
  await expect(picker.getByRole('button', { name: '返回放映' })).toBeFocused()
  await captureReview(page, picker, 'presentation-slide-picker')
  await page.keyboard.press('Escape')
  await expect(picker).toBeHidden()
  await expect(pickerButton).toBeFocused()
  await pickerButton.press('Enter')
  await picker.getByRole('button', { name: '第 2 页', exact: true }).press('Enter')
  const nextPickerButton = presentation.getByRole('button', { name: /幻灯片 2 \/ 2/ })
  await expect(nextPickerButton).toBeFocused()
  const audienceWindow = page.waitForEvent('popup')
  await presentation.getByRole('button', { name: '观众视图' }).click()
  const audience = await audienceWindow
  await expect(
    audience.locator('.slide-item.current').getByText('对照年度目标回看经营结果', { exact: false })
  ).toBeVisible()
  await page.bringToFront()
  await presentation.getByRole('button', { name: '上一页' }).press('Enter')
  await expect(
    audience.locator('.slide-item.current').getByText('年度经营战略与增长路线图', { exact: true })
  ).toBeVisible()
  await page.keyboard.press('Escape')
  await expect.poll(() => audience.isClosed()).toBe(true)
  await page.getByRole('button', { name: '返回主页' }).click()
  await page.getByRole('button', { name: '模板画廊', exact: true }).click()
  await expect(page.getByRole('heading', { name: '模板画廊' })).toBeVisible()
  await expect(page.getByRole('main').locator('.proposal-slide').first()).toBeVisible()
  await captureReview(page, page.getByRole('main'), 'guest-templates')
  await page.getByRole('button', { name: '知识库', exact: true }).click()
  await expect(page.getByRole('button', { name: '登录并创建知识库' })).toBeVisible()
  await captureReview(page, page.getByRole('main'), 'guest-knowledge')
  await page.getByRole('button', { name: '创作主页', exact: true }).click()

  // Click Starter Inspiration Chip -> populates AI Composer
  await page.getByRole('button', { name: /2026 Q4 经营战略复盘汇报/ }).click()
  const composerInput = page.getByPlaceholder(/输入演示主题/)
  await expect(composerInput).toHaveValue(/2026 Q4 经营战略复盘/)

  // Trigger Aurora Login Modal by submitting prompt while guest
  await page.getByRole('button', { name: /开始对话/ }).click()
  const login = page.getByRole('dialog', { name: '登录页序流光工作室' })
  await expect(login).toBeVisible()
  await page.waitForTimeout(300)
  await captureReview(page, login, 'login')
  await page.keyboard.press('Escape')

  // Open Blank 16:9 Local Canvas without requiring sign-in
  await page.setViewportSize({ width: 1440, height: 980 })
  await page.getByRole('button', { name: /空白 16:9 演示画布/ }).click()
  await expect(page.getByText('本地画布')).toBeVisible()
  await expect(page.getByRole('button', { name: '返回主页' })).toBeVisible()
  await captureReview(page, page.locator('body'), 'local-canvas')
})

test('verifies SlideEditorStudio 4-tab AI drawer, Templates, Knowledge recall, Tasks, Schedules, Exports & Settings sub-panes', async ({
  page,
}) => {
  mkdirSync(screenDir, { recursive: true })
  await installWorkflowFixtures(page)
  await page.setViewportSize({ width: 1440, height: 980 })
  await page.goto('/#/decks')

  // 1. Open Cloud Deck -> SlideEditorStudio 4-Tab AI Drawer
  await page.getByRole('button', { name: '2026 集团 AI 原生战略与经营路线图', exact: true }).click()
  await expect(
    page.getByRole('complementary', { name: '编辑侧栏' }).getByText('AI 协作台', { exact: true })
  ).toBeVisible()

  // Switch to Outline tab -> add page & save
  await page.getByRole('button', { name: '创作计划' }).click()
  await expect(page.getByText('创作目标', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '加页' }).click()
  await page.getByRole('button', { name: '保存大纲' }).click()
  await expect(page.getByText('大纲已保存')).toBeVisible()

  // Switch to Citations & Quality Check tab
  await page.getByRole('button', { name: '溯源质检' }).click()
  await expect(page.getByText(/ARR 同比增长 142%/)).toBeVisible()
  await expect(page.getByText(/净金额留存率/)).toBeVisible()

  // Switch to Versions tab & create snapshot
  await page.getByRole('button', { name: '历史版本' }).click()
  await expect(page.getByText('v2', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '新建快照' }).click()
  await expect(page.getByText('v3', { exact: true })).toBeVisible()
  await page.waitForTimeout(350)
  await page.screenshot({ path: resolve(screenDir, '08-slide-editor-studio.png') })

  // Switch Slide Editor into Cosmos Obsidian Dark Mode + Fused Design Inspector
  await page.getByRole('button', { name: '版式属性' }).click()
  await page.getByRole('button', { name: '切换暗色模式' }).click()
  await page.waitForTimeout(450)
  await page.screenshot({ path: resolve(screenDir, '13-slide-editor-dark-design.png') })
  await page.getByRole('button', { name: '切换浅色模式' }).click()
  await page.waitForTimeout(350)

  // Return to Studio Home & capture Command Palette (Ctrl+K)
  await page.getByRole('button', { name: '返回主页' }).click()
  await page.keyboard.press('Control+k')
  await expect(page.getByRole('dialog', { name: '全局命令与跳转面板' })).toBeVisible()
  await page.waitForTimeout(300)
  await page.screenshot({ path: resolve(screenDir, '12-command-palette.png') })
  await page.keyboard.press('Escape')

  // 2. Templates Gallery -> Style Filter + Detail Modal + Use Template
  await page.getByRole('button', { name: '模板画廊', exact: true }).click()
  await expect(page.getByRole('heading', { name: '模板管理' })).toBeVisible()
  await page.waitForTimeout(450)
  await page.screenshot({ path: resolve(screenDir, '09-templates-gallery.png') })

  await page.getByRole('button', { name: '深海青 · 董事会高管战略汇报母版', exact: true }).click()
  const tplModal = page.getByRole('dialog', { name: '深海青 · 董事会高管战略汇报母版' })
  await expect(tplModal).toBeVisible()
  await tplModal.getByRole('button', { name: '选用此模板起稿' }).click()
  await expect(page.getByRole('heading', { name: '今天想和大家分享什么？' })).toBeVisible()
  await expect(page.getByText('深海青 · 董事会高管战略汇报母版').first()).toBeVisible()

  // 3. Knowledge Base -> Index & Grounded Retrieval Testbench
  await page.getByRole('button', { name: '知识库', exact: true }).click()
  await page
    .getByRole('button', { name: /管理文档/ })
    .first()
    .click()
  await page.getByRole('button', { name: '索引与检索测试' }).click()
  await expect(page.getByText('Generation #3')).toBeVisible()
  await page.getByPlaceholder(/输入需要核验的业务问题/).fill('Q4 ARR 增长率')
  await page.getByRole('button', { name: '执行召回测试' }).click()
  await expect(page.getByText(/企业级订阅 ARR 同比增长 142%/)).toBeVisible()
  await page.waitForTimeout(350)
  await page.screenshot({ path: resolve(screenDir, '14-knowledge-retrieval-testbench.png') })

  // 4. Tasks & Schedules -> Capture Progress Bar, Pause Task, Create Recurring Schedule
  await page.getByRole('button', { name: '任务与定时', exact: true }).click()
  await expect(page.getByText('正在合成第 4/10 页图表排版')).toBeVisible()
  await page.waitForTimeout(350)
  await page.screenshot({ path: resolve(screenDir, '16-tasks-queue-progress.png') })
  await page.getByRole('button', { name: '暂停', exact: true }).click()
  await expect(page.getByRole('table').getByText('已暂停')).toBeVisible()

  await page.getByRole('button', { name: '定时规则' }).click()
  await page.getByRole('button', { name: '新建定时规则' }).click()
  const schedDialog = page.getByRole('dialog', { name: '新建定时自动化规则' })
  await captureReview(page, schedDialog, 'schedule-create')
  await schedDialog.getByPlaceholder(/每周一晨会/).fill('每月度董事会指标复核')
  await schedDialog.getByRole('button', { name: '保存并启用' }).click()
  await expect(page.getByText('每月度董事会指标复核')).toBeVisible()
  await page.waitForTimeout(350)
  await page.screenshot({ path: resolve(screenDir, '10-tasks-and-schedules.png') })

  // 5. Exports Center -> Verify Published PPTX Table & OOXML Pipeline Banner
  await page.getByRole('button', { name: '导出中心', exact: true }).click()
  await expect(page.getByText('2026-AI-Strategy-Roadmap.pptx')).toBeVisible()
  await page.waitForTimeout(350)
  await page.screenshot({ path: resolve(screenDir, '15-exports-center.png') })

  // 6. All Remaining Settings Sub-Panes (Default Models, Call Activity, Policies, Profile, Users, Roles, Runtime)
  await page.keyboard.press('Control+,')
  const settingsDialog = page.getByRole('dialog', { name: /设置与 AI 模型中心/ })
  await settingsDialog.getByRole('button', { name: '默认功能模型' }).click()
  await expect(settingsDialog.getByText('幻灯片创作与改稿 Agent')).toBeVisible()
  await page.waitForTimeout(300)
  await page.screenshot({ path: resolve(screenDir, '17-settings-default-models.png') })

  await settingsDialog.getByRole('button', { name: '调用监控' }).click()
  await expect(settingsDialog.getByText('840 ms').first()).toBeVisible()
  await page.waitForTimeout(300)
  await page.screenshot({ path: resolve(screenDir, '18-settings-call-activity.png') })

  await settingsDialog.getByRole('button', { name: '配额与策略' }).click()
  await expect(settingsDialog.getByText('Brave Search API')).toBeVisible()

  await settingsDialog.getByRole('button', { name: '偏好与个人安全' }).click()
  await expect(settingsDialog.getByText('浅瓷极光（浅色模式）')).toBeVisible()
  await page.waitForTimeout(300)
  await page.screenshot({ path: resolve(screenDir, '19-settings-profile-theme-cards.png') })

  await settingsDialog.getByRole('button', { name: '系统账号' }).click()
  await expect(settingsDialog.getByText('周沐白（视觉设计师）')).toBeVisible()

  await settingsDialog.getByRole('button', { name: '角色与权限' }).click()
  await expect(settingsDialog.getByText('演示文稿全生命周期管理')).toBeVisible()
  await expect(settingsDialog.getByText('导航菜单', { exact: true })).toBeVisible()
  await page.waitForTimeout(300)
  await page.screenshot({ path: resolve(screenDir, '20-settings-rbac-matrix.png') })

  await settingsDialog.getByRole('button', { name: '运行与队列' }).click()
  await expect(settingsDialog.getByText('ppt-authoring')).toBeVisible()
  await expect(settingsDialog.getByText('回收站与运行日志保留期限')).toBeVisible()
})

const reviewViewports = [
  { width: 1440, height: 1000 },
  { width: 1920, height: 1000 },
  { width: 2560, height: 1000 },
  { width: 1440, height: 800 },
]

async function captureReview(
  page: Page,
  surface: Locator,
  name: string,
  viewports = reviewViewports,
  folder = 'after'
) {
  // 截图依赖当前页面已挂载，并检查内嵌工作区的宽度，避免 body 裁切掩盖溢出。
  await expect(surface).toBeVisible()
  const dir = resolve(process.cwd(), 'test-results/ui-dec24', folder, name)
  mkdirSync(dir, { recursive: true })
  for (const { width, height } of viewports) {
    await page.setViewportSize({ width, height })
    await expect
      .poll(async () =>
        surface.evaluate((element) => {
          const { left, right } = element.getBoundingClientRect()
          return Math.max(0, -left, right - innerWidth, element.scrollWidth - element.clientWidth)
        })
      )
      .toBeLessThanOrEqual(1)
    await page.screenshot({ path: resolve(dir, `${width}x${height}.png`), animations: 'disabled' })
  }
}

test('逐页检查主工作区、知识库子页和编辑器各面板的桌面布局', async ({ page }) => {
  test.setTimeout(120_000)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await installWorkflowFixtures(page)
  await page.goto('/#/decks')
  const main = page.getByRole('main')
  const nav = page.getByRole('navigation')
  await expect(page.getByRole('heading', { name: '今天想和大家分享什么？' })).toBeVisible()
  await captureReview(page, main, 'home')
  await expect(main.getByRole('button', { name: /空白 16:9 演示画布/ })).toBeInViewport({
    ratio: 1,
  })
  await expect(main.getByRole('combobox', { name: '每页条数' })).toHaveValue('12')
  const deckSearch = main.getByRole('searchbox', { name: '搜索文稿标题' })
  await deckSearch.fill('没有这份文稿')
  await deckSearch.press('Enter')
  await expect(main.getByRole('heading', { name: '没有匹配的演示文稿' })).toBeVisible()
  await captureReview(page, main, 'home-no-match')
  await main.getByRole('button', { name: '清除筛选' }).click()
  await expect(deckSearch).toHaveValue('')
  await main.getByRole('button', { name: '列表视图' }).click()
  await captureReview(page, main, 'home-list')
  const renameButton = main.getByRole('button', { name: '重命名', exact: true })
  await renameButton.press('Enter')
  const rename = page.getByRole('dialog', { name: '重命名演示文稿' })
  await expect(rename.getByRole('textbox', { name: '文稿名称' })).toBeFocused()
  await captureReview(page, rename, 'deck-rename')
  await page.keyboard.press('Escape')
  await expect(renameButton).toBeFocused()
  await main.getByRole('button', { name: '画廊视图' }).click()
  await page.getByRole('button', { name: '2026 集团 AI 原生战略与经营路线图', exact: true }).click()
  const drawer = page.getByRole('complementary', { name: '编辑侧栏' })
  for (const [label, name] of [
    ['对话', 'chat'],
    ['创作计划', 'plan'],
    ['溯源质检', 'review'],
    ['历史版本', 'versions'],
  ] as const) {
    const tab = drawer.getByRole('button', { name: label, exact: true })
    await tab.click()
    await expect(tab).toHaveAttribute('aria-pressed', 'true')
    await captureReview(page, drawer, `editor-${name}`)
  }
  await page.getByRole('button', { name: '版式属性' }).click()
  await captureReview(page, drawer, 'editor-design')
  await page.getByRole('button', { name: '全屏放映' }).click()
  const presentation = page.getByRole('main', { name: '幻灯片放映' })
  await expect(presentation).toBeFocused()
  await expect(drawer).toHaveAttribute('inert', '')
  await presentation.press('Tab')
  await expect(presentation.getByRole('button', { name: '上一页' })).toBeFocused()
  const exitFullscreen = presentation.getByRole('button', { name: '退出全屏', exact: true })
  if (await exitFullscreen.isVisible()) {
    await exitFullscreen.focus()
    await exitFullscreen.press('Enter')
    await expect(exitFullscreen).toBeHidden()
  }
  await captureReview(page, presentation, 'editor-presentation')
  const timerButton = presentation.getByRole('button', { name: '计时器', exact: true })
  await timerButton.press('Enter')
  const timer = presentation.getByRole('region', { name: '放映计时器' })
  await expect(timer.getByRole('button', { name: '开始' })).toBeFocused()
  const countdown = timer.getByRole('button', { name: '倒计时' })
  await countdown.press('Enter')
  await expect(countdown).toHaveAttribute('aria-pressed', 'true')
  await expect(timer.getByRole('textbox', { name: '分钟' })).toHaveValue('10')
  await captureReview(page, timer, 'presentation-timer')
  await timer.getByRole('button', { name: '关闭计时器' }).press('Enter')
  await expect(timerButton).toBeFocused()
  const drawingButton = presentation.getByRole('button', { name: '画笔工具', exact: true })
  await drawingButton.press('Enter')
  const drawing = presentation.getByRole('group', { name: '放映画笔工具' })
  const writingSurface = presentation.locator('.writing-board canvas')
  await expect(writingSurface).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(writingSurface).toHaveCSS('background-image', 'none')
  const pen = drawing.getByRole('button', { name: '画笔', exact: true })
  await expect(pen).toBeFocused()
  await pen.press('Enter')
  const penWidth = page.getByRole('slider', { name: '画笔粗细' })
  await expect(penWidth).toBeFocused()
  await penWidth.press('ArrowRight')
  await expect(penWidth).toHaveValue('8')
  await penWidth.press('Escape')
  await expect(pen).toBeFocused()
  await drawing.getByRole('button', { name: '蓝色', exact: true }).press('Enter')
  await expect(drawing.getByRole('button', { name: '蓝色', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await captureReview(page, drawing, 'presentation-drawing')
  await drawing.getByRole('button', { name: '关闭画笔' }).press('Enter')
  await expect(drawingButton).toBeFocused()
  const presenterButton = presentation.getByRole('button', { name: '演讲者视图' })
  await presenterButton.focus()
  await presenterButton.press('Enter')
  await expect(presentation.getByText('演讲者备注')).toBeVisible()
  await captureReview(page, presentation, 'editor-presenter')
  const audienceWindow = page.waitForEvent('popup')
  await presentation.getByRole('button', { name: '观众视图' }).click()
  const audience = await audienceWindow
  const audienceView = audience.getByRole('main', { name: '观众视图' })
  await expect(audienceView.locator('.slide-item.current .slide-content')).toBeVisible()
  await captureReview(audience, audienceView, 'editor-audience')
  await page.bringToFront()
  await page.keyboard.press('Escape')
  await expect.poll(() => audience.isClosed()).toBe(true)
  await expect(page.getByRole('button', { name: '全屏放映' })).toBeFocused()
  await expect(drawer.getByText('版式与元素')).toBeVisible()
  await page.getByRole('button', { name: '返回主页' }).click()

  await nav.getByRole('button', { name: '模板画廊', exact: true }).click()
  await expect(main.getByRole('heading', { name: '模板管理' })).toBeVisible()
  await expect(main.getByRole('combobox', { name: '每页条数' })).toHaveValue('12')
  await expect(main.locator('.proposal-slide').first()).toBeVisible()
  await captureReview(page, main, 'templates')
  const skipLink = page.getByRole('link', { name: '跳至主内容区' })
  await skipLink.press('Enter')
  await expect(main).toBeFocused()
  await expect(page).toHaveURL(/#\/templates$/)
  const templateSearch = main.getByRole('searchbox', { name: '搜索模板' })
  await templateSearch.fill('没有这套模板')
  await templateSearch.press('Enter')
  await expect(main.getByText('没有匹配的演示模板', { exact: true })).toBeVisible()
  await captureReview(page, main, 'templates-no-match')
  await main.getByRole('button', { name: '清空筛选条件' }).click()
  const templateTitle = '深海青 · 董事会高管战略汇报母版'
  await main.getByRole('button', { name: templateTitle, exact: true }).click()
  const templateDetails = page.getByRole('dialog', { name: templateTitle })
  await expect(templateDetails.locator('.template-preview-canvas .proposal-slide')).toBeVisible()
  await captureReview(page, templateDetails, 'template-detail')
  await page.keyboard.press('Escape')
  await main.getByRole('button', { name: '导入 PPTX 母版' }).click()
  const importTemplate = page.getByRole('dialog', { name: '导入 16:9 PPTX 版式母版' })
  await captureReview(page, importTemplate, 'template-import')
  await page.keyboard.press('Escape')

  await nav.getByRole('button', { name: '知识库', exact: true }).click()
  await expect(main.getByRole('heading', { name: '知识库', exact: true })).toBeVisible()
  await expect(main.getByRole('combobox', { name: '每页条数' })).toHaveValue('12')
  await captureReview(page, main, 'knowledge')
  const datasetSearch = main.getByRole('searchbox', { name: '搜索知识库' })
  await datasetSearch.fill('没有这个知识库')
  await datasetSearch.press('Enter')
  await expect(main.getByRole('heading', { name: '没有匹配的知识库' })).toBeVisible()
  await captureReview(page, main, 'knowledge-no-match')
  await main.getByRole('button', { name: '清除搜索' }).click()
  await main.getByRole('button', { name: '新建知识库' }).click()
  const createKnowledgeBase = page.getByRole('dialog', { name: '新建知识库' })
  await captureReview(page, createKnowledgeBase, 'knowledge-create')
  await page.keyboard.press('Escape')
  await main
    .getByRole('button', { name: /管理文档/ })
    .first()
    .click()
  const documentSearch = main.getByRole('searchbox', { name: '搜索文档名称' })
  await documentSearch.fill('没有这篇文档')
  await documentSearch.press('Enter')
  await expect(main.getByText('没有匹配的文档', { exact: true })).toBeVisible()
  await captureReview(page, main, 'knowledge-documents-no-match')
  await main.getByRole('button', { name: '清除筛选' }).click()
  for (const [label, name] of [
    ['文档列表', 'documents'],
    ['解析分块预览', 'chunks'],
    ['索引与检索测试', 'retrieval'],
  ] as const) {
    const tab = main.getByRole('button', { name: label, exact: true })
    await tab.click()
    await expect(tab).toHaveAttribute('aria-pressed', 'true')
    if (name === 'documents') {
      await expect(main.getByRole('button', { name: '查看分块' }).first()).toBeVisible()
    } else if (name === 'chunks') {
      await expect(main.getByText(/ARR 同比增长 142%/)).toBeVisible()
    } else {
      await expect(main.getByText('Generation #3', { exact: true })).toBeVisible()
    }
    await captureReview(page, main, `knowledge-${name}`)
  }
  await main.getByRole('button', { name: '索引与检索测试' }).click()
  await main.getByPlaceholder(/输入需要核验的业务问题/).fill('Q4 ARR 增长率')
  await main.getByRole('button', { name: '执行召回测试' }).click()
  await expect(main.getByText(/企业级订阅 ARR 同比增长 142%/)).toBeVisible()
  await captureReview(page, main, 'knowledge-retrieval-results')

  await nav.getByRole('button', { name: '任务与定时', exact: true }).click()
  await expect(main.getByText('正在合成第 4/10 页图表排版')).toBeVisible()
  await captureReview(page, main, 'tasks')
  const stepsButton = main.getByRole('button', { name: '步骤', exact: true })
  await stepsButton.press('Enter')
  const taskSteps = page.getByRole('dialog', { name: '任务执行步骤' })
  await expect(taskSteps.getByText('已完成', { exact: true })).toBeVisible()
  await captureReview(page, taskSteps, 'task-steps')
  await page.keyboard.press('Escape')
  await expect(stepsButton).toBeFocused()
  await main.getByRole('button', { name: '失败', exact: true }).click()
  await expect(main.getByText('没有匹配该状态的任务', { exact: true })).toBeVisible()
  await captureReview(page, main, 'tasks-no-match')
  await main.getByRole('button', { name: '清除筛选' }).click()
  await main.getByRole('button', { name: '定时规则', exact: true }).click()
  await expect(main.getByRole('button', { name: '新建定时规则' })).toBeVisible()
  await captureReview(page, main, 'schedules')
  await nav.getByRole('button', { name: '导出中心', exact: true }).click()
  await expect(main.getByText('2026-AI-Strategy-Roadmap.pptx')).toBeVisible()
  await captureReview(page, main, 'downloads')
  await main.getByRole('searchbox', { name: '筛选导出记录' }).fill('没有这份文件')
  await expect(main.getByText('没有匹配的导出记录', { exact: true })).toBeVisible()
  await captureReview(page, main, 'downloads-no-match')
  await main.getByRole('button', { name: '清除搜索' }).click()
  await expect(main.getByText('2026-AI-Strategy-Roadmap.pptx')).toBeVisible()
})

test('保存后的服务商可以再次编辑名称和连接地址', async ({ page }) => {
  await installWorkflowFixtures(page)
  await page.goto('/#/decks')
  await page.keyboard.press('Control+,')

  const settings = page.getByRole('dialog', { name: '设置与 AI 模型中心' })
  await expect(settings.getByRole('heading', { name: '薄荷聚合 API' })).toBeVisible()
  await settings.getByRole('button', { name: '编辑配置' }).click()

  const editor = page.getByRole('dialog', { name: '编辑模型服务商' })
  await captureReview(page, editor, 'provider-edit')
  await editor.getByRole('textbox', { name: '服务商名称' }).fill('更新后的服务商')
  await editor.getByRole('combobox', { name: '协议类型' }).selectOption('anthropic')
  await editor.getByRole('textbox', { name: 'API 根地址' }).fill('https://updated.example.com/v1')
  await editor.getByRole('button', { name: '保存修改' }).click()

  await expect(editor).toBeHidden()
  await expect(settings.getByRole('heading', { name: '更新后的服务商' })).toBeVisible()
  await expect(settings.getByText('服务商配置已更新。')).toBeVisible()
  await expect(settings.getByText('Anthropic', { exact: true }).first()).toBeVisible()
})

test('模板列表可直接搜索、预览、编辑版式和信息、停用及删除', async ({ page }) => {
  const pptx = new PptxGenJS()
  pptx.layout = 'LAYOUT_16x9'
  pptx.addSlide().addText('可编辑模板封面', { x: 1, y: 1, w: 8, h: 1, fontSize: 28 })
  const templateBuffer = (await pptx.write({ outputType: 'nodebuffer' })) as Buffer
  const templateFile = {
    buffer: templateBuffer,
    sha256: createHash('sha256').update(templateBuffer).digest('hex'),
  }
  await installWorkflowFixtures(page, { canExport: true, templateFile })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/#/templates')
  const row = page.getByRole('row').filter({ hasText: '深海青 · 董事会高管战略汇报母版' })
  await expect(page.getByRole('heading', { name: '模板管理' })).toBeVisible()
  await expect(page.getByRole('table', { name: '工作空间模板列表' })).toBeVisible()
  await expect(
    row.getByRole('button', { name: '预览模板 深海青 · 董事会高管战略汇报母版' })
  ).toBeVisible()
  await expect(row.locator('.proposal-slide')).toBeVisible({ timeout: 10_000 })
  await expect(page.getByRole('table').locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 10_000,
  })
  mkdirSync(screenDir, { recursive: true })
  await page.screenshot({ path: resolve(screenDir, '09-templates-management.png') })
  await page.setViewportSize({ width: 1920, height: 1000 })
  await page.screenshot({ path: resolve(screenDir, '09-templates-management-wide.png') })
  await page.setViewportSize({ width: 1440, height: 1000 })

  await page.getByLabel('查询字段').selectOption('purpose')
  await page.getByRole('searchbox', { name: '搜索模板' }).fill('战略汇报')
  await page.getByRole('button', { name: '查询', exact: true }).click()
  await expect(row).toBeVisible()
  await expect(page.getByRole('row')).toHaveCount(2)
  await page.getByRole('button', { name: '全部状态' }).click()
  await page.getByLabel('查询字段').selectOption('query')
  await page.getByRole('searchbox', { name: '搜索模板' }).fill('')
  await page.getByRole('button', { name: '查询', exact: true }).click()

  const displayModes = page.getByRole('group', { name: '模板展示方式' })
  await displayModes.getByRole('button', { name: '卡片' }).click()
  const templateCard = page
    .locator('article')
    .filter({ hasText: '深海青 · 董事会高管战略汇报母版' })
  await expect(templateCard).toBeVisible()
  await expect(displayModes.getByRole('button', { name: '卡片' })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await templateCard.getByRole('button', { name: '预览', exact: true }).click()
  await expect(page.getByRole('dialog', { name: '深海青 · 董事会高管战略汇报母版' })).toBeVisible()
  await page.keyboard.press('Escape')
  await templateCard.getByRole('button', { name: '编辑信息', exact: true }).click()
  const cardEdit = page.getByRole('dialog', { name: '编辑模板信息' })
  await expect(cardEdit.getByLabel('模板名称')).toHaveValue('深海青 · 董事会高管战略汇报母版')
  await cardEdit.getByRole('button', { name: '取消' }).click()
  await expect(templateCard.getByRole('button', { name: '编辑版式' })).toBeVisible()
  for (const [width, height] of [
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
    [1440, 800],
  ] as const) {
    await page.setViewportSize({ width, height })
    await expect(templateCard.locator('.proposal-slide')).toBeVisible()
    await expect
      .poll(() =>
        templateCard.evaluate((card) => {
          const bounds = card.getBoundingClientRect()
          return Array.from(card.querySelectorAll('button')).every((button) => {
            const rect = button.getBoundingClientRect()
            return rect.left >= bounds.left && rect.right <= bounds.right
          })
        })
      )
      .toBe(true)
    await page.screenshot({ path: resolve(screenDir, `09-templates-cards-${width}x${height}.png`) })
  }
  await page.reload()
  await expect(templateCard).toBeVisible()
  await templateCard
    .getByRole('button', { name: '深海青 · 董事会高管战略汇报母版', exact: true })
    .press('Enter')
  await expect(page.locator('.template-preview-canvas .proposal-slide')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 1440, height: 1000 })
  await displayModes.getByRole('button', { name: '列表' }).click()

  const templateName = '深海青 · 董事会高管战略汇报母版'
  const currentRow = page.getByRole('row').filter({ hasText: templateName })
  await currentRow.getByRole('button', { name: '预览模板 ' + templateName }).click()
  const preview = page.getByRole('dialog', { name: templateName })
  await expect(preview.locator('.template-preview-canvas')).toBeVisible()
  await expect(preview.getByRole('button', { name: '编辑模板' })).toHaveCount(0)
  await page.keyboard.press('Escape')

  await currentRow.getByRole('button', { name: '编辑模板信息 ' + templateName }).click()
  const edit = page.getByRole('dialog', { name: '编辑模板信息' })
  await edit.getByLabel('模板名称').fill('董事会战略模板')
  await edit.getByLabel('适用场景').fill('董事会')
  await edit.getByLabel('视觉风格').fill('专业商务')
  await edit.getByRole('button', { name: '保存修改' }).click()
  await expect(edit).toHaveCount(0)
  await expect(page.getByRole('row').filter({ hasText: '董事会战略模板' })).toContainText('董事会')
  await expect(page.getByRole('row').filter({ hasText: '董事会战略模板' })).toContainText(
    '专业商务'
  )

  const updatedRow = page.getByRole('row').filter({ hasText: '董事会战略模板' })
  await updatedRow.getByRole('button', { name: '编辑模板版式 董事会战略模板' }).click()
  const editor = page.getByRole('dialog', { name: '董事会战略模板' })
  await expect(editor.locator('.cloud-pptist')).toBeVisible()
  await expect(editor.getByRole('button', { name: '保存为新版本' })).toBeVisible()
  await page.screenshot({ path: resolve(screenDir, '09-template-layout-editor.png') })
  await page.keyboard.press('Escape')
  await expect(editor).toHaveCount(0)

  await displayModes.getByRole('button', { name: '卡片' }).click()
  const updatedCard = page.locator('article').filter({ hasText: '董事会战略模板' })
  await updatedCard.getByRole('button', { name: '停用' }).click()
  await expect(
    page.locator('article').filter({ hasText: '董事会战略模板' }).getByText('已停用')
  ).toBeVisible()
  await page.getByRole('button', { name: '已停用', exact: true }).click()
  const inactiveCard = page.locator('article').filter({ hasText: '董事会战略模板' })
  await inactiveCard.getByRole('button', { name: '删除模板 董事会战略模板' }).click()
  const confirm = page.getByRole('dialog', { name: '删除模板？' })
  await expect(confirm).toContainText('将从当前工作空间移除')
  await confirm.getByRole('button', { name: '确认删除' }).click()
  await expect(confirm).toHaveCount(0)
  await expect(page.locator('article').getByText('董事会战略模板')).toHaveCount(0)
})

test('知识库和文档可在列表修改，取消删除不发请求，版本冲突保留确认框', async ({ page }) => {
  await installWorkflowFixtures(page)
  const writes: string[] = []
  await page.route(/\/api\/v1\/(knowledge-bases|source-documents)\/[^/?]+$/, async (route) => {
    const request = route.request()
    if (['PATCH', 'DELETE'].includes(request.method())) {
      writes.push(request.method() + ' ' + request.headers()['if-match'])
    }
    if (request.method() === 'DELETE') {
      expect(request.postDataJSON()).toEqual({ excerptPolicy: 'remove_excerpts' })
      return route.fulfill(
        protocolResponse({
          status: 412,
          json: { code: 'PRECONDITION_FAILED', message: '文档已更新' },
        })
      )
    }
    return route.fallback()
  })
  await page.goto('/#/knowledge')
  await page.getByRole('button', { name: /编辑知识库 / }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('知识库名称').fill('产品手册')
  await dialog.getByLabel('用途简介').fill('产品使用指南')
  await dialog.getByRole('button', { name: '保存修改' }).click()
  await expect(page.getByText('产品使用指南')).toBeVisible()
  await page.getByRole('button', { name: '删除知识库 产品手册' }).click()
  await expect(dialog).toContainText('产品手册')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await page.route(
    '**/api/v1/knowledge-bases/*/documents?*',
    (route) =>
      route.fulfill(
        protocolResponse({
          status: 503,
          json: { code: 'SERVICE_UNAVAILABLE', message: '暂时无法读取文档' },
        })
      ),
    { times: 1 }
  )
  await page.getByRole('button', { name: /管理文档/ }).click()
  await page.getByRole('button', { name: '重试', exact: true }).click()
  await page
    .getByRole('button', { name: /重命名文档 / })
    .first()
    .click()
  await dialog.getByLabel('文档标题').fill('产品说明书')
  await dialog.getByRole('button', { name: '保存修改' }).click()
  const remove = page.getByRole('button', { name: '删除文档 产品说明书' })
  await remove.click()
  await expect(dialog).toContainText('产品说明书')
  await dialog.getByRole('button', { name: '取消' }).click()
  expect(writes).toEqual(['PATCH "4"', 'PATCH "2"'])
  await remove.click()
  await dialog.getByRole('button', { name: '确认删除' }).click()
  await expect(dialog.getByRole('alert')).toBeVisible()
  expect(writes.at(-1)).toBe('DELETE "3"')
})

test('切换空间清空个人文稿，团队列表失败可在原页重试', async ({ page }) => {
  const team = '00000000-0000-4000-8000-000000000011'
  await installWorkflowFixtures(page, { teamWorkspaceId: team })
  let reads = 0
  await page.route('**/api/v1/decks?*', async (route) => {
    if (route.request().headers()['x-workspace-id'] !== team) return route.fallback()
    reads++
    if (reads === 1)
      return route.fulfill(
        protocolResponse({
          status: 503,
          json: { code: 'SERVICE_UNAVAILABLE', message: '服务暂不可用' },
        })
      )
    return route.fulfill(
      protocolResponse({
        json: { items: [], totalCount: 0, nextCursor: null, snapshotAt: '2026-12-20T07:30:00Z' },
      })
    )
  })
  await page.goto('/#/decks')
  const deck = page.getByRole('button', { name: '2026 集团 AI 原生战略与经营路线图', exact: true })
  await expect(deck).toBeVisible()
  await page.getByRole('button', { name: '切换工作空间' }).click()
  await page.getByRole('menuitem', { name: /11/ }).click()
  const retry = page.getByRole('button', { name: '重新读取文稿' })
  await expect(retry).toBeVisible()
  await expect(deck).toHaveCount(0)
  await retry.click()
  await expect(retry).toHaveCount(0)
  await expect.poll(() => reads).toBe(2)
  await expect(deck).toHaveCount(0)
})

test('角色加载失败可重试，权限和菜单分开保存且不丢失另一组草稿', async ({ page }) => {
  await installWorkflowFixtures(page)
  await page.route(
    '**/api/v1/permissions?*',
    (route) =>
      route.fulfill(
        protocolResponse({
          status: 503,
          json: { code: 'SERVICE_UNAVAILABLE', message: '权限目录暂时不可用' },
        })
      ),
    { times: 1 }
  )
  const role = {
    id: '00000000-0000-4000-8000-000000000991',
    revision: 2,
    code: 'workspace.owner',
    name: '空间首席架构师',
    scope: 'business',
    system: false,
    permissionIds: ['00000000-0000-4000-8000-000000000981', '00000000-0000-4000-8000-000000000982'],
    menuIds: ['home', 'templates', 'knowledge'],
  }
  await page.route('**/api/v1/roles/' + role.id + '/*', async (route) => {
    expect(route.request().method()).toBe('PUT')
    expect(route.request().headers()['if-match']).toBe('"' + role.revision + '"')
    const patch = route.request().postDataJSON()
    expect(Object.keys(patch)).toEqual([
      route.request().url().endsWith('/menus') ? 'menuIds' : 'permissionIds',
    ])
    Object.assign(role, patch, { revision: role.revision + 1 })
    await route.fulfill(protocolResponse({ json: role }))
  })
  await page.goto('/#/settings-roles')
  const settings = page.getByRole('dialog', { name: '设置与 AI 模型中心' })
  await settings.getByRole('button', { name: '重新加载角色与权限' }).click()
  const templates = settings.getByRole('checkbox', { name: /品牌母版导入/ })
  const tasks = settings.getByRole('checkbox', { name: '任务与定时' })
  await templates.check()
  await tasks.check()
  await settings.getByRole('button', { name: /平台超级管理员/ }).click()
  await page.getByRole('button', { name: '继续编辑' }).click()
  await settings.getByRole('button', { name: '保存权限' }).click()
  await expect(settings.getByText('角色权限已保存')).toBeVisible()
  await expect(tasks).toBeChecked()
  await settings.getByRole('button', { name: '保存菜单' }).click()
  await expect(settings.getByText('角色导航菜单已保存')).toBeVisible()
  expect(role.menuIds).toContain('tasks')
  expect(role.permissionIds).toHaveLength(3)
  await settings.getByRole('button', { name: /平台超级管理员/ }).click()
  await expect(tasks).toBeDisabled()
})

test('服务探活失败不显示健康，队列可用且允许刷新', async ({ page }) => {
  await installWorkflowFixtures(page)
  await page.route(
    '**/api/v1/runtime/status',
    (route) =>
      route.fulfill(protocolResponse({ status: 503, json: { code: 'SERVICE_UNAVAILABLE' } })),
    { times: 1 }
  )
  await page.goto('/#/decks')
  await page.getByRole('heading', { name: '今天想和大家分享什么？' }).waitFor()
  await page.keyboard.press('Control+,')
  await page.getByRole('button', { name: '运行与队列' }).click()
  await expect(page.getByText('服务状态读取失败，请刷新重试。')).toBeVisible()
  await expect(page.getByText('ppt-authoring')).toBeVisible()
  await expect(page.getByText('NestJS API')).toHaveCount(0)
  await page.getByRole('button', { name: '刷新观测' }).click()
  await expect(page.getByText('NestJS API')).toBeVisible()
})

test('已发布导出保留下载历史，任务行不提供删除入口', async ({ page }) => {
  await installWorkflowFixtures(page, { publishedExport: true })
  await page.goto('/#/tasks')
  const row = page.getByRole('row').filter({ hasText: '2026 集团 AI 原生战略与经营路线图' })
  await expect(row).toBeVisible()
  await expect(row.getByRole('button', { name: '删除' })).toHaveCount(0)
})

test('任务可以暂停、继续、取消，确认永久删除后移出列表', async ({ page }) => {
  await installWorkflowFixtures(page)
  await page.goto('/#/tasks')
  const row = page.getByRole('row').filter({ hasText: '2026 集团 AI 原生战略与经营路线图' })
  await expect(row).toBeVisible()
  await expect(row.getByRole('button', { name: '删除' })).toHaveCount(0)
  for (const action of ['暂停', '继续', '取消']) {
    await row.getByRole('button', { name: action, exact: true }).click()
  }
  const remove = row.getByRole('button', { name: '删除' })
  await remove.click()
  const dialog = page.getByRole('dialog', { name: '永久删除任务？' })
  await expect(dialog).toContainText('2026 集团 AI 原生战略与经营路线图')
  await dialog.getByRole('button', { name: '保留任务' }).click()
  await remove.click()
  await dialog.getByRole('button', { name: '永久删除' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(row).toHaveCount(0)
  await expect(page.getByText('任务及执行记录已永久删除')).toBeVisible()
})

test('定时规则读取失败不影响队列，删除前可取消', async ({ page }) => {
  await installWorkflowFixtures(page)
  await page.route(
    '**/api/v1/schedules?*',
    (route) =>
      route.fulfill(
        protocolResponse({
          status: 503,
          json: { code: 'SERVICE_UNAVAILABLE', message: '规则暂不可用' },
        })
      ),
    { times: 1 }
  )
  await page.goto('/#/tasks')
  await expect(page.getByText('正在合成第 4/10 页图表排版')).toBeVisible()
  await page.getByRole('button', { name: '定时规则', exact: true }).click()
  await expect(page.getByText('规则暂不可用')).toBeVisible()
  await page.getByRole('button', { name: '刷新状态' }).click()
  await expect(page.getByText(/每周一 09:00/)).toBeVisible()
  const remove = page.getByRole('button', { name: '删除规则 每周一高管经营周报自动刷新' })
  await remove.click()
  await page
    .getByRole('dialog', { name: '删除定时规则？' })
    .getByRole('button', { name: '取消' })
    .click()
  await expect(remove).toBeVisible()
})

test('具备测试权限时可执行模型能力测试并显示结果', async ({ page }) => {
  await installWorkflowFixtures(page)
  await page.goto('/#/decks')
  await page.keyboard.press('Control+,')

  const settings = page.getByRole('dialog', { name: '设置与 AI 模型中心' })
  const modelTest = settings.getByRole('button', { name: '测试模型能力：Claude Sonnet 4' })
  await expect(modelTest).toBeEnabled()
  await modelTest.click()
  await expect(settings.getByText('测试通过', { exact: true })).toBeVisible()
  await captureReview(page, settings, 'model-test-result')
})

test('逐页检查设置子页和命令面板的桌面布局', async ({ page }) => {
  test.setTimeout(120_000)
  await installWorkflowFixtures(page, {
    teamWorkspaceId: '00000000-0000-4000-8000-000000000011',
    teamName: '战略与设计团队',
  })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/#/decks')
  await expect(page.getByRole('heading', { name: '今天想和大家分享什么？' })).toBeVisible()
  await page.keyboard.press('Control+k')
  const command = page.getByRole('dialog', { name: '全局命令与跳转面板' })
  await captureReview(page, command, 'commands')
  const commandSearch = command.getByRole('textbox', { name: '搜索指令' })
  await expect(commandSearch).toBeFocused()
  await commandSearch.press('ArrowUp')
  await expect(command.getByRole('button', { name: '团队空间、成员与系统权限' })).toBeInViewport()
  await page.keyboard.press('Escape')
  await expect(command).toBeHidden()

  await page.keyboard.press('Control+,')
  const settings = page.getByRole('dialog', { name: '设置与 AI 模型中心' })
  await expect(settings.getByRole('heading', { name: '薄荷聚合 API' })).toBeVisible()
  await captureReview(page, settings, 'settings-providers')
  await settings.getByRole('button', { name: '新增服务商', exact: true }).click()
  const createProvider = page.getByRole('dialog', { name: '新增模型服务商' })
  await expect(createProvider.getByRole('textbox', { name: '服务商名称' })).toBeFocused()
  await captureReview(page, createProvider, 'provider-create')
  await page.keyboard.press('Escape')
  await settings.getByRole('button', { name: '手动添加', exact: true }).click()
  await captureReview(page, page.getByRole('dialog', { name: '手动登记模型' }), 'model-create')
  await page.keyboard.press('Escape')
  await settings.getByRole('button', { name: '拉取模型目录' }).click()
  const remoteCatalog = page.getByRole('dialog', { name: /薄荷聚合 API · 远程模型目录/ })
  await expect(remoteCatalog.getByText('共 68 个模型')).toBeVisible()
  await captureReview(page, remoteCatalog, 'remote-catalog')
  await remoteCatalog.getByRole('button', { name: '关闭', exact: true }).first().click()
  for (const [label, name, content] of [
    ['默认功能模型', 'defaults', '幻灯片创作与改稿 Agent'],
    ['调用监控', 'activity', 'AI 调用监控与耗时明细'],
    ['配额与策略', 'policy', 'Brave Search API'],
    ['偏好与个人安全', 'profile', '浅瓷极光（浅色模式）'],
    ['团队与成员', 'members', '周沐白（视觉设计师）'],
    ['系统账号', 'users', '周沐白（视觉设计师）'],
    ['角色与权限', 'roles', '导航菜单'],
    ['运行与队列', 'runtime', 'ppt-authoring'],
  ] as const) {
    const tab = settings.getByRole('button', { name: label, exact: true })
    await tab.click()
    await expect(settings.getByText(content, { exact: true }).first()).toBeVisible()
    await captureReview(page, settings, `settings-${name}`)
    if (name === 'activity') {
      await settings.getByRole('button', { name: '详情', exact: true }).first().click()
      await captureReview(
        page,
        page.getByRole('dialog', { name: 'AI 调用链路诊断详情' }),
        'call-detail'
      )
      await page.keyboard.press('Escape')
    } else if (name === 'users') {
      await settings.getByRole('button', { name: '创建本地账号' }).click()
      await captureReview(
        page,
        page.getByRole('dialog', { name: '创建本地登录账号' }),
        'user-create'
      )
      await page.keyboard.press('Escape')
      const disableAccount = settings
        .getByRole('row', { name: /周沐白/ })
        .getByRole('button', { name: '停用', exact: true })
      await disableAccount.press('Enter')
      const statusDialog = page.getByRole('dialog', { name: '变更账号启停状态' })
      await expect(statusDialog.getByRole('textbox', { name: '变更原因' })).toBeFocused()
      await expect(statusDialog.getByRole('button', { name: '停用账号' })).toBeDisabled()
      await captureReview(page, statusDialog, 'user-status')
      await page.keyboard.press('Escape')
      await expect(disableAccount).toBeFocused()
    } else if (name === 'roles') {
      await settings.getByRole('button', { name: '新建角色' }).click()
      await captureReview(page, page.getByRole('dialog', { name: '新建自定义角色' }), 'role-create')
      await page.keyboard.press('Escape')
    }
  }
  await settings.getByRole('button', { name: '关闭设置窗口' }).click()
  await expect(settings).toBeHidden()

  await page.goto('/#/schedules')
  await expect(page.getByRole('button', { name: '定时规则', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await expect(page.getByRole('button', { name: '新建定时规则' })).toBeVisible()
  await captureReview(page, page.getByRole('main'), 'schedules-route')

  await page.goto('/#/settings-security')
  const securitySettings = page.getByRole('dialog', { name: '设置与 AI 模型中心' })
  await expect(securitySettings.getByRole('button', { name: '偏好与个人安全' })).toHaveAttribute(
    'aria-current',
    'true'
  )
  await captureReview(page, securitySettings, 'settings-security-route')
})

test('英文暗色短窗下主工作区和全部设置分区可正常阅读与操作', async ({ page }) => {
  test.setTimeout(90_000)
  await page.addInitScript(() => {
    localStorage.setItem('pagecraft:theme-mode', 'dark')
    localStorage.setItem('pagecraft.locale', 'en-US')
  })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 1440, height: 800 })
  await installWorkflowFixtures(page, {
    teamWorkspaceId: '00000000-0000-4000-8000-000000000011',
    teamName: '战略与设计团队',
  })
  const capture = (surface: Locator, name: string) =>
    captureReview(page, surface, name, [{ width: 1440, height: 800 }], 'dark-en')

  await page.goto('/#/decks')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-US')
  await expect(page.locator('html')).toHaveClass(/\bdark\b/)
  const main = page.getByRole('main')
  const nav = page.getByRole('navigation')
  const deckTitle = '2026 集团 AI 原生战略与经营路线图'
  await expect(main.getByRole('button', { name: deckTitle, exact: true })).toBeVisible()
  await capture(main, 'home')
  await expect(main.getByRole('button', { name: /Blank 16:9 Canvas/ })).toBeInViewport({ ratio: 1 })
  const settingsEntry = page.getByRole('button', { name: 'Settings & AI Models', exact: true })
  await expect
    .poll(() =>
      settingsEntry
        .getByText('Settings & AI', { exact: true })
        .evaluate((el) => el.scrollWidth - el.clientWidth)
    )
    .toBeLessThanOrEqual(1)
  await main.getByRole('button', { name: 'Table view' }).click()
  await capture(main, 'home-list')
  await main.getByRole('button', { name: 'Grid view' }).click()
  await main.getByRole('button', { name: deckTitle, exact: true }).click()
  const drawer = page.getByRole('complementary', { name: 'Editing side panel' })
  for (const label of ['Chat', 'Plan', 'Review', 'Versions'] as const) {
    const tab = drawer.getByRole('button', { name: label, exact: true })
    await tab.click()
    await expect(tab).toHaveAttribute('aria-pressed', 'true')
    await capture(drawer, `editor-${label.toLowerCase()}`)
  }
  await page.getByRole('button', { name: 'Design', exact: true }).first().click()
  await capture(drawer, 'editor-design')
  await page.getByRole('button', { name: 'Studio', exact: true }).click()

  await nav.getByRole('button', { name: 'Templates', exact: true }).click()
  await expect(main.locator('.proposal-slide').first()).toBeVisible()
  await capture(main, 'templates')
  const templateTitle = '深海青 · 董事会高管战略汇报母版'
  await main.getByRole('button', { name: templateTitle, exact: true }).click()
  const template = page.getByRole('dialog', { name: templateTitle })
  await expect(template.locator('.template-preview-canvas .proposal-slide')).toBeVisible()
  await capture(template, 'template-detail')
  await page.keyboard.press('Escape')
  await main.getByRole('button', { name: 'Import PPTX Template' }).click()
  await capture(
    page.getByRole('dialog', { name: 'Import 16:9 PPTX Master Template' }),
    'template-import'
  )
  await page.keyboard.press('Escape')

  await nav.getByRole('button', { name: 'Knowledge Base', exact: true }).click()
  const manage = main.getByRole('button', { name: 'Manage →' }).first()
  await expect(manage).toBeVisible()
  await capture(main, 'knowledge')
  await manage.click()
  for (const [label, name] of [
    ['Documents', 'documents'],
    ['Chunk Inspector', 'chunks'],
    ['Index & Recall', 'retrieval'],
  ] as const) {
    const tab = main.getByRole('button', { name: label, exact: true })
    await tab.click()
    await expect(tab).toHaveAttribute('aria-pressed', 'true')
    if (name === 'chunks') {
      await expect(main.getByText(/ARR 同比增长 142%/)).toBeVisible()
    } else if (name === 'retrieval') {
      await expect(main.getByText('Generation #3', { exact: true })).toBeVisible()
    }
    await capture(main, `knowledge-${name}`)
  }
  await main.getByPlaceholder('Enter a factual question or metric query…').fill('Q4 ARR')
  await main.getByRole('button', { name: 'Test Recall' }).click()
  await expect(main.getByText(/企业级订阅 ARR 同比增长 142%/)).toBeVisible()
  await capture(main, 'knowledge-retrieval-results')

  await nav.getByRole('button', { name: 'Tasks & Schedules', exact: true }).click()
  await expect(main.getByText('正在合成第 4/10 页图表排版')).toBeVisible()
  await capture(main, 'tasks')
  await main.getByRole('button', { name: 'Schedules', exact: true }).click()
  await expect(main.getByRole('button', { name: 'New Schedule' })).toBeVisible()
  await capture(main, 'schedules')
  await nav.getByRole('button', { name: 'Exports', exact: true }).click()
  await expect(main.getByText('2026-AI-Strategy-Roadmap.pptx')).toBeVisible()
  await capture(main, 'downloads')

  await page.keyboard.press('Control+k')
  await capture(page.getByRole('dialog', { name: 'Command Palette' }), 'commands')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+,')
  const settings = page.getByRole('dialog', { name: 'Studio Settings & AI Engine' })
  for (const [label, name, content] of [
    ['Model Providers', 'providers', '薄荷聚合 API'],
    ['Default Models', 'defaults', '幻灯片创作与改稿 Agent'],
    ['Call Activity', 'activity', 'AI Call Activity & Latency'],
    ['Quotas & Policy', 'policy', 'Brave Search API'],
    ['Preferences', 'profile', 'Porcelain Aurora Light'],
    ['Teams & Members', 'members', '周沐白（视觉设计师）'],
    ['Platform Users', 'users', '周沐白（视觉设计师）'],
    ['Roles & RBAC', 'roles', 'Navigation menus'],
    ['Runtime & Queues', 'runtime', 'ppt-authoring'],
  ] as const) {
    await settings.getByRole('button', { name: label, exact: true }).click()
    await expect(settings.getByText(content, { exact: true }).first()).toBeVisible()
    await capture(settings, `settings-${name}`)
    if (name === 'providers') {
      await settings.getByRole('button', { name: 'Fetch Catalog' }).click()
      const catalog = page.getByRole('dialog', { name: /Remote Model Directory/ })
      await expect(catalog.getByText('68 models', { exact: true })).toBeVisible()
      await capture(catalog, 'remote-catalog')
      await catalog.getByRole('button', { name: 'Close', exact: true }).first().click()
    }
  }
})

test('导入本地 PPTX 自动升级为云端文稿并支持 AI 提案精修画布，返回主页与浏览器后退均无残留', async ({
  page,
}) => {
  const pageErrors: string[] = []
  page.on('pageerror', (err) => pageErrors.push(err.message))

  await installWorkflowFixtures(page)
  await page.setViewportSize({ width: 1440, height: 920 })
  await page.goto('/#/home')

  await expect(page.getByRole('heading', { name: '今天想和大家分享什么？' })).toBeVisible()

  // 使用 pptxgenjs 动态构建一份包含 2 页标题、图形与要点的真实本地 PPTX 文件
  const pptx = new PptxGenJS()
  pptx.layout = 'LAYOUT_16x9'
  const slide1 = pptx.addSlide()
  slide1.background = { color: 'F8FAFC' }
  slide1.addText('人工智能原生产品战略全景', {
    x: 0.8,
    y: 1.4,
    w: 8.4,
    h: 0.9,
    fontSize: 32,
    bold: true,
    color: '0F172A',
  })
  slide1.addText('2026 核心模型路由 · 混合检索与原生幻灯片精修', {
    x: 0.8,
    y: 2.5,
    w: 8.0,
    h: 0.6,
    fontSize: 16,
    color: '0D9488',
  })
  const slide2 = pptx.addSlide()
  slide2.background = { color: 'FFFFFF' }
  slide2.addText('第二页：关键业务指标与落地路线图', {
    x: 0.8,
    y: 0.8,
    w: 8.4,
    h: 0.7,
    fontSize: 24,
    bold: true,
    color: '0F172A',
  })
  const rawBuffer = (await pptx.write({ outputType: 'nodebuffer' })) as Buffer

  // 触发导入本地 PPTX
  const fileInput = page.locator('input[type="file"][accept=".pptx"]')
  await fileInput.setInputFiles({
    name: '人工智能.pptx',
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    buffer: rawBuffer,
  })

  // 验证全屏编辑器挂载、自动静默升级为云端文稿（云端同步 · v0），且 AI 协作台立即可用
  await expect(page.getByRole('button', { name: '返回主页' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'AI 协作台' })).toBeVisible()
  await expect(page.getByText('云端同步 · v0')).toBeVisible({ timeout: 10000 })
  await expect(page.getByRole('complementary', { name: '主导航栏' })).toHaveCount(0)
  await expect(page.getByRole('region', { name: '幻灯片编辑画布' })).toBeVisible()
  await expect(page.locator('.pptist-editor .viewport-wrapper')).toBeVisible()
  await expect(page.getByText('人工智能原生产品战略全景').first()).toBeVisible()
  await expect(page.getByText('第二页：关键业务指标与落地路线图').first()).toBeVisible()

  // 切换至版式属性验证 PPTist 原生检查器挂载正常，再切回 AI 协作台执行针对第 1 页的 AI 修改
  await page.getByRole('button', { name: '版式属性', exact: true }).first().click()
  await expect(page.locator('#studio-pptist-inspector')).toContainText(/选择一个对象|背景填充/)
  await page.getByRole('button', { name: 'AI 协作台', exact: true }).click()

  await page.getByRole('button', { name: '当前第 1 页' }).click()
  await page
    .getByRole('textbox', { name: '给助手发消息' })
    .fill('请将第一页主标题精修为战略发布口径')
  await page.getByRole('button', { name: '发送消息' }).click()

  // 验证 AI 回复与提案卡片出现，点击「应用修改到画布」前必须确认手动修改
  await expect(
    page.getByText('AI 已将第 1 页标题精修为战略发布口径', { exact: true })
  ).toBeVisible()
  const edits: ManualDocumentOperationInput[] = []
  let applied = 0
  await page.route('**/decks/*/operations', (route) => {
    edits.push(route.request().postDataJSON())
    if (edits.length === 1)
      return route.fulfill(
        protocolResponse({
          status: 503,
          json: { code: 'UNAVAILABLE', message: '暂时无法保存备注' },
        })
      )
    return route.fallback()
  })
  await page.route('**/document-operations/*', (route) =>
    route.fulfill(protocolResponse({ status: 404, json: { code: 'NOT_FOUND', message: '无回执' } }))
  )
  await page.route('**/proposal/applications', (route) => {
    applied++
    return route.fallback()
  })
  const preview = page.getByRole('button', { name: '预览修改', exact: true })
  const dialog = page.getByRole('dialog', { name: '预览修改' })
  const revised = '2026 人工智能原生产品战略全景（AI 精修版）'
  const confirm = dialog.getByRole('button', { name: /应用全部修改/ })
  mkdirSync(screenDir, { recursive: true })
  await page.screenshot({ path: resolve(screenDir, 'proposal-entry.png') })
  for (const [width, height] of [
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
    [1440, 800],
  ]) {
    await page.setViewportSize({ width, height })
    await preview.focus()
    await page.keyboard.press('Enter')
    await expect(dialog).toBeVisible()
    await expect(dialog.locator('.proposal-slide')).toContainText(revised)
    await expect(confirm).toBeEnabled()
    await expect(confirm).toBeInViewport()
    await dialog.evaluate((el) =>
      Promise.all(el.getAnimations().map((animation) => animation.finished))
    )
    await page.screenshot({ path: resolve(screenDir, 'proposal-' + width + 'x' + height + '.png') })
    await dialog.getByRole('button', { name: '修改前' }).click()
    await expect(dialog.locator('.proposal-slide')).toContainText('人工智能原生产品战略全景')
    await expect(dialog.locator('.proposal-slide')).not.toContainText(revised)
    await dialog.getByRole('button', { name: '下一页' }).click()
    await expect(dialog.getByRole('combobox')).toHaveValue('1')
    await expect(confirm).toBeEnabled()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(preview).toBeFocused()
    expect(applied).toBe(0)
    await expect(page.locator('.pptist-editor')).not.toContainText(revised)
  }
  await page.setViewportSize({ width: 1440, height: 920 })
  const remark = page.locator('.center-bottom .ProseMirror[contenteditable="true"]')
  await remark.fill('手动修改的备注')
  const apply = page.getByRole('button', { name: '应用修改到画布' })
  await apply.click()
  await expect(page.getByText('暂时无法保存备注').first()).toBeVisible()
  expect(applied).toBe(0)
  await expect(remark).toContainText('手动修改的备注')
  await page.reload()
  await expect(remark).toContainText('手动修改的备注')
  await preview.click()
  await expect(confirm).toBeEnabled()
  // 预览后画面变动，须先核对新的候选，不能直接应用旧预览。
  await page.route(
    '**/messages/*/proposal',
    (route) =>
      route.fallback({ headers: { ...route.request().headers(), 'x-test-new-preview': 'yes' } }),
    { times: 1 }
  )
  await confirm.click()
  await expect(page.getByText('修改内容已变化，请重新预览后再应用。')).toBeVisible()
  expect(applied).toBe(0)
  await preview.click()
  await expect(confirm).toBeEnabled()
  await expect(dialog.getByText('演讲者备注')).toBeVisible()
  const application = page.waitForRequest((req) => req.url().endsWith('/proposal/applications'))
  await confirm.click()
  expect((await application).postDataJSON().candidateSha256).toEqual('d'.repeat(64))
  await expect(page.getByText('云端同步 · v2')).toBeVisible()
  await expect(preview).toHaveCount(0)
  await expect(page.getByText(/请预览后应用/)).toHaveCount(0)
  await expect(page.getByText(/已应用 · AI 已将/)).toBeVisible()
  await page.getByRole('button', { name: '预览当前文稿' }).click()
  const saved = page.getByRole('dialog', { name: '当前文稿预览' })
  await expect(saved.locator('.proposal-slide')).toContainText(revised)
  await expect(saved.getByRole('button', { name: /应用全部修改/ })).toHaveCount(0)
  await saved.evaluate((el) =>
    Promise.all(el.getAnimations().map((animation) => animation.finished))
  )
  await page.screenshot({ path: resolve(screenDir, 'proposal-applied.png') })
  await saved.getByRole('button', { name: '关闭预览' }).click()
  expect(edits).toHaveLength(2)
  expect(edits[0]).toEqual(edits[1])
  expect(applied).toBe(1)
  await expect(remark).toContainText('手动修改的备注')
  await expect(page.getByText('2026 人工智能原生产品战略全景（AI 精修版）').first()).toBeVisible()

  mkdirSync(screenDir, { recursive: true })
  await page.waitForTimeout(350)
  await page.screenshot({ path: resolve(screenDir, '21-local-pptx-imported-canvas.png') })

  // 拖动后立即发消息，覆盖本地页序已经变化而工作区快照仍是旧页序的窗口。
  const thumbnails = page.locator('.thumbnail-container')
  const secondId = await thumbnails.nth(1).getAttribute('data-slide-id')
  await thumbnails.nth(1).dragTo(thumbnails.first(), { targetPosition: { x: 40, y: 5 } })
  await expect(thumbnails.first()).toHaveAttribute('data-slide-id', secondId!)
  await thumbnails.first().locator('.thumbnail-item').click()
  const currentPage = page.getByRole('button', { name: '当前第 1 页' })
  if (!(await currentPage.isVisible()))
    await page.getByRole('button', { name: 'AI 协作台', exact: true }).click()
  await currentPage.click()
  const sent = page.waitForRequest(
    (request) => request.method() === 'POST' && request.url().endsWith('/messages')
  )
  await page.getByRole('textbox', { name: '给助手发消息' }).fill('请检查这页的关键业务指标')
  await page.getByRole('button', { name: '发送消息' }).click()
  expect((await sent).postDataJSON().target).toEqual({ scope: 'page', pageIds: [secondId] })
  await expect(page.getByRole('textbox', { name: '给助手发消息' })).toHaveValue('')

  // 1) 点击顶栏「返回主页」：立即卸载全屏画布并回到创作主页
  await page.getByRole('button', { name: '返回主页' }).click()
  await expect(page.getByRole('heading', { name: '今天想和大家分享什么？' })).toBeVisible()
  await expect(page.getByRole('complementary', { name: '主导航栏' })).toBeVisible()
  await expect(page.getByText('云端同步 · v2')).toHaveCount(0)

  // 2) 浏览器「后退」与「前进」路由恢复均无报错或空白残留
  await page.goBack()
  await expect(page.locator('.pptist-editor .viewport-wrapper')).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('heading', { name: '今天想和大家分享什么？' })).toBeVisible()

  expect(pageErrors).toEqual([])
})

test('团队工作空间下导入 PPTX 母版与上传 Markdown 知识库原件严格通过 OpenAPI 与作用域契约校验', async ({
  page,
}) => {
  const teamWsId = '00000000-0000-4000-8000-000000000011'
  const pageErrors: string[] = []
  page.on('pageerror', (err) => pageErrors.push(err.message))

  await installWorkflowFixtures(page, { teamWorkspaceId: teamWsId })
  await page.setViewportSize({ width: 1440, height: 940 })
  await page.goto('/#/templates')

  // 切换左侧全局空间归属至团队空间「11」
  await page.getByRole('button', { name: '切换工作空间' }).click()
  await page.getByRole('menuitem', { name: /11/ }).click()

  // 构建真实 PPTX 母版文件并在团队空间下导入（验证 visibility: 'workspace' + workspaceId + verifying 轮询）
  const tplPptx = new PptxGenJS()
  tplPptx.layout = 'LAYOUT_16x9'
  const s = tplPptx.addSlide()
  s.addText('集团战略母版封面', { x: 1, y: 1.5, w: 8, h: 1, fontSize: 28 })
  const tplBuffer = (await tplPptx.write({ outputType: 'nodebuffer' })) as Buffer

  await page.getByRole('button', { name: '导入 PPTX 母版' }).click()
  const importDialog = page.getByRole('dialog', { name: '导入 16:9 PPTX 版式母版' })
  await expect(importDialog).toBeVisible()
  await importDialog.locator('input[type="file"][accept=".pptx"]').setInputFiles({
    name: '团队战略母版-2026.pptx',
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    buffer: tplBuffer,
  })
  await importDialog.getByRole('button', { name: '上传并解析' }).click()

  await expect(importDialog).toHaveCount(0)
  await expect(page.getByText('团队战略母版-2026').first()).toBeVisible()

  // 导航至知识库，进入文档工作台，上传浏览器空 MIME 的 .md 文档（验证 resolveSourceMime -> text/markdown 及团队作用域对齐）
  await page.getByRole('button', { name: '知识库' }).click()
  await page.getByRole('button', { name: '管理文档 →' }).first().click()

  const mdInput = page.locator('input[type="file"][accept*=".md"]')
  await mdInput.setInputFiles({
    name: '2026-架构治理规范.md',
    mimeType: '',
    buffer: Buffer.from('# 2026 架构治理规范\n\n- 前后端契约 100% 对齐。\n', 'utf8'),
  })

  await expect(page.getByText('2026-架构治理规范', { exact: true })).toBeVisible()
  expect(pageErrors).toEqual([])
})

test('会话恢复后仅打开当前账号的本地草稿', async ({ page }) => {
  await installWorkflowFixtures(page)
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '今天想和大家分享什么？' })).toBeVisible()
  const draft = {
    title: '登录用户草稿',
    document: blankLocalPptistDocument('登录用户草稿'),
    ownerId: draftIds.deck,
    savedAt: Date.now(),
  }
  await page.evaluate((draft) => {
    sessionStorage.setItem('aippt.local-canvas.v1', JSON.stringify(draft))
    history.replaceState(null, '', '#/editor?local=1')
  }, draft)
  await page.reload()
  await expect(page.getByText('登录用户草稿').first()).toBeVisible()
  await page.evaluate(
    (draft) =>
      sessionStorage.setItem(
        'aippt.local-canvas.v1',
        JSON.stringify({ ...draft, ownerId: 'other' })
      ),
    draft
  )
  await page.reload()
  await expect(page.getByRole('heading', { name: '今天想和大家分享什么？' })).toBeVisible()
  await expect(page.getByText('登录用户草稿')).toHaveCount(0)
})

test('加载失败不挂载空白画布，键盘重试后显示原文，缺少导出权限时禁用发布', async ({
  page,
}, info) => {
  await installWorkflowFixtures(page)
  const { workspace } = browserExportFixture()
  workspace.activeTaskIds = []
  let failed = true
  await page.route('**/decks/*/workspace', (route) =>
    route.fulfill(
      protocolResponse(
        failed
          ? { status: 503, json: { code: 'UNAVAILABLE', message: '读取云端文稿失败，请重试。' } }
          : { json: workspace }
      )
    )
  )
  await page.goto('/#/editor?deck=' + workspace.deck.id)
  const retry = page.getByRole('button', { name: '重新加载' })
  await expect(retry).toBeVisible()
  await expect(page.locator('.cloud-pptist .pptist-editor')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '保存快照' })).toHaveCount(0)
  await retry.focus()
  for (const [width, height] of [
    [1440, 800],
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
  ]) {
    await page.setViewportSize({ width, height })
    await expect(retry).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`load-retry-${width}-${height}.png`) })
  }
  failed = false
  await retry.press('Enter')
  await expect(page.getByText('固定版本中文标题').first()).toBeVisible()
  await expect(page.getByRole('button', { name: '导出 PPTX' })).toBeDisabled()
})

test('发送失败后可以用键盘恢复原文，新草稿保持不变', async ({ page }, info) => {
  await installWorkflowFixtures(page)
  const { workspace } = browserExportFixture()
  workspace.activeTaskIds = []
  await page.route('**/decks/*/workspace', (route) =>
    route.fulfill(protocolResponse({ json: workspace }))
  )
  let finish!: () => void
  const hold = new Promise<void>((resolve) => {
    finish = resolve
  })
  await page.route('**/decks/*/messages*', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    await hold
    return route.fulfill(
      protocolResponse({
        status: 422,
        json: { code: 'VALIDATION_FAILED', message: '请调整上条消息再试' },
      })
    )
  })
  await page.goto('/#/editor?deck=' + workspace.deck.id)
  const composer = page.getByRole('textbox', { name: '给助手发消息' })
  const first = '请核对本页的预算数据'
  const next = '下一条草稿：梳理时间表'
  await composer.fill(first)
  const sent = page.waitForRequest(
    (request) => request.method() === 'POST' && request.url().endsWith('/messages')
  )
  await page.getByRole('button', { name: '发送消息' }).click()
  await sent
  await composer.fill(next)
  finish()
  await expect(page.getByText('请调整上条消息再试')).toBeVisible()
  const restore = page.getByRole('button', { name: '恢复到输入框' })
  await expect(restore).toBeDisabled()
  await expect(composer).toHaveValue(next)
  await composer.fill('')
  for (const [width, height] of [
    [1440, 800],
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
  ]) {
    await page.setViewportSize({ width, height })
    await expect(restore).toBeInViewport()
    await page.screenshot({ path: info.outputPath(`restore-message-${width}-${height}.png`) })
  }
  await restore.press('Enter')
  await expect(composer).toHaveValue(first)
  await expect(composer).toBeFocused()
})

test('暂存空间不足时不发送消息，仍可从当前页面恢复原文', async ({ page }) => {
  await installWorkflowFixtures(page)
  const { workspace } = browserExportFixture()
  workspace.activeTaskIds = []
  await page.route('**/decks/*/workspace', (route) =>
    route.fulfill(protocolResponse({ json: workspace }))
  )
  let posts = 0
  await page.route('**/decks/*/messages*', (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    posts++
    return route.abort()
  })
  await page.goto('/#/editor?deck=' + workspace.deck.id)
  const composer = page.getByRole('textbox', { name: '给助手发消息' })
  const text = '请保留本页备注并补充总结'
  await composer.fill(text)
  await page.evaluate(() => {
    const save = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (this === sessionStorage && key.includes('aippt:conversation:'))
        throw new DOMException('空间不足', 'QuotaExceededError')
      save.call(this, key, value)
    }
  })
  await composer.press('Enter')
  await expect(page.getByText(/浏览器暂存失败，消息未发送/)).toBeVisible()
  await expect(page.getByRole('button', { name: '重新核对' })).toHaveCount(0)
  await page.getByRole('button', { name: '恢复到输入框' }).press('Enter')
  await expect(composer).toHaveValue(text)
  await expect(composer).toBeFocused()
  expect(posts).toBe(0)
})

test('发送前读取工作区失败，刷新后仍可找回原文且不会自动发送', async ({ page }) => {
  await installWorkflowFixtures(page)
  const { workspace } = browserExportFixture()
  workspace.activeTaskIds = []
  let failRead = false
  let posts = 0
  await page.route('**/api/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/workspace'))
      return route.fulfill(
        protocolResponse(
          failRead
            ? { status: 503, json: { code: 'UNAVAILABLE', message: '读取文稿基准失败' } }
            : { json: workspace }
        )
      )
    if (path.endsWith('/messages') && route.request().method() === 'POST') {
      posts++
      return route.abort()
    }
    if (path.endsWith('/messages') || path.endsWith('/proposals'))
      return route.fulfill(
        protocolResponse({
          json: { items: [], nextCursor: null, totalCount: 0, snapshotAt: draftNow },
        })
      )
    return route.fallback()
  })
  await page.goto('/#/editor?deck=' + workspace.deck.id)
  const composer = page.getByRole('textbox', { name: '给助手发消息' })
  const text = '请给这一页补充演讲备注'
  await composer.fill(text)
  failRead = true
  await composer.press('Enter')
  await expect(page.getByText('读取文稿基准失败')).toBeVisible()
  failRead = false
  await page.reload()
  const restore = page.getByRole('button', { name: '恢复到输入框' })
  await expect(restore).toBeEnabled()
  await expect(composer).toHaveValue('')
  await restore.click()
  await expect(composer).toHaveValue(text)
  await expect(restore).toHaveCount(0)
  expect(posts).toBe(0)
})

test('确认方案后首份设计尚未生成时同步写锁，任务结束后恢复编辑', async ({ page }) => {
  await installWorkflowFixtures(page)
  const { workspace } = browserExportFixture()
  const { task } = draftFixture()
  let phase: 'confirmed' | 'locked' | 'done' = 'confirmed'
  let reads = 0
  await page.route('**/api/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname
    const send = (json: unknown, status = 200) => route.fulfill(protocolResponse({ json, status }))
    if (path.endsWith('/workspace')) {
      reads++
      workspace.writeControl.mode = phase === 'locked' ? 'generating' : 'editable'
      workspace.writeControl.generationTaskId = phase === 'locked' ? task.id : null
      return send(workspace)
    }
    if (path.endsWith('/tasks/' + task.id))
      return send({
        ...task,
        state: phase === 'done' ? 'cancelled' : 'running',
        waitReason: null,
        allowedActions: phase === 'done' ? [] : ['cancel'],
        eventCursor: phase,
        progress: { ...task.progress, phase: 'slide_generation', pageProgress: null },
      } satisfies Task)
    if (path.endsWith('/messages') || path.endsWith('/proposals'))
      return send({ items: [], nextCursor: null, totalCount: 0, snapshotAt: draftNow })
    if (path.includes('/page-draft'))
      return send({ code: 'PAGE_DRAFT_NOT_FOUND', message: '尚无页面草稿' }, 404)
    return route.fallback()
  })
  await page.goto('/#/editor?deck=' + workspace.deck.id)
  const canvas = page.locator('.cloud-pptist:has(.pptist-editor)')
  await expect(canvas).toBeVisible()
  await expect.poll(() => reads).toBeGreaterThanOrEqual(2)
  await expect(canvas).toHaveJSProperty('inert', false)
  phase = 'locked'
  await expect(canvas).toHaveJSProperty('inert', true, { timeout: 10000 })
  phase = 'done'
  await expect(canvas).toHaveJSProperty('inert', false, { timeout: 10000 })
})

test('恢复历史版本时重置已编辑的简报、大纲和保存基准', async ({ page }, info) => {
  await installWorkflowFixtures(page)
  const { workspace, version } = browserExportFixture()
  const deckId = workspace.deck.id
  const taskId = '00000000-0000-4000-8000-000000000908'
  workspace.activeTaskIds = []
  workspace.writeControl.mode = 'editable'
  workspace.writeControl.generationTaskId = null
  workspace.brief = { deckId, revision: 5, planVersion: 1, content: version.snapshot.brief }
  workspace.outline = { deckId, revision: 8, planVersion: 1, content: version.snapshot.outline }
  const writes: string[] = []
  await page.route('**/api/v1/**', (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    const send = (json: unknown, status = 200) => route.fulfill(protocolResponse({ json, status }))
    if (path.endsWith('/workspace')) return send(workspace)
    if (path.endsWith('/decks/' + deckId))
      return route.fulfill(protocolResponse({ json: workspace.deck, headers: { ETag: '"1"' } }))
    if (path.endsWith('/versions'))
      return send({ items: [version], totalCount: 1, nextCursor: null, snapshotAt: draftNow })
    if (path.endsWith('/version-restorations')) {
      workspace.brief!.revision++
      workspace.outline!.revision++
      workspace.documentModel.contentRevision++
      return send(
        {
          requestId: taskId,
          resourceId: deckId,
          taskId,
          statusUrl: '/api/v1/tasks/' + taskId,
          resourceUrl: '/api/v1/decks/' + deckId,
        },
        202
      )
    }
    if (path.endsWith('/brief') || path.endsWith('/outline')) {
      if (request.method() !== 'PUT')
        return send(path.endsWith('/brief') ? workspace.brief : workspace.outline)
      writes.push(request.headers()['if-match'])
      return send({ code: 'PRECONDITION_FAILED', message: '计划已变化' }, 412)
    }
    return route.fallback()
  })
  await page.goto('/#/editor?deck=' + deckId)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('创作计划').click()
  const topic = page.getByRole('textbox', { name: '核心主题' })
  const title = page.getByPlaceholder('本页核心标题…')
  await topic.fill('恢复前的临时主题')
  await title.fill('恢复前的临时大纲')
  await button('历史版本').click()
  await button('恢复此版').click()
  await expect(page.getByText(/已恢复至 v/)).toBeVisible()
  await button('创作计划').click()
  await expect(topic).toHaveValue(version.snapshot.brief.topic)
  await expect(title).toHaveValue(version.snapshot.outline.pages[0].title)
  await topic.fill('恢复后修改的主题')
  await button('保存目标').click()
  await expect(page.getByText(/云端计划已更新/)).toBeVisible()
  await expect(topic).toHaveValue('恢复后修改的主题')
  await button('保存大纲').click()
  await expect.poll(() => writes).toEqual(['"6"', '"9"'])
  for (const [width, height] of [
    [1440, 800],
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
  ]) {
    await page.setViewportSize({ width, height })
    await expect(topic).toBeInViewport()
    await page.screenshot({ path: info.outputPath(`restored-plan-${width}-${height}.png`) })
  }
})

test('任务刷新遇到图片 404 时保留画布，文稿 404 时关闭画布', async ({ page }) => {
  await installWorkflowFixtures(page)
  const { workspace } = browserExportFixture()
  const { task } = draftFixture()
  const original = structuredClone(workspace)
  workspace.writeControl.mode = 'editable'
  workspace.writeControl.generationTaskId = null
  const assetId = draftIds.step
  const document = workspace.documentModel
  document.contentRevision++
  document.pages[0].background = { kind: 'image', assetId, fit: 'cover' }
  document.resourceManifest.push({
    assetId,
    sha256: 'a'.repeat(64),
    byteLength: 1,
    mediaType: 'image/png',
    role: 'image',
    licenseStatus: 'confirmed',
  })
  expect(publicValidator.check('WorkspaceSnapshot', workspace)).toEqual([])
  let phase = 0
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    const send = (json: unknown, status = 200) => route.fulfill(protocolResponse({ json, status }))
    if (path.endsWith('/messages') || path.endsWith('/proposals'))
      return send({ items: [], nextCursor: null, totalCount: 0, snapshotAt: draftNow })
    if (path.endsWith('/workspace'))
      return phase === 2
        ? send({ code: 'NOT_FOUND', message: '文稿不可访问' }, 404)
        : send(phase === 1 ? workspace : original)
    if (path.endsWith('/assets/' + assetId + '/download'))
      return send({ code: 'NOT_FOUND', message: '图片已不可访问' }, 404)
    if (path.endsWith('/tasks/' + task.id))
      return send({
        ...task,
        eventCursor: 'workspace-' + phase,
        state: phase ? 'succeeded' : 'running',
        waitReason: null,
        allowedActions: phase ? [] : ['cancel'],
        progress: {
          ...task.progress,
          phase: phase ? 'slide_edit' : 'responding',
          pageProgress: null,
        },
      } satisfies Task)
    return route.fallback()
  })
  await page.goto('/#/editor?deck=' + workspace.deck.id)
  const canvas = page.locator('.cloud-pptist .pptist-editor')
  await expect(canvas).toBeVisible()
  await expect(page.getByRole('button', { name: '停止回复' })).toBeVisible()
  phase = 1
  await expect(page.getByText('图片已不可访问')).toBeVisible()
  await expect(canvas).toBeVisible()
  phase = 2
  await expect(page.getByText('文稿不可访问')).toBeVisible()
  await expect(canvas).toHaveCount(0)
})

test('云端导出以固定版本生成 PPTX，上传发布后凭票下载同一文件', async ({ page }) => {
  await installWorkflowFixtures(page, { canExport: true })
  const { workspace, version, accepted, run, upload } = browserExportFixture()
  workspace.activeTaskIds = []
  let bytes: Buffer | undefined
  let digest = ''
  const steps: string[] = []
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname.replace('/api/v1', '')
    const send = (json: unknown) => route.fulfill(protocolResponse({ json }))
    if (path.endsWith('/workspace')) return send(workspace)
    if (path === '/deck-versions/' + version.id) return send(version)
    if (path === '/decks/' + workspace.deck.id + '/exports') {
      expect(req.postDataJSON()).toEqual({ deckVersionId: version.id })
      steps.push('create')
      return send(accepted)
    }
    if (path === '/exports/' + run.id) return send(run)
    if (path === '/uploads') {
      const input = req.postDataJSON() as UploadInput
      expect(publicValidator.check('UploadInput', input)).toEqual([])
      expect(input.exportId).toBe(run.id)
      digest = input.sha256
      upload.parts = [
        {
          partNumber: 1,
          offsetBytes: 0,
          lengthBytes: input.sizeBytes,
          url: new URL('/part', page.url()).href,
        },
      ]
      return send(upload)
    }
    if (path === '/uploads/' + upload.id) return send(upload)
    if (path === '/uploads/' + upload.id + '/completion') {
      expect(createHash('sha256').update(bytes!).digest('hex')).toBe(digest)
      upload.status = 'ready'
      upload.assetId = upload.id
      upload.actualSha256 = digest
      return send({
        requestId: upload.id,
        resourceId: upload.id,
        taskId: upload.id,
        statusUrl: '/api/v1/tasks/' + upload.id,
        resourceUrl: '/api/v1/uploads/' + upload.id,
      })
    }
    if (path === '/exports/' + run.id + '/completion') {
      expect(req.postDataJSON()).toMatchObject({ fileSha256: digest, sourceSha256: version.sha256 })
      run.state = 'completed'
      run.phase = 'complete'
      run.manifest = { input: run.inputSnapshot!, finalAssetId: upload.id, finalSha256: digest }
      run.downloadEligible = true
      steps.push('published')
      return route.fulfill(
        protocolResponse({ status: 503, json: { code: 'UNAVAILABLE', message: '发布回执丢失' } })
      )
    }
    if (path === '/exports/' + run.id + '/download') {
      steps.push('ticket')
      return send({
        url: new URL('/published', page.url()).href,
        assetId: upload.id,
        sha256: digest,
        expiresAt: draftNow,
        filename: 'cloud.pptx',
        deckVersionId: version.id,
      })
    }
    return route.fallback()
  })
  await page.route('**/part', (route) => {
    steps.push('put')
    bytes = route.request().postDataBuffer()!
    expect(bytes.subarray(0, 2).toString()).toBe('PK')
    return route.fulfill({ headers: { etag: 'part-1' }, body: '' })
  })
  await page.route('**/published', (route) => route.fulfill({ body: bytes! }))
  await page.goto('/#/editor?deck=' + workspace.deck.id)
  await expect(page.getByText('固定版本中文标题').first()).toBeVisible()
  await page.getByRole('button', { name: '导出 PPTX' }).click()
  await expect(page.getByText('发布回执丢失')).toBeVisible()
  await page.reload()
  await expect(page.getByText('固定版本中文标题').first()).toBeVisible()
  const download = page.waitForEvent('download', { timeout: 15000 })
  await page.getByRole('button', { name: '导出 PPTX' }).click()
  expect((await download).suggestedFilename()).toBe('cloud.pptx')
  expect(steps).toEqual(['create', 'put', 'published', 'ticket'])
})

test('页面候选上传中断后可重试同一预览和上传请求', async ({ page }, info) => {
  const { workspace, task, envelope } = draftFixture()
  await installWorkflowFixtures(page)
  const keys: string[] = []
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname.replace('/api/v1', '')
    const send = (json: unknown) => route.fulfill(protocolResponse({ json }))
    if (path.endsWith('/workspace')) return send(workspace)
    if (path === '/tasks/' + task.id) return send(task)
    if (path.endsWith('/steps'))
      return send({
        items: [
          {
            id: draftIds.step,
            taskId: task.id,
            stepKey: 'execute',
            stepGeneration: 1,
            handlerVersion: 'agent-execute-v2',
            inputHash: envelope.draft.inputHash,
            state: 'waiting',
            waitReason: 'frontend_conversion',
            executionEpoch: 1,
            nextAttemptAt: null,
            checkpoint: null,
            artifactIds: [],
            operationId: null,
            invocationIds: [],
            error: null,
            updatedAt: draftNow,
            planVersion: 1,
          },
        ],
        nextCursor: null,
        totalCount: 1,
        snapshotAt: draftNow,
      })
    if (path.endsWith('/page-draft')) return send(envelope)
    if (path === '/uploads') {
      keys.push(req.headers()['idempotency-key']!)
      if (keys.length === 1)
        return route.fulfill(
          protocolResponse({
            status: 409,
            json: { code: 'AI_EXECUTION_REVOKED', message: '原任务正在重新排队' },
          })
        )
      if (keys.length === 2)
        return route.fulfill(
          protocolResponse({ status: 503, json: { code: 'BUSY', message: '暂时无法上传页面预览' } })
        )
    }
    if (path.endsWith('/page-candidates')) {
      expect(publicValidator.check('SubmitPageCandidate', req.postDataJSON())).toEqual([])
      envelope.receipt = {
        ...envelope.receipt,
        state: 'adopted',
        candidateId: draftIds.shape,
        candidateSha256: 'a'.repeat(64),
        operationId: draftIds.shape,
        contentRevision: 2,
        proposalMessageId: draftIds.shape,
      }
      expect(publicValidator.check('PageCandidateReceipt', envelope.receipt)).toEqual([])
      return send(envelope.receipt)
    }
    return route.fallback()
  })
  await page.goto('/#/editor?deck=' + workspace.deck.id)
  const retry = page.getByRole('button', { name: '重试提交' })
  await expect(page.getByRole('group', { name: '任务进度' })).toContainText('正在转换为可编辑页面')
  await expect(retry).toBeVisible({ timeout: 10000 })
  await page.screenshot({ path: info.outputPath('candidate-retry.png') })
  await retry.click()
  await expect(page.getByText('页面已自动写入演示画布')).toBeVisible({ timeout: 10000 })
  expect(keys).toHaveLength(3)
  expect(new Set(keys).size).toBe(1)
})
