import { afterEach, expect, test, vi } from 'vitest'
import { api, ApiError } from '../shared/api'
import { fileSha256 } from '../shared/asset-upload'
import { resumeSourceUpload, type SourceUpload } from './source-upload'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
async function fixture() {
  const blob = new Blob(['资料正文'])
  const state: SourceUpload = {
    ownerId: 'owner',
    knowledgeId: 'knowledge',
    workspaceId: 'team',
    blob,
    title: '经营资料',
    replacing: null,
    input: {
      purpose: 'source',
      filename: '资料.md',
      mimeType: 'text/markdown',
      sizeBytes: blob.size,
      sha256: await fileSha256(blob),
      visibility: 'workspace',
      workspaceId: 'team',
    },
    createKey: 'create',
    completeKey: 'complete',
    sourceKey: 'source',
  }
  let complete = false
  const session = () => ({
    id: 'upload',
    purpose: 'source',
    status: complete ? 'ready' : 'uploading',
    assetId: complete ? 'asset' : null,
    actualSha256: complete ? state.input.sha256 : null,
    parts: [
      { partNumber: 1, offsetBytes: 0, lengthBytes: blob.size, url: 'https://storage.test/part' },
    ],
  })
  const accepted = { requestId: 'request', taskId: 'task', resourceId: 'source' }
  const writes: Array<{ path: string; key?: string; body: unknown; etag?: string }> = []
  let sourceError: Error | null = null,
    completeError: Error | null = null
  const request = vi.spyOn(api, 'request').mockImplementation((path, options) => {
    expect(options?.workspaceId).toBe('team')
    if (options?.method === 'POST')
      writes.push({
        path,
        key: options.idempotencyKey,
        body: structuredClone(options.body),
        etag: options.etag,
      })
    if (path.endsWith('/completion')) {
      complete = true
      if (completeError) return Promise.reject(completeError)
      return Promise.resolve({ data: accepted, etag: null })
    }
    if (path === '/uploads' || path === '/uploads/upload')
      return Promise.resolve({ data: session(), etag: null })
    if (sourceError) return Promise.reject(sourceError)
    return Promise.resolve({ data: accepted, etag: null })
  })
  const fetch = vi.fn().mockResolvedValue(new Response('', { headers: { etag: '"part"' } }))
  vi.stubGlobal('fetch', fetch)
  const persist = vi.fn(() => Promise.resolve())
  const run = () =>
    resumeSourceUpload(
      state,
      persist,
      () => true,
      () => {}
    )
  return {
    state,
    request,
    fetch,
    persist,
    run,
    writes,
    session,
    failSource: (error: Error | null) => {
      sourceError = error
    },
    failComplete: (error: Error) => {
      completeError = error
    },
    ready: () => {
      complete = true
    },
  }
}

test('完成回执丢失后先查原上传，已验证不重复PUT或提交完成', async () => {
  const f = await fixture()
  f.failComplete(new ApiError(503, 'UNKNOWN', '未知', null))
  await expect(f.run()).rejects.toThrow('未知')
  await expect(f.run()).resolves.toMatchObject({ resourceId: 'source' })
  expect(f.fetch).toHaveBeenCalledTimes(1)
  expect(f.writes.map((write) => write.path)).toEqual([
    '/uploads',
    '/uploads/upload/completion',
    '/knowledge-bases/knowledge/documents',
  ])
})
test('资料未知写入在刷新和4xx重放后仍保持原正文、范围和幂等键', async () => {
  const f = await fixture()
  for (const error of [new TypeError('断线'), new ApiError(409, 'CONFLICT', '冲突', null)]) {
    f.failSource(error)
    await expect(f.run()).rejects.toBe(error)
  }
  f.failSource(null)
  // 模拟IndexedDB恢复出的副本，不能依赖组件内临时状态去重。
  await resumeSourceUpload(
    structuredClone(f.state),
    f.persist,
    () => true,
    () => {}
  )
  const commands = f.writes.filter((write) => write.path.endsWith('/documents'))
  expect(commands).toHaveLength(3)
  expect(commands[1]).toEqual(commands[0])
  expect(commands[2]).toEqual(commands[0])
})
test('分片失败后保持原上传身份，重试不再创建上传', async () => {
  const f = await fixture()
  f.fetch.mockResolvedValueOnce(new Response('', { status: 503 }))
  await expect(f.run()).rejects.toThrow('HTTP 503')
  await f.run()
  expect(f.writes.filter((write) => write.path === '/uploads')).toHaveLength(1)
})
test('服务端已验证原件摘要不符时不登记资料', async () => {
  const f = await fixture()
  f.ready()
  f.request.mockResolvedValue({
    data: { ...f.session(), actualSha256: '0'.repeat(64) },
    etag: null,
  })
  await expect(f.run()).rejects.toThrow('摘要')
  expect(f.request).toHaveBeenCalledTimes(1)
})
test('本地记录保存失败时不发出写请求，资格失效不消费迟到回执', async () => {
  const f = await fixture()
  await expect(
    resumeSourceUpload(
      f.state,
      () => Promise.reject(new Error('存储满')),
      () => true,
      () => {}
    )
  ).rejects.toThrow('存储满')
  expect(f.request).not.toHaveBeenCalled()
  let valid = true
  f.request.mockImplementation(() => {
    valid = false
    return Promise.resolve({ data: f.session(), etag: null })
  })
  await expect(
    resumeSourceUpload(
      f.state,
      f.persist,
      () => valid,
      () => {}
    )
  ).rejects.toThrow('资格')
  expect(f.fetch).not.toHaveBeenCalled()
})
test('首次明确拒绝允许结束，未确认写入不能被后续拒绝当作未发生', async () => {
  const f = await fixture()
  f.failSource(new ApiError(422, 'INVALID', '字段无效', null))
  await expect(f.run()).rejects.toThrow('字段无效')
  expect(f.state.sourceRejected).toBe(true)
  await expect(f.run()).rejects.toThrow('明确拒绝')
  expect(f.writes.filter((write) => write.path.endsWith('/documents'))).toHaveLength(1)
})

test('替换资料缺少ETag或上传期间修订变化时不提交新版本', async () => {
  const f = await fixture()
  f.ready()
  f.state.replacing = { id: 'original', revision: 1 }
  for (const current of [
    { data: { revision: 1 }, etag: null },
    { data: { revision: 2 }, etag: '"2"' },
  ]) {
    f.request.mockImplementation((path) =>
      Promise.resolve(path.startsWith('/uploads') ? { data: f.session(), etag: null } : current)
    )
    await expect(f.run()).rejects.toThrow('修订')
    expect(f.state.source).toBeUndefined()
  }
})

test('分片重叠或缺失时不上传原件', async () => {
  const f = await fixture()
  f.request.mockResolvedValue({
    data: {
      ...f.session(),
      parts: [
        {
          partNumber: 1,
          offsetBytes: 1,
          lengthBytes: f.state.blob.size,
          url: 'https://storage.test',
        },
      ],
    },
    etag: null,
  })
  await expect(f.run()).rejects.toThrow('分片范围')
  expect(f.fetch).not.toHaveBeenCalled()
})
