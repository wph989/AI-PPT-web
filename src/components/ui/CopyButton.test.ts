// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import CopyButton from './CopyButton.vue'

const wrappers: VueWrapper[] = []

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
    cb(0)
    return 1
  })
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined)
})

afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount())
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it('点击后写入剪贴板、保持按钮可聚焦并在按钮外播报状态', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  })

  const wrapper = mount(CopyButton, {
    props: { text: 'deck-42', target: '任务身份' },
  })
  wrappers.push(wrapper)

  const button = wrapper.get('button')
  expect(button.attributes('type')).toBe('button')
  expect(button.attributes('aria-label')).toContain('任务身份')

  await button.trigger('click')
  await flushPromises()
  await nextTick()

  const status = wrapper.get('[role="status"]')
  expect(button.element.contains(status.element)).toBe(false)
  expect(writeText).toHaveBeenCalledWith('deck-42')
  expect(button.attributes('disabled')).toBeUndefined()
  expect(button.attributes('data-copied')).toBe('')
  expect(status.text().trim()).toBe('已复制')

  vi.advanceTimersByTime(2000)
  await nextTick()
  expect(button.attributes('data-copied')).toBeUndefined()
  expect(wrapper.find('[role="status"]').exists()).toBe(false)
})

it('剪贴板写入失败时给出失败反馈并保留重试能力', async () => {
  const writeText = vi.fn().mockRejectedValue(new Error('denied'))
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  })

  const wrapper = mount(CopyButton, {
    props: { text: 'chunk-9' },
  })
  wrappers.push(wrapper)

  const button = wrapper.get('button')
  await button.trigger('click')
  await flushPromises()
  await nextTick()

  expect(button.attributes('disabled')).toBeUndefined()
  expect(button.attributes('data-failed')).toBe('')
  expect(wrapper.get('[role="status"]').text().trim()).toBe('复制失败')
})
