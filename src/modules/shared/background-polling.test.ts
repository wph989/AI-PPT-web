// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, h, KeepAlive, nextTick, ref } from 'vue'
import { useBackgroundPolling } from './background-polling'

let hidden = false
function setHidden(value: boolean) {
  hidden = value
  document.dispatchEvent(new Event('visibilitychange'))
}
function setup() {
  const read = vi.fn(),
    following = { value: true }
  let polling!: ReturnType<typeof useBackgroundPolling>
  const Panel = defineComponent({
    setup() {
      polling = useBackgroundPolling({ nextDelay: () => (following.value ? 5000 : null), read })
      return () => h('div')
    },
  })
  const shown = ref(true)
  const wrapper = mount(
    defineComponent({ setup: () => () => h(KeepAlive, () => (shown.value ? h(Panel) : null)) })
  )
  return { read, following, shown, wrapper, polling: () => polling }
}
vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden)
afterEach(() => {
  hidden = false
  vi.useRealTimers()
})

test('按间隔跟进，不必再读时自行停下', async () => {
  vi.useFakeTimers()
  const { read, following, polling, wrapper } = setup()
  await nextTick()
  // 随缓存根首次挂载也会触发激活：第一次读取由调用方发起，这里不能抢先。
  expect(read).not.toHaveBeenCalled()
  polling().schedule()
  await vi.advanceTimersByTimeAsync(5000)
  expect(read).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(5000)
  expect(read).toHaveBeenCalledTimes(2)
  following.value = false
  await vi.advanceTimersByTimeAsync(5000)
  expect(read).toHaveBeenCalledTimes(3)
  await vi.advanceTimersByTimeAsync(20000)
  expect(read).toHaveBeenCalledTimes(3)
  expect(vi.getTimerCount()).toBe(0)
  wrapper.unmount()
})

test('标签页隐藏时停表，回到前台立即补读', async () => {
  vi.useFakeTimers()
  const { read, polling, wrapper } = setup()
  polling().schedule()
  setHidden(true)
  await vi.advanceTimersByTimeAsync(20000)
  expect(read).not.toHaveBeenCalled()
  setHidden(false)
  await vi.advanceTimersByTimeAsync(0)
  expect(read).toHaveBeenCalledTimes(1)
  wrapper.unmount()
})

test('视图被缓存停用时停表，重新激活后接着跟进；卸载后不再读取', async () => {
  vi.useFakeTimers()
  const { read, shown, polling, wrapper } = setup()
  polling().schedule()
  shown.value = false
  await nextTick()
  await vi.advanceTimersByTimeAsync(20000)
  expect(read).not.toHaveBeenCalled()
  shown.value = true
  await nextTick()
  await vi.advanceTimersByTimeAsync(0)
  expect(read).toHaveBeenCalledTimes(1)
  wrapper.unmount()
  await vi.advanceTimersByTimeAsync(20000)
  expect(read).toHaveBeenCalledTimes(1)
  setHidden(true)
  setHidden(false)
  expect(read).toHaveBeenCalledTimes(1)
})

test('读取失败不会中断跟进', async () => {
  vi.useFakeTimers()
  const { read, polling, wrapper } = setup()
  read.mockRejectedValueOnce(new Error('暂时不可用'))
  polling().schedule()
  await vi.advanceTimersByTimeAsync(5000)
  await vi.advanceTimersByTimeAsync(5000)
  expect(read).toHaveBeenCalledTimes(2)
  wrapper.unmount()
})
