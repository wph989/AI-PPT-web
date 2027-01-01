import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { api } from '../shared/api'
import { useConversationEvents } from './use-conversation-events'
import type { ConversationUpdate } from '../conversations/stream'

vi.mock('../shared/runtime-protocol', () => ({ clientRuntime: { state: { blocked: false } } }))
vi.mock('../shared/api', () => ({ api: { eventStream: vi.fn() } }))

const taskId = crypto.randomUUID()
const chatId = crypto.randomUUID()
const workspace = crypto.randomUUID()
const messageId = crypto.randomUUID()
const details = {
  taskId,
  chatId,
  deckId: null,
  createdAt: '2026-12-17T09:26:00.000Z',
  proposal: null,
}
const text = {
  id: messageId,
  role: 'assistant',
  content: '周一📆',
  metadata: { pagecraft: { ...details, streaming: true } },
}
const snapshot = { type: 'MESSAGES_SNAPSHOT', messages: [text] }
const notice = {
  type: 'STATE_SNAPSHOT',
  snapshot: { resourceId: taskId, revision: 1, kind: 'resource.changed' },
}
const start = { type: 'TEXT_MESSAGE_START', messageId, role: 'assistant' }
const end = {
  type: 'TEXT_MESSAGE_END',
  messageId,
  metadata: { pagecraft: { ...details, streaming: false } },
}

function response(events: object[]) {
  // 特意在中文和 emoji 的字节中间分块，验证 SDK 按流解码后只追加一次。
  const bytes = new TextEncoder().encode(
    events.map((item) => 'data: ' + JSON.stringify(item) + '\n\n').join('')
  )
  return new Response(
    new ReadableStream({
      start(controller) {
        for (let i = 0; i < bytes.length; i += 11) controller.enqueue(bytes.slice(i, i + 11))
        controller.close()
      },
    }),
    { headers: { 'content-type': 'text/event-stream; charset=utf-8' } }
  )
}

function setup() {
  const refresh = vi.fn()
  const apply = vi.fn<(update: ConversationUpdate) => boolean>(() => true)
  const events = useConversationEvents(
    () => true,
    refresh,
    apply,
    () => workspace
  )
  return { ...events, refresh, apply }
}
const fetchStream = vi.mocked(api.eventStream)
const opened = (runId: string) => ({
  type: 'RUN_STARTED',
  protocolVersion: '1.0',
  threadId: taskId,
  runId,
})
function serve(...events: object[]) {
  fetchStream.mockImplementationOnce((_, __, { idempotencyKey }) =>
    Promise.resolve(
      response([
        opened(idempotencyKey!),
        ...events,
        {
          type: 'RUN_FINISHED',
          threadId: taskId,
          runId: idempotencyKey,
          outcome: { type: 'success' },
        },
      ])
    )
  )
}

beforeEach(() => {
  fetchStream.mockReset()
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

test('真实 HttpAgent 从已有正文续收，合并分块、完成状态和工具活动，不逐字刷新历史', async () => {
  const { connect, refresh, apply, interrupted } = setup()
  const activity = {
    type: 'ACTIVITY_SNAPSHOT',
    messageId: crypto.randomUUID(),
    activityType: 'tool',
    replace: true,
    content: {
      ...details,
      text: '计算完成',
      activity: { tool: 'calculate', label: '计算', status: 'completed' },
    },
  }
  serve(
    snapshot,
    start,
    notice,
    { type: 'TEXT_MESSAGE_CONTENT', messageId, delta: '上午' },
    notice,
    { type: 'TEXT_MESSAGE_CONTENT', messageId, delta: '十点' },
    notice,
    end,
    activity,
    notice
  )
  await connect(taskId)
  expect(fetchStream).toHaveBeenCalledTimes(1)
  const [path, init, options] = fetchStream.mock.calls[0]!
  expect(path).toBe('/tasks/' + taskId + '/events')
  expect(options.workspaceId).toBe(workspace)
  expect(JSON.parse(init.body as string)).toMatchObject({
    threadId: taskId,
    runId: options.idempotencyKey,
    messages: [],
    tools: [],
    context: [],
  })
  expect(apply.mock.calls.map(([event]) => event.messages[0]?.text)).toEqual([
    '周一📆',
    '周一📆上午',
    '周一📆上午十点',
    '周一📆上午十点',
  ])
  expect(apply.mock.calls.at(-1)?.[0].messages).toEqual([
    { id: messageId, ...details, role: 'assistant', text: '周一📆上午十点', streaming: false },
    { id: activity.messageId, role: 'system', ...activity.content },
  ])
  expect(interrupted.value.size).toBe(0)
  expect(refresh).toHaveBeenCalledTimes(3)
})
test('半截流由定时核对接手，在新订阅恢复完整快照后撤下提示', async () => {
  const { connect, interrupted, apply } = setup()
  const now = vi.spyOn(Date, 'now').mockReturnValue(10000)
  fetchStream.mockImplementationOnce((_, __, options) =>
    Promise.resolve(response([opened(options.idempotencyKey!), snapshot, start, notice]))
  )
  await connect(taskId)
  expect(interrupted.value.has(taskId)).toBe(true)
  await connect(taskId)
  expect(fetchStream).toHaveBeenCalledTimes(1)
  now.mockReturnValue(11500)
  serve(snapshot, start, notice, end, notice)
  await connect(taskId)
  expect(fetchStream).toHaveBeenCalledTimes(2)
  expect(fetchStream.mock.calls[0]![2].idempotencyKey).not.toBe(
    fetchStream.mock.calls[1]![2].idempotencyKey
  )
  expect(interrupted.value.size).toBe(0)
  expect(apply.mock.calls.at(-1)?.[0].messages).toHaveLength(1)
})

test('连接仍在但任务已有新进展时重订阅。等待首字且没有进展时保持原连接', async () => {
  const { connect, receiving, coversProgress, apply, interrupted } = setup()
  const clock = vi.spyOn(performance, 'now').mockReturnValue(1000)
  fetchStream.mockImplementationOnce(async (_, init, options) => {
    const first = response([opened(options.idempotencyKey!), snapshot, start, notice])
    const bytes = new Uint8Array(await first.arrayBuffer())
    return new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(bytes)
          init.signal?.addEventListener('abort', () => controller.close(), { once: true })
        },
      }),
      { headers: first.headers }
    )
  })
  const before = connect(taskId)
  await vi.waitFor(() => expect(apply).toHaveBeenCalledTimes(1))
  expect(coversProgress(taskId)).toBe(true)
  clock.mockReturnValue(13000)
  expect(receiving(taskId)).toBe(true)
  expect(fetchStream).toHaveBeenCalledTimes(1)
  serve(snapshot, start, notice, end, notice)
  expect(coversProgress(taskId)).toBe(false)
  await before
  expect(fetchStream.mock.calls[0]![1].signal?.aborted).toBe(true)
  await vi.waitFor(() => expect(apply).toHaveBeenCalledTimes(3))
  expect(interrupted.value.size).toBe(0)
})

