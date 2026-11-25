// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import type { Slots } from 'vue'
import type { Deck, Me } from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
import { useSession } from '../identity/session'
import DeckMetadataDialog from './DeckMetadataDialog.vue'

// 只验证本组件的请求和关闭生命周期，按钮渲染不依赖组件库内部实现。
vi.mock('element-plus', async () => {
  const { h } = await import('vue')
  return {
    ElButton: {
      props: ['disabled', 'nativeType'],
      setup(props: { disabled: boolean; nativeType?: string }, { slots }: { slots: Slots }) {
        return () =>
          h(
            'button',
            { disabled: props.disabled, type: props.nativeType ?? 'button' },
            slots.default?.()
          )
      },
    },
  }
})

const deck = {
  id: 'deck-a',
  ownerId: 'owner-a',
  title: '文稿',
  favorite: false,
  revision: 1,
  status: 'ready',
} as Deck
const wrappers: VueWrapper[] = []
const dialogMethods = {
  showModal: Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal'),
  close: Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'close'),
}
let trigger: HTMLButtonElement
beforeEach(() => {
  setActivePinia(createPinia())
  useSession().me = {
    user: { id: deck.ownerId },
    personalActions: ['deck.manage', 'deck.read'],
  } as Me
  // jsdom尚未实现对话框方法，只模拟打开状态；测试结束还原原型，避免影响其他组件。
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.setAttribute('open', '')
      },
    },
    close: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.removeAttribute('open')
      },
    },
  })
  trigger = document.createElement('button')
  document.body.appendChild(trigger)
})
afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount())
  trigger.remove()
  vi.restoreAllMocks()
  for (const name of ['showModal', 'close'] as const) {
    const original = dialogMethods[name]
    if (original) Object.defineProperty(HTMLDialogElement.prototype, name, original)
    else Reflect.deleteProperty(HTMLDialogElement.prototype, name)
  }
})
function render(action: 'favorite' | 'archive' = 'favorite') {
  const wrapper = mount(DeckMetadataDialog, {
    attachTo: document.body,
    props: { deck, action, trigger },
  })
  wrappers.push(wrapper)
  return wrapper
}
function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (reason: unknown) => void
  const promise = new Promise<T>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}
function revokeManagement() {
  useSession().me!.personalActions = ['deck.read']
}

test.each(['favorite', 'archive'] as const)(
  '读取%s期间撤权，请求结束后释放父级锁且不发送PATCH',
  async (action) => {
    const pending = deferred<{ data: Deck; etag: string }>()
    const request = vi.spyOn(api, 'request').mockReturnValue(pending.promise)
    const wrapper = render(action)
    await flushPromises()
    revokeManagement()
    await flushPromises()
    expect(wrapper.emitted('close')).toBeUndefined()
    pending.resolve({ data: deck, etag: '"1"' })
    await flushPromises()
    expect(wrapper.emitted('close')).toHaveLength(1)
    expect(wrapper.emitted('changed')).toBeUndefined()
    expect(request).toHaveBeenCalledTimes(1)
    expect(document.activeElement).toBe(trigger)
  }
)

test.each([
  ['favorite', 'success'],
  ['favorite', 'failure'],
  ['archive', 'success'],
  ['archive', 'failure'],
] as const)('%s写入期间撤权，%s返回后仅关闭一次，不重发或通知成功', async (action, outcome) => {
  const pending = deferred<{ data: Deck; etag: string }>()
  const request = vi
    .spyOn(api, 'request')
    .mockResolvedValueOnce({ data: deck, etag: '"1"' })
    .mockReturnValueOnce(pending.promise)
  const wrapper = render(action)
  await flushPromises()
  expect(request).toHaveBeenCalledTimes(2)
  revokeManagement()
  await flushPromises()
  expect(wrapper.emitted('close')).toBeUndefined()
  if (outcome === 'success')
    pending.resolve({
      data: {
        ...deck,
        favorite: action === 'favorite',
        status: action === 'archive' ? 'archived' : deck.status,
      },
      etag: '"2"',
    })
  else pending.reject(new ApiError(503, 'UNAVAILABLE', '结果未知', null))
  await flushPromises()
  expect(wrapper.emitted('close')).toHaveLength(1)
  expect(wrapper.emitted('changed')).toBeUndefined()
  expect(request).toHaveBeenCalledTimes(2)
})

