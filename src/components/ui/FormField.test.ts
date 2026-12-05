// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { h } from 'vue'
import FormField from './FormField.vue'

const wrappers: VueWrapper[] = []

afterEach(() => wrappers.splice(0).forEach((wrapper) => wrapper.unmount()))

describe('FormField', () => {
  it('associates the label, field description, and validation message', () => {
    const wrapper = mount(FormField, {
      props: {
        id: 'display-name',
        label: '显示名称',
        description: '其他成员会看到此名称。',
        error: '名称不能为空。',
      },
      slots: {
        default: ({ describedBy, invalid }) =>
          h('input', {
            id: 'display-name',
            'aria-describedby': describedBy,
            'aria-invalid': invalid,
          }),
      },
    })
    wrappers.push(wrapper)

    expect(wrapper.get('label').attributes('for')).toBe('display-name')
    expect(wrapper.get('input').attributes('aria-describedby')).toBe(
      'display-name-description display-name-error'
    )
    expect(wrapper.get('[role="alert"]').text()).toBe('名称不能为空。')
  })
})
