import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { useConversationEvents } from './use-conversation-events'

vi.mock('../shared/runtime-protocol', () => ({
  clientRuntime: { state: { blocked: false } },
  eventSourceUrl: (path: string) => path,
}))

class FakeSource extends EventTarget {
  static readonly CONNECTING = 0

  static readonly OPEN = 1

  static readonly CLOSED = 2

  static instances: FakeSource[] = []

  readyState = FakeSource.CONNECTING

  onopen: (() => void) | null = null

  onerror: (() => void) | null = null

  constructor(readonly url: string) {
    super()
    FakeSource.instances.push(this)
  }

  close() {
    this.readyState = FakeSource.CLOSED
  }

  open() {
    this.readyState = FakeSource.OPEN
    this.onopen?.()
  }

  /** closed为true表示响应已结束或被拒绝，浏览器不会再自动重连。 */
  fail(closed: boolean) {
    this.readyState = closed ? FakeSource.CLOSED : FakeSource.CONNECTING
    this.onerror?.()
  }
}

function setup() {
  const refresh = vi.fn()
  const events = useConversationEvents(() => true, refresh)
  return { ...events, refresh, latest: () => FakeSource.instances.at(-1)! }
}

beforeEach(() => {
  FakeSource.instances = []
  vi.stubGlobal('EventSource', FakeSource)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

test('浏览器仍在自动重连时只补一次核对，不另建连接', () => {
  const { connect, interrupted, refresh, latest } = setup()
  connect('task-1')
  latest().open()
  latest().fail(false)
  expect(interrupted.value.has('task-1')).toBe(true)
  expect(refresh).toHaveBeenCalledTimes(1)
  connect('task-1')
  expect(FakeSource.instances).toHaveLength(1)
  latest().open()
  expect(interrupted.value.size).toBe(0)
})

test('连上过的连接被关闭后立即核对，并在下一次核对时重新订阅', () => {
  const { connect, interrupted, refresh, latest } = setup()
  connect('task-1')
  latest().open()
  latest().fail(true)
  expect(refresh).toHaveBeenCalledTimes(1)
  connect('task-1')
  expect(FakeSource.instances).toHaveLength(2)
  // 重新订阅期间保留中断提示，连上后才撤下。
  expect(interrupted.value.has('task-1')).toBe(true)
  latest().open()
  expect(interrupted.value.size).toBe(0)
})

test('从未连上的连接按退避重新订阅，不与任务核对形成紧循环', () => {
  vi.useFakeTimers()
  const { connect, refresh, latest } = setup()
  connect('task-1')
  latest().fail(true)
  expect(refresh).not.toHaveBeenCalled()
  connect('task-1')
  expect(FakeSource.instances).toHaveLength(1)
  vi.advanceTimersByTime(1500)
  connect('task-1')
  expect(FakeSource.instances).toHaveLength(2)
  latest().fail(true)
  vi.advanceTimersByTime(1500)
  connect('task-1')
  expect(FakeSource.instances).toHaveLength(2)
  vi.advanceTimersByTime(1500)
  connect('task-1')
  expect(FakeSource.instances).toHaveLength(3)
})

test('断开后清除退避与中断提示，下一次立即订阅', () => {
  vi.useFakeTimers()
  const { connect, disconnect, interrupted, latest } = setup()
  connect('task-1')
  latest().fail(true)
  expect(interrupted.value.has('task-1')).toBe(true)
  disconnect()
  expect(interrupted.value.size).toBe(0)
  connect('task-1')
  expect(FakeSource.instances).toHaveLength(2)
})

test('停止订阅一个任务时保留其他任务的连接与恢复状态', () => {
  const { subscribe, interrupted, refresh, latest } = setup()
  subscribe(['task-1', 'task-2'])
  const first = FakeSource.instances[0]!
  const second = latest()
  first.open()
  second.open()
  second.fail(false)
  second.fail(false)
  expect(refresh).toHaveBeenCalledTimes(1)
  subscribe(['task-2'])
  expect(first.readyState).toBe(FakeSource.CLOSED)
  expect(FakeSource.instances).toHaveLength(2)
  expect(interrupted.value).toEqual(new Set(['task-2']))
  first.dispatchEvent(new Event('snapshot'))
  second.dispatchEvent(new Event('snapshot'))
  expect(refresh).toHaveBeenCalledTimes(2)
  second.open()
  expect(interrupted.value.size).toBe(0)
})
