import { expect, test, vi } from 'vitest'
import { ApiClient } from './api'
import {
  ClientRuntime,
  documentRulesVersion,
  protocolVersion,
  recoveryScope,
} from './runtime-protocol'

const datasetId = '00000000-0000-4000-8000-000000000099'
const headers = (id = datasetId, version = protocolVersion) =>
  new Headers({
    'x-aippt-protocol': version,
    'x-aippt-document-rules': documentRulesVersion,
    'x-aippt-dataset': id,
  })

test('服务端版本门禁明确拒绝时保留未发资格，成功响应的身份变化保留未知结果', async () => {
  for (const rejected of [true, false]) {
    const runtime = new ClientRuntime()
    runtime.observe(headers(), true)
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify(rejected ? { code: 'PROTOCOL_VERSION_MISMATCH' } : {}), {
          status: rejected ? 409 : 200,
          headers: headers(datasetId, 'changed'),
        })
      )
    )
    try {
      await expect(
        new ApiClient(runtime).request('/decks/id/operations', { method: 'POST', body: {} })
      ).rejects.toMatchObject({ code: 'PROTOCOL_VERSION_MISMATCH', requestNotSent: rejected })
    } finally {
      vi.unstubAllGlobals()
    }
  }
})

test('版本漂移先阻断新提交，保留原身份等待草稿落盘，不接受迟到的配套响应', async () => {
  const runtime = new ClientRuntime()
  expect(runtime.observe(headers(), true)).toBe(true)
  let finish!: () => void
  const saved = new Promise<void>((resolve) => {
    finish = resolve
  })
  const preserve = vi.fn(() => saved)
  runtime.preserve(preserve)
  expect(runtime.observe(headers(datasetId, 'changed'), false)).toBe(false)
  expect(runtime.state.blocked).toBe(true)
  expect(runtime.state.saving).toBe(true)
  const fetcher = vi.fn()
  vi.stubGlobal('fetch', fetcher)
  try {
    await expect(
      new ApiClient(runtime).request('/decks/id/operations', { method: 'POST' })
    ).rejects.toMatchObject({ code: 'PROTOCOL_VERSION_MISMATCH', requestNotSent: true })
    expect(fetcher).not.toHaveBeenCalled()
  } finally {
    vi.unstubAllGlobals()
  }
  expect(runtime.observe(headers(), false)).toBe(false)
  expect(runtime.current().datasetId).toBe(datasetId)
  finish()
  await runtime.saveLocal()
  expect(runtime.state.saving).toBe(false)
  expect(preserve).toHaveBeenCalledTimes(1)
})

test('数据集变化保持旧草稿命名空间，落盘失败允许重试且不解除网络门禁', async () => {
  const runtime = new ClientRuntime()
  runtime.observe(headers(), true)
  const before = recoveryScope(runtime.current())
  const save = vi.fn().mockRejectedValueOnce(new Error('quota')).mockResolvedValue(undefined)
  runtime.preserve(save)
  runtime.observe(headers('00000000-0000-4000-8000-000000000098'), true)
  await runtime.saveLocal()
  expect(runtime.state.saveError).toContain('保存失败')
  expect(recoveryScope(runtime.current())).toBe(before)
  await runtime.saveLocal()
  expect(runtime.state.saveError).toBe('')
  expect(runtime.state.blocked).toBe(true)
  const another = new ClientRuntime()
  another.observe(headers('00000000-0000-4000-8000-000000000098'), true)
  expect(recoveryScope(another.current())).not.toBe(before)
})
