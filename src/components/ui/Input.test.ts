// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import Input from './Input.vue'

const wrappers: VueWrapper[] = []
afterEach(() => wrappers.splice(0).forEach((wrapper) => wrapper.unmount()))

it('原生表单、可访问名称和非冒泡事件交给 input，布局类仍留在容器', async () => {
  const onInvalid = vi.fn()
  const wrapper = mount(Input, {
    props: { required: true, class: 'max-w-sm' },
    attrs: {
      form: 'account-form',
      'aria-labelledby': 'account-label',
      inputmode: 'numeric',
      onInvalid,
    },
  })
  wrappers.push(wrapper)
  const input = wrapper.get('input')
  expect(input.attributes('form')).toBe('account-form')
  expect(input.attributes('aria-labelledby')).toBe('account-label')
  expect(input.attributes('inputmode')).toBe('numeric')
  expect(wrapper.attributes('aria-labelledby')).toBeUndefined()
  expect(wrapper.classes()).toContain('max-w-sm')
  input.element.checkValidity()
  expect(onInvalid).toHaveBeenCalledOnce()
  await input.setValue('42')
  expect(wrapper.emitted('update:modelValue')).toEqual([['42']])
})