test('连续拒绝连接时退避，离开会话清除提示并允许立即重进', async () => {
  const { connect, refresh, disconnect, interrupted } = setup()
  fetchStream.mockRejectedValue(new Error('offline'))
  const now = vi.spyOn(Date, 'now').mockReturnValue(10000)
  await connect(taskId)
  now.mockReturnValue(11500)
  await connect(taskId)
  now.mockReturnValue(13000)
  await connect(taskId)
  expect(fetchStream).toHaveBeenCalledTimes(2)
  expect(refresh).not.toHaveBeenCalled()
  expect(interrupted.value.has(taskId)).toBe(true)
  disconnect()
  expect(interrupted.value.size).toBe(0)
  await connect(taskId)
  expect(fetchStream).toHaveBeenCalledTimes(3)
})

test('取消已离开的订阅，保留其他任务，迟到的旧连接不得覆盖重新打开的会话', async () => {
  const { subscribe, connect, disconnect, apply, interrupted } = setup()
  const other = crypto.randomUUID()
  const releases: (() => void)[] = []
  fetchStream.mockImplementation(
    (_, __, options) =>
      new Promise((resolve) => {
        releases.push(() =>
          resolve(response([opened(options.idempotencyKey!), snapshot, start, notice, end, notice]))
        )
      })
  )
  const old = connect(taskId)
  subscribe([taskId, other])
  await vi.waitFor(() => expect(fetchStream).toHaveBeenCalledTimes(2))
  subscribe([other])
  expect(fetchStream.mock.calls[0]![1].signal?.aborted).toBe(true)
  expect(fetchStream.mock.calls[1]![1].signal?.aborted).toBe(false)
  serve(snapshot, start, notice, end, notice)
  await connect(taskId)
  disconnect()
  releases.forEach((release) => release())
  await old
  expect(apply).toHaveBeenCalledTimes(2)
  expect(interrupted.value.size).toBe(0)
})

test.each(['run', 'thread', 'scope', 'metadata', 'task', 'role', 'notice', 'baseline'])(
  '拒绝不属于本任务或结构异常的 %s 事件',
  async (fault) => {
    const { connect, apply, interrupted } = setup()
    fetchStream.mockImplementationOnce((_, __, options) => {
      const first = opened(options.idempotencyKey!)
      const item = structuredClone(text)
      const state = structuredClone(notice)
      if (fault === 'run') first.runId = crypto.randomUUID()
      if (fault === 'thread') first.threadId = crypto.randomUUID()
      if (fault === 'scope') state.snapshot.resourceId = crypto.randomUUID()
      if (fault === 'metadata') item.metadata.pagecraft.createdAt = 'x'
      if (fault === 'task') item.metadata.pagecraft.taskId = crypto.randomUUID()
      if (fault === 'role') item.role = 'system'
      if (fault === 'notice') state.snapshot.kind = 'stream.reset'
      return Promise.resolve(
        response([
          first,
          ...(fault === 'baseline' ? [] : [{ ...snapshot, messages: [item] }]),
          state,
        ])
      )
    })
    await connect(taskId)
    expect(apply).not.toHaveBeenCalled()
    expect(interrupted.value.has(taskId)).toBe(true)
  }
)
test('任务自身失败按终态核对，避免被误报为断线', async () => {
  const { connect, refresh, interrupted } = setup()
  fetchStream.mockImplementationOnce((_, __, options) =>
    Promise.resolve(
      response([
        opened(options.idempotencyKey!),
        { ...snapshot, messages: [] },
        notice,
        { type: 'RUN_ERROR', code: 'TASK_FAILED', message: '读取任务。' },
      ])
    )
  )
  await connect(taskId)
  expect(refresh).toHaveBeenCalled()
  expect(interrupted.value.size).toBe(0)
})
