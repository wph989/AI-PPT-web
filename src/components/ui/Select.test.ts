// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest'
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
