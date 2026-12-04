// @vitest-environment jsdom
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { afterEach, expect, it, vi } from 'vitest'
import type { TemplateVersion } from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
import { useTemplateVersion } from './use-template-version'

enableAutoUnmount(afterEach)
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

function setup() {
  vi.useFakeTimers()
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  const version: TemplateVersion = {
    id: 'version',
    templateId: 'template',
    sourceAssetId: 'asset',
    revision: 1,
    status: 'parsing',
    validationId: null,
    mapping: {
      layouts: [
        {
          layoutId: '00000000-0000-4000-8000-000000000010',
          slots: [
            {
              objectId: '00000000-0000-4000-8000-000000000020',
              semantic: 'title',
              fixed: false,
              maxCharacters: 40,
              minFontSizePt: 24,
              overflowActions: ['split_page'],
            },
          ],
        },
      ],
    },
    mappingHash: null,
    blockingIssueCount: 0,
    parserSnapshot: null,
    capabilityReport: null,
    contentSha256: null,
    fontManifestHash: null,
    generationReadiness: { state: 'ready', packageHash: 'a'.repeat(64), issues: [] },
  }
  const published: TemplateVersion = {
    ...version,
    revision: 2,
    status: 'published',
    validationId: 'report-2',
  }
  const request = vi.spyOn(api, 'request')
  const events = { updated: vi.fn(), denied: vi.fn() }
  let panel!: ReturnType<typeof useTemplateVersion>
  mount(
    defineComponent({
      setup() {
        panel = useTemplateVersion({ version, canManage: true }, events)
        return () => h('div')
      },
    })
  )
  return { panel, request, events, version, published }
}
const response = <T>(data: T) => ({ data, etag: null })

it('手动刷新先完成时，旧轮询不能回退修订或丢失可编辑状态', async () => {
  const { panel, request, events, version, published } = setup()
  const slow = Promise.withResolvers<ReturnType<typeof response<TemplateVersion>>>()
  request.mockReturnValueOnce(slow.promise)
  await vi.advanceTimersByTimeAsync(3000)
  request
    .mockResolvedValueOnce(response(published))
    .mockResolvedValueOnce(response({ id: 'report-2' }))
  await panel.reload()
  slow.resolve(response(version))
  await vi.advanceTimersByTimeAsync(0)
  expect(events.updated).toHaveBeenCalledTimes(1)
  expect(panel.current.value).toEqual(published)
  expect(panel.editable.value).toBe(true)
})

it('旧报告晚于手动刷新的新报告返回时，保留新报告', async () => {
  const { panel, request, published } = setup()
  const slow = Promise.withResolvers<ReturnType<typeof response<{ id: string }>>>()
  request.mockResolvedValueOnce(response(published)).mockReturnValueOnce(slow.promise)
  await vi.advanceTimersByTimeAsync(3000)
  expect(request).toHaveBeenCalledTimes(2)
  const latest = { ...published, revision: 3, validationId: 'report-3' }
  request
    .mockResolvedValueOnce(response(latest))
    .mockResolvedValueOnce(response({ id: 'report-3' }))
  await panel.reload()
  slow.resolve(response({ id: 'report-2' }))
  await vi.advanceTimersByTimeAsync(0)
  expect(panel.validation.value?.id).toBe('report-3')
})

it('保存布局配置后，旧报告迟到的拒绝不会显示错误或关闭页面', async () => {
  const { panel, request, events, published } = setup()
  const slow = Promise.withResolvers<never>()
  request.mockResolvedValueOnce(response(published)).mockReturnValueOnce(slow.promise)
  await vi.advanceTimersByTimeAsync(3000)
  expect(request).toHaveBeenCalledTimes(2)
  panel.mapping.value!.layouts[0]!.slots[0]!.maxCharacters = 64
  request
    .mockResolvedValueOnce(response(published))
    .mockResolvedValueOnce(response({ ...published, revision: 3, mapping: panel.mapping.value }))
  panel.saveMapping()
  await vi.advanceTimersByTimeAsync(0)
  expect(panel.current.value.revision).toBe(3)
  slow.reject(new ApiError(403, 'FORBIDDEN', '旧报告已不可读', null))
  await vi.advanceTimersByTimeAsync(0)
  expect(events.denied).not.toHaveBeenCalled()
  expect(panel.error.value).toBe('')
})
