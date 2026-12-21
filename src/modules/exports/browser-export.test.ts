import { fixtureProtocolHeaders } from '../../../tests/protocol-fixture'
import { clientRuntime } from '../shared/runtime-protocol'
clientRuntime.observe(new Headers(fixtureProtocolHeaders), true)
import { afterEach, describe, expect, it, vi } from 'vitest'
import { browserExportFixture } from '../../../tests/browser-export-fixture'
import { publicValidator } from '@aippt/protocol/validate'
import { BrowserExport } from './browser-export'
import type { ExportRecovery } from './export-recovery'

afterEach(() => vi.unstubAllGlobals())
function fixture() {
  const f = browserExportFixture()
  const state: ExportRecovery = {
    ownerId: f.workspace.deck.ownerId,
    deckId: f.workspace.deck.id,
    versionId: f.version.id,
    versionSha256: f.version.sha256,
    createKey: 'create-original',
    completionKey: 'complete-original',
  }
  for (const [schema, value] of [
    ['DeckVersion', f.version],
    ['ExportAccepted', f.accepted],
    ['ExportRun', f.run],
    ['UploadSession', f.upload],
  ] as const)
    expect(publicValidator.check(schema, value)).toEqual([])
  let allowed = true,
    failPut = false,
    loseCompletion = false
  const sent: { path: string; body: unknown; key: unknown }[] = []
  const generate = vi.fn(() =>
    Promise.resolve(new Blob(['same-pptx-bytes'], { type: 'application/zip' }))
  )
  const persist = vi.fn(() => Promise.resolve())
  const fetcher = vi.fn((url: string | URL, options?: RequestInit) => {
    const path = String(url).replace('/api/v1', ''),
      method = options?.method ?? 'GET'
    const body = options?.body && typeof options.body === 'string' ? JSON.parse(options.body) : null
    if (method !== 'GET')
      sent.push({
        path,
        body,
        key: new Headers(options?.headers).get('idempotency-key'),
      })
    if (path.endsWith('/exports') && method === 'POST')
      return Promise.resolve(Response.json(f.accepted, { headers: fixtureProtocolHeaders }))
    if (path === `/exports/${f.run.id}`)
      return Promise.resolve(Response.json(f.run, { headers: fixtureProtocolHeaders }))
    if (path === `/deck-versions/${f.version.id}`)
      return Promise.resolve(Response.json(f.version, { headers: fixtureProtocolHeaders }))
    if (path === '/uploads') {
      f.upload.parts = [
        {
          partNumber: 1,
          offsetBytes: 0,
          lengthBytes: state.blob!.size,
          url: 'https://storage.test/part',
        },
      ]
      return Promise.resolve(Response.json(f.upload, { headers: fixtureProtocolHeaders }))
    }
    if (path === 'https://storage.test/part')
      return Promise.resolve(
        new Response('', { status: failPut ? 503 : 200, headers: { etag: 'part-1' } })
      )
    if (path === `/uploads/${f.upload.id}`)
      return Promise.resolve(Response.json(f.upload, { headers: fixtureProtocolHeaders }))
    if (path === `/uploads/${f.upload.id}/completion`) {
      f.upload.status = 'ready'
      f.upload.assetId = f.workspace.deck.id
      f.upload.actualSha256 = state.upload!.input.sha256
      return Promise.resolve(
        Response.json(
          {
            requestId: f.upload.id,
            resourceId: f.upload.id,
            taskId: f.upload.id,
            statusUrl: `/api/v1/tasks/${f.upload.id}`,
            resourceUrl: `/api/v1/uploads/${f.upload.id}`,
          },
          { headers: fixtureProtocolHeaders }
        )
      )
    }
    if (path === `/exports/${f.run.id}/completion`) {
      f.run.state = 'verifying'
      f.run.phase = 'store_file'
      if (loseCompletion) return Promise.reject(new TypeError('response lost'))
      return Promise.resolve(Response.json(f.accepted, { headers: fixtureProtocolHeaders }))
    }
    throw new Error(`意外请求 ${method} ${path}`)
  })
  vi.stubGlobal('fetch', fetcher)
  return {
    ...f,
    state,
    sent,
    generate,
    persist,
    runner: new BrowserExport(state, persist, () => allowed, generate),
    revoke: () => {
      allowed = false
    },
    failPut: () => {
      failPut = true
    },
    allowPut: () => {
      failPut = false
    },
    loseCompletion: () => {
      loseCompletion = true
    },
  }
}
describe('固定版本浏览器导出', () => {
  it('工作空间素材生成的导出任务和文件保持个人私有', async () => {
    const f = fixture()
    const workspaceId = crypto.randomUUID()
    f.state.resourceWorkspaceId = workspaceId
    await f.runner.publish()
    expect(f.state.upload?.input.visibility).toBe('private')
    expect(f.state.upload?.input.workspaceId).toBeUndefined()
    expect(publicValidator.check('UploadInput', f.state.upload!.input)).toEqual([])
    for (const [url, init] of vi.mocked(fetch).mock.calls) {
      if (String(url).startsWith('/api/v1/'))
        expect(new Headers(init?.headers).get('x-workspace-id')).toBeNull()
    }
  })
  it('生成后落盘失败时重试保存原文件和上传键，保存成功前不创建上传', async () => {
    const f = fixture()
    await f.runner.snapshot()
    f.persist.mockRejectedValue(new Error('storage full'))
    await expect(f.runner.prepare()).rejects.toThrow('storage full')
    const key = f.state.upload!.createKey
    await expect(f.runner.publish()).rejects.toThrow('storage full')
    expect(f.sent.filter((call) => call.path === '/uploads')).toHaveLength(0)
    f.persist.mockResolvedValue(undefined)
    await f.runner.publish()
    expect(f.sent.filter((call) => call.path === '/uploads').map((call) => call.key)).toEqual([key])
    expect(f.generate).toHaveBeenCalledTimes(1)
  })
  it('上传失败和重开复用同一文件与原身份，完成响应丢失先核对状态不重复上传或完成', async () => {
    const f = fixture()
    f.failPut()
    await expect(f.runner.publish()).rejects.toThrow('上传失败')
    const blob = f.state.blob,
      input = structuredClone(f.state.upload!.input)
    f.allowPut()
    f.loseCompletion()
    await expect(f.runner.publish()).rejects.toThrow('response lost')
    const count = f.sent.length
    expect((await f.runner.publish()).state).toBe('verifying')
    expect(f.sent).toHaveLength(count)
    expect(f.generate).toHaveBeenCalledTimes(1)
    expect(f.state.blob).toBe(blob)
    expect(f.state.upload!.input).toEqual(input)
    expect(f.sent.filter((call) => call.path.endsWith('/exports'))).toHaveLength(1)
    expect(f.sent.filter((call) => call.path === '/uploads')).toHaveLength(1)
    expect(f.sent.filter((call) => call.path === `/exports/${f.run.id}/completion`)).toHaveLength(1)
  })
  it('取消和保存版本摘要不一致均不生成或上传文件', async () => {
    const f = fixture()
    f.run.state = 'canceled'
    await expect(f.runner.prepare()).rejects.toThrow('取消')
    expect(f.generate).not.toHaveBeenCalled()
    f.run.state = 'waiting_browser'
    f.version.snapshot.model.pages[0].notes = '被替换的内容'
    await expect(f.runner.prepare()).rejects.toThrow('摘要不一致')
    expect(f.generate).not.toHaveBeenCalled()
    expect(f.sent.every((call) => call.path.endsWith('/exports'))).toBe(true)
  })
  it('生成期间撤权丢弃迟到Blob，离线落盘失败阻止首次发包', async () => {
    const f = fixture()
    f.generate.mockImplementation(() => {
      f.revoke()
      return Promise.resolve(new Blob(['late'], { type: 'application/zip' }))
    })
    await expect(f.runner.prepare()).rejects.toThrow('权限已变化')
    expect(f.state.blob).toBeUndefined()
    const other = fixture()
    other.persist.mockRejectedValueOnce(new Error('storage full'))
    await expect(other.runner.prepare()).rejects.toThrow('storage full')
    expect(other.sent).toHaveLength(0)
  })
})
