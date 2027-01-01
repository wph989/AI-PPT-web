import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref, shallowRef } from 'vue'
import type { AgentChat } from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
import { useBackgroundChats } from './use-background-chats'
import { useChatLibrary } from './use-chat-library'

vi.mock('../identity/session', () => ({
  useSession: () => ({ me: { user: { id: 'owner' } }, activeScope: 'team' }),
}))

let scope: ReturnType<typeof effectScope>
const response = (data: unknown) => ({ data, etag: null })
const chat = (id: string): AgentChat => ({
  id,
  title: id,
  projectId: null,
  deckId: null,
  pinned: false,
  options: {},
  revision: 1,
  updatedAt: '2027-01-01T00:00:00Z',
  activeTaskIds: ['task-' + id],
})
const task = (id: string, state = 'running') => ({
  id: 'task-' + id,
  state,
  deckId: null,
  workspaceId: null,
  ownerId: 'owner',
  capability: 'agent.execute',
})
function setup(...ids: string[]) {
  const current = ref<string | null>(null)
  const chats = shallowRef<AgentChat[]>([])
  const library = scope.run(() =>
    useBackgroundChats(
      chats,
      () => current.value,
      () => 'owner',
      () => 'team'
    )
  )!
  chats.value = ids.map(chat)
  return { current, chats, ...library }
}
async function advance(ms = 5500) {
  await nextTick()
  await vi.advanceTimersByTimeAsync(ms)
}
beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('window', Object.assign(new EventTarget(), { setTimeout, clearTimeout }))
  vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }))
  vi.stubGlobal('navigator', { onLine: true })
  scope = effectScope()
})
afterEach(() => {
  scope.stop()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('只轮转后台任务，页面隐藏时暂停且恢复后继续核对个人持有的团队资源任务', async () => {
  const { current, states } = setup('a', 'b', 'c', 'd')
  current.value = 'd'
  const fetch = vi
    .spyOn(api, 'request')
    .mockImplementation((path) => Promise.resolve(response(task(path.slice(-1), 'paused'))))
  await advance()
  expect(fetch).toHaveBeenCalledTimes(2)
  expect([...states.keys()]).toEqual(['a', 'b'])
  Object.assign(document, { hidden: true })
  document.dispatchEvent(new Event('visibilitychange'))
  await advance(30000)
  expect(fetch).toHaveBeenCalledTimes(2)
  Object.assign(document, { hidden: false })
  document.dispatchEvent(new Event('visibilitychange'))
  await advance(1)
  expect(states.get('c')).toBe('paused')
  expect(
    fetch.mock.calls.every(
      ([path, options]) => options?.workspaceId === 'team' && path !== '/tasks/task-d'
    )
  ).toBe(true)
  current.value = 'c'
  await nextTick()
  expect(states.has('c')).toBe(false)
})
it('任务权限收回时只核对一次会话，恢复后关联的新任务仍能通知', async () => {
  const { chats, states } = setup('a')
  const fetch = vi
    .spyOn(api, 'request')
    .mockRejectedValueOnce(new ApiError(403, 'FORBIDDEN', '权限已收回', null))
    .mockResolvedValueOnce(response(chat('a')))
  await advance(30000)
  expect(fetch.mock.calls.map(([path]) => path)).toEqual(['/tasks/task-a', '/agent/chats/a'])
  expect(chats.value).toHaveLength(1)
  chats.value = [{ ...chat('a'), activeTaskIds: ['task-b'], revision: 2 }]
  fetch
    .mockResolvedValueOnce(response(task('b', 'failed')))
    .mockResolvedValueOnce(response({ ...chats.value[0], activeTaskIds: [] }))
  await advance()
  expect(states.get('a')).toBe('failed')
})
it('切换身份取消旧请求，迟到的元数据不污染新会话', async () => {
  const { chats, states, reset } = setup('a')
  let finish!: () => void
  const delayed = new Promise<void>((resolve) => {
    finish = resolve
  })
  const fetch = vi
    .spyOn(api, 'request')
    .mockResolvedValueOnce(response(task('a', 'succeeded')))
    .mockImplementationOnce(async () => {
      await delayed
      return response({ ...chat('a'), activeTaskIds: [] })
    })
  await advance()
  const signal = fetch.mock.calls[1]![1]!.signal!
  reset()
  chats.value = [chat('b')]
  expect(signal.aborted).toBe(true)
  finish()
  await advance(1)
  expect(states.size).toBe(0)
  expect(chats.value).toEqual([chat('b')])
})
it('任务已经结束时，较早发起的列表请求不能恢复运行指示或擦除完成状态', async () => {
  let finish!: () => void
  let delay = false
  const delayed = new Promise<void>((resolve) => {
    finish = resolve
  })
  vi.spyOn(api, 'request').mockImplementation(async (path) => {
    if (path.startsWith('/agent/chats?')) {
      if (delay) await delayed
      return response({ items: [chat('a')], nextCursor: null })
    }
    if (path === '/tasks/task-a') return response(task('a', 'succeeded'))
    if (path === '/agent/chats/a') return response({ ...chat('a'), activeTaskIds: [] })
    return response({ items: [] })
  })
  const library = scope.run(() =>
    useChatLibrary(
      () => null,
      () => null,
      vi.fn(),
      vi.fn()
    )
  )!
  await advance(1)
  delay = true
  const list = library.refresh()
  await advance()
  expect(library.activity.get('a')).toBe('done')
  finish()
  await list
  await nextTick()
  expect(library.chats.value[0]!.activeTaskIds).toEqual([])
  expect(library.activity.get('a')).toBe('done')
})
