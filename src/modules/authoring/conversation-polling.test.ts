import { afterEach, expect, test, vi } from 'vitest'
import { createConversationPolling } from './conversation-polling'

afterEach(() => vi.useRealTimers())

test('读取中的多个事件合并为一次后续核对，不并发读取', async () => {
  vi.useFakeTimers()
  let finish!: () => void
  const read = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        })
    )
    .mockResolvedValue(undefined)
  const polling = createConversationPolling({ eligible: () => true, read, nextDelay: () => 5000 })
  const first = polling.refresh()
  await Promise.resolve()
  expect(polling.refresh()).toBe(first)
  polling.refresh()
  expect(read).toHaveBeenCalledTimes(1)
  finish()
  await first
  await vi.advanceTimersByTimeAsync(0)
  expect(read).toHaveBeenCalledTimes(2)
  polling.cancel()
  expect(vi.getTimerCount()).toBe(0)
})

test('停用时取消后续读取，再启用可核对正在结束的原请求', async () => {
  vi.useFakeTimers()
  let finish!: () => void
  let eligible = true
  const read = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        })
    )
    .mockResolvedValue(undefined)
  const polling = createConversationPolling({
    eligible: () => eligible,
    read,
    nextDelay: () => null,
  })
  const first = polling.refresh()
  await Promise.resolve()
  eligible = false
  polling.cancel()
  eligible = true
  polling.refresh()
  finish()
  await first
  await vi.advanceTimersByTimeAsync(0)
  expect(read).toHaveBeenCalledTimes(2)
  expect(vi.getTimerCount()).toBe(0)
  eligible = false
  await polling.refresh()
  expect(read).toHaveBeenCalledTimes(2)
})
