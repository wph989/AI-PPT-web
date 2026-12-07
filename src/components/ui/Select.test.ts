// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import Select from './Select.vue'
import { setLocale } from '@/modules/i18n'
import { activeKindLabels } from '@/modules/settings/ai-labels'

const wrappers: VueWrapper[] = []
afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount())
  setLocale('zh-CN', false)
})

it('字段说明、校验状态和焦点事件落在实际下拉触发器', async () => {
  const onFocus = vi.fn()
  const wrapper = mount(Select, {
    props: { options: [{ value: 'language', label: '语言模型' }] },
    attrs: {
      'aria-describedby': 'model-help',
      'aria-invalid': 'true',
      onFocus,
    },
  })
  wrappers.push(wrapper)
  const trigger = wrapper.get('[role="combobox"]')
  expect(trigger.attributes('aria-describedby')).toBe('model-help')
  expect(trigger.attributes('aria-invalid')).toBe('true')
  await trigger.trigger('focus')
  expect(onFocus).toHaveBeenCalledOnce()
})

it('关闭的下拉框随语言更新选中标签，不改变业务值或发出编辑事件', async () => {
  const wrapper = mount(Select, {
    props: {
      modelValue: 'language',
      options: [
        {
          value: 'language',
          get label() {
            return activeKindLabels.language
          },
        },
      ],
    },
  })
  wrappers.push(wrapper)
  expect(wrapper.get('[role="combobox"]').text()).toContain('语言模型')
  setLocale('en-US', false)
  await nextTick()
  expect(wrapper.get('[role="combobox"]').text()).toContain('Language model')
  expect(wrapper.props('modelValue')).toBe('language')
  expect(wrapper.emitted('update:modelValue')).toBeUndefined()
})

it('空字符串选项保留其标签，移除选项后显示占位', async () => {
  const wrapper = mount(Select, {
    props: { modelValue: '', options: [{ value: '', label: '全部类型' }], placeholder: '请选择' },
  })
  wrappers.push(wrapper)
  expect(wrapper.get('[role="combobox"]').text()).toContain('全部类型')
  await wrapper.setProps({ options: [] })
  expect(wrapper.get('[role="combobox"]').text()).toContain('请选择')
})
