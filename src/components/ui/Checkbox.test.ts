// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import Checkbox from './Checkbox.vue'

const wrappers: VueWrapper[] = []
afterEach(() => wrappers.splice(0).forEach((wrapper) => wrapper.unmount()))

it('无可见文字的批量复选框保留可访问名称、说明和表单名称', async () => {
  const wrapper = mount(Checkbox, {
    attrs: { 'aria-label': '全选文稿', 'aria-describedby': 'selection-help', name: 'decks' },
  })
  wrappers.push(wrapper)
  const control = wrapper.get('[role="checkbox"]')
  expect(control.attributes('aria-label')).toBe('全选文稿')
  expect(control.attributes('aria-describedby')).toBe('selection-help')
  expect(wrapper.attributes('aria-label')).toBeUndefined()
  await control.trigger('click')
  expect(wrapper.emitted('update:modelValue')).toEqual([[true]])
})