test('读取失败的可见窗口在撤权后关闭并恢复入口焦点', async () => {
  vi.spyOn(api, 'request').mockRejectedValue(new Error('读取失败'))
  const wrapper = render()
  await flushPromises()
  expect(wrapper.find('dialog').attributes('open')).toBeDefined()
  revokeManagement()
  await flushPromises()
  expect(wrapper.find('dialog').attributes('open')).toBeUndefined()
  expect(wrapper.emitted('close')).toHaveLength(1)
  expect(document.activeElement).toBe(trigger)
})

test('组件挂载前已失去管理权限时直接释放占用，不读取文稿', async () => {
  revokeManagement()
  const request = vi.spyOn(api, 'request')
  const wrapper = render()
  await flushPromises()
  expect(wrapper.emitted('close')).toHaveLength(1)
  expect(request).not.toHaveBeenCalled()
})

test.each(['favorite', 'archive'] as const)(
  '权限保持时%s正常保存并交付一次结果',
  async (action) => {
    const result = {
      ...deck,
      favorite: action === 'favorite',
      status: action === 'archive' ? ('archived' as const) : deck.status,
    }
    const request = vi
      .spyOn(api, 'request')
      .mockResolvedValueOnce({ data: deck, etag: '"1"' })
      .mockResolvedValueOnce({ data: result, etag: '"2"' })
    const wrapper = render(action)
    await flushPromises()
    expect(request).toHaveBeenCalledTimes(2)
    expect(wrapper.emitted('changed')?.[0]?.[0]).toEqual(result)
    expect(wrapper.emitted('close')).toHaveLength(1)
    revokeManagement()
    await flushPromises()
    expect(wrapper.emitted('close')).toHaveLength(1)
  }
)

test('权限保持且写入结果未知时保留核对窗口，只读回执不重发PATCH', async () => {
  const result = { ...deck, favorite: true }
  const request = vi
    .spyOn(api, 'request')
    .mockResolvedValueOnce({ data: deck, etag: '"1"' })
    .mockRejectedValueOnce(new ApiError(503, 'UNAVAILABLE', '结果未知', null))
    .mockResolvedValueOnce({ data: result, etag: '"2"' })
  const wrapper = render()
  await flushPromises()
  expect(wrapper.find('dialog').attributes('open')).toBeDefined()
  expect(wrapper.emitted('close')).toBeUndefined()
  await wrapper
    .findAll('button')
    .find((button) => button.text() === '核对当前状态')!
    .trigger('click')
  await flushPromises()
  expect(request.mock.calls.filter(([, options]) => options?.method === 'PATCH')).toHaveLength(1)
  expect(wrapper.emitted('changed')?.[0]?.[0]).toEqual(result)
  expect(wrapper.emitted('close')).toHaveLength(1)
})

test('请求期间卸载，迟到响应不恢复窗口或发送结果事件', async () => {
  const pending = deferred<{ data: Deck; etag: string }>()
  vi.spyOn(api, 'request')
    .mockResolvedValueOnce({ data: deck, etag: '"1"' })
    .mockReturnValueOnce(pending.promise)
  const wrapper = render()
  await flushPromises()
  wrapper.unmount()
  pending.resolve({ data: { ...deck, favorite: true }, etag: '"2"' })
  await flushPromises()
  expect(wrapper.emitted('close')).toBeUndefined()
  expect(wrapper.emitted('changed')).toBeUndefined()
})
