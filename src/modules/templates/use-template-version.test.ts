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
    status: 'validating',
    validationId: null,
    mapping: null,
    mappingHash: null,
    blockingIssueCount: 0,
    parserSnapshot: null,
    capabilityReport: null,
    contentSha256: null,
    fontManifestHash: null,
    generationReadiness: { state: 'ready', packageHash: 'a'.repeat(64), issues: [] },
  }
  const validated: TemplateVersion = {
    ...version,
    revision: 2,
    status: 'validated',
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
  return { panel, request, events, version, validated }
}
const response = <T>(data: T) => ({ data, etag: null })

it('手动刷新先完成时，旧轮询不能回退修订或重新禁用发布', async () => {
  const { panel, request, events, version, validated } = setup()
  const slow = Promise.withResolvers<ReturnType<typeof response<TemplateVersion>>>()
  request.mockReturnValueOnce(slow.promise)
  await vi.advanceTimersByTimeAsync(3000)
  request
    .mockResolvedValueOnce(response(validated))
    .mockResolvedValueOnce(response({ id: 'report-2' }))
  await panel.reload()
  slow.resolve(response(version))
  await vi.advanceTimersByTimeAsync(0)
  expect(events.updated).toHaveBeenCalledTimes(1)
  expect(panel.current.value).toEqual(validated)
  expect(panel.publishReason.value).toBe('')
})

it('旧报告晚于手动刷新的新报告返回时，保留新报告', async () => {
  const { panel, request, validated } = setup()
  const slow = Promise.withResolvers<ReturnType<typeof response<{ id: string }>>>()
  request.mockResolvedValueOnce(response(validated)).mockReturnValueOnce(slow.promise)
  await vi.advanceTimersByTimeAsync(3000)
  expect(request).toHaveBeenCalledTimes(2)
  const latest = { ...validated, revision: 3, validationId: 'report-3' }
  request
    .mockResolvedValueOnce(response(latest))
    .mockResolvedValueOnce(response({ id: 'report-3' }))
  await panel.reload()
  slow.resolve(response({ id: 'report-2' }))
  await vi.advanceTimersByTimeAsync(0)
  expect(panel.validation.value?.id).toBe('report-3')
})

it('版本发布后，旧报告迟到的拒绝不会显示错误或关闭页面', async () => {
  const { panel, request, events, validated } = setup()
  const slow = Promise.withResolvers<never>()
  request.mockResolvedValueOnce(response(validated)).mockReturnValueOnce(slow.promise)
  await vi.advanceTimersByTimeAsync(3000)
  expect(request).toHaveBeenCalledTimes(2)
  request
    .mockResolvedValueOnce(response(validated))
    .mockResolvedValueOnce(response({ ...validated, status: 'published', revision: 3 }))
  panel.publish()
  await vi.advanceTimersByTimeAsync(0)
  expect(panel.current.value.status).toBe('published')
  slow.reject(new ApiError(403, 'FORBIDDEN', '旧报告已不可读', null))
  await vi.advanceTimersByTimeAsync(0)
  expect(events.denied).not.toHaveBeenCalled()
  expect(panel.error.value).toBe('')
})
