import { ClientRuntime, protocolVersion, documentRulesVersion } from './runtime-protocol'
const headers = {
  'x-aippt-protocol': protocolVersion,
  'x-aippt-document-rules': documentRulesVersion,
  'x-aippt-dataset': '00000000-0000-4000-8000-000000000099',
}
function clientFixture() {
  const runtime = new ClientRuntime()
  runtime.observe(new Headers(headers), true)
  return new ApiClient(runtime)
}
import { afterEach, expect, test, vi } from 'vitest'
import { ApiClient, ApiError } from './api'
afterEach(() => vi.unstubAllGlobals())

test('UTF-8容量预检阻止超限外发，文稿正文按公开规则允许超过1 MiB', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response('{}', { headers }))
  vi.stubGlobal('fetch', fetch)
  const client = clientFixture()
  const body = { text: '中'.repeat(400000) }
  await expect(client.request('/roles', { method: 'POST', body })).rejects.toMatchObject({
    status: 413,
    code: 'REQUEST_TOO_LARGE',
    requestNotSent: true,
  })
  expect(fetch).not.toHaveBeenCalled()
  await client.request('/decks/id/operations', { method: 'POST', body })
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(fetch.mock.calls[0][1].body).toBe(JSON.stringify(body))
})
test('写请求携带CSRF与原样ETag，失败不自动重放', async () => {
  const fetch = vi.fn().mockResolvedValue(
    new Response(JSON.stringify({ code: 'PRECONDITION_FAILED', message: '已更新' }), {
      status: 412,
      headers,
    })
  )
  vi.stubGlobal('fetch', fetch)
  const client = clientFixture()
  client.csrfToken = 'csrf'
  await expect(
    client.request('/roles/1', { method: 'PATCH', etag: '"4"', body: { name: '名称' } })
  ).rejects.toBeInstanceOf(ApiError)
  expect(fetch).toHaveBeenCalledTimes(1)
  const options = fetch.mock.calls[0][1]
  expect(options.headers.get('x-csrf-token')).toBe('csrf')
  expect(options.headers.get('if-match')).toBe('"4"')
  expect(options.credentials).toBe('same-origin')
})

test('单处理器执行记录不需要已移除的DAG字段', async () => {
  const id = '70000000-0000-4000-8000-000000000001'
  const step = {
    id,
    taskId: id,
    stepKey: 'execute',
    stepGeneration: 1,
    handlerVersion: 'fixture.v1',
    inputHash: 'a'.repeat(64),
    state: 'queued',
    waitReason: null,
    executionEpoch: 0,
    nextAttemptAt: null,
    checkpoint: null,
    artifactIds: [],
    operationId: null,
    invocationIds: [],
    error: null,
    updatedAt: '2026-10-08T00:00:00Z',
    planVersion: 1,
  }
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(step), { headers })))
  const client = clientFixture()
  await expect(
    client.request(`/tasks/${id}/steps/${id}`, { schema: 'TaskStep' })
  ).resolves.toMatchObject({ data: step })
})
