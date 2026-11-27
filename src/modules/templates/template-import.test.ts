import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Accepted, UploadSession } from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
import { fileSha256 } from '../shared/asset-upload'
import { resumeTemplateImport, templateMime, type TemplateImport } from './template-import'

afterEach(() => vi.restoreAllMocks())
async function fixture() {
  const blob = new Blob(['original-template'])
  const id = '00000000-0000-4000-8000-000000000001'
  const state: TemplateImport = {
    ownerId: id,
    blob,
    name: '品牌模板',
    aspectRatio: '16:9',
    input: {
      purpose: 'template',
      filename: 'brand.pptx',
      mimeType: templateMime,
      sizeBytes: blob.size,
      sha256: await fileSha256(blob),
      visibility: 'private',
      workspaceId: null,
    },
    createKey: 'original-create',
    completeKey: 'original-complete',
    templateKey: 'original-template',
  }
  const upload: UploadSession = {
    id,
    status: 'uploading',
    expiresAt: '2030-01-01T00:00:00Z',
    parts: [
      { partNumber: 1, offsetBytes: 0, lengthBytes: blob.size, url: 'https://storage.test/part' },
    ],
    assetId: null,
    purpose: 'template',
    revision: 1,
    taskId: null,
    failure: null,
    configVersion: 1,
    actualSha256: null,
    pagePreview: null,
  }
  const accepted: Accepted = {
    requestId: id,
    resourceId: id,
    taskId: id,
    statusUrl: `/api/v1/tasks/${id}`,
    resourceUrl: `/api/v1/templates/${id}`,
  }
  let allowed = true,
    loseCompletion = false,
    failTemplate = 0,
    loseCreate = false
  const sent: { path: string; body: unknown; key?: string }[] = []
  const saved: TemplateImport[] = []
  const persist = vi.fn(async () => {
    await Promise.resolve()
    saved.push(structuredClone(state))
  })
  const put = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(() =>
      Promise.resolve(new Response('', { status: 200, headers: { etag: 'part-original' } }))
    )
  vi.spyOn(api, 'request').mockImplementation(async (path, options = {}) => {
    await Promise.resolve()
    if (options.method === 'POST') {
      expect(saved.length).toBeGreaterThan(0)
      sent.push({ path, body: structuredClone(options.body), key: options.idempotencyKey })
    }
    if (path === '/uploads' && loseCreate) {
      loseCreate = false
      throw new TypeError('create response lost')
    }
    if (path.endsWith('/completion')) {
      expect(saved.at(-1)?.parts).toEqual([{ partNumber: 1, etag: 'part-original' }])
      upload.status = 'ready'
      upload.assetId = id
      upload.actualSha256 = state.input.sha256
      if (loseCompletion) throw new TypeError('completion response lost')
      return { data: accepted, etag: null }
    }
    if (path === '/templates') {
      expect(saved.at(-1)?.template).toEqual(options.body)
      if (failTemplate-- > 0) throw new ApiError(502, 'RESPONSE_INVALID', 'unknown', null)
      return { data: accepted, etag: null }
    }
    return { data: structuredClone(upload), etag: null }
  })
  const run = () => resumeTemplateImport(state, persist, () => allowed, vi.fn())
  return {
    state,
    upload,
    accepted,
    sent,
    saved,
    persist,
    put,
    run,
    revoke: () => {
      allowed = false
    },
    loseCompletion: () => {
      loseCompletion = true
    },
    failTemplate: () => {
      failTemplate = 2
    },
    loseCreate: () => {
      loseCreate = true
    },
  }
}

describe('模板原件上传与未知恢复', () => {
  it.each([408, 429])('模板受理HTTP %s保留原键，不能当作明确拒绝', async (status) => {
    const f = await fixture()
    f.upload.status = 'ready'
    f.upload.assetId = f.upload.id
    f.upload.actualSha256 = f.state.input.sha256
    f.state.uploadId = f.upload.id
    const original = vi.mocked(api.request).getMockImplementation()!
    let attempted = false
    vi.mocked(api.request).mockImplementation((path, options) => {
      if (path === '/templates' && !attempted) {
        attempted = true
        return Promise.reject(new ApiError(status, 'TEMPORARY', '受理结果待核对', null))
      }
      return original(path, options)
    })
    await expect(f.run()).rejects.toThrow('受理结果待核对')
    expect(f.state.templateRejected).not.toBe(true)
    expect(f.state.templateAttempted).toBe(true)
    expect(await f.run()).toEqual(f.accepted)
    expect(f.sent.at(-1)?.key).toBe('original-template')
  })
  it('存储空间404不误报为ETag缺失，修复后沿用原上传和请求键继续', async () => {
    const f = await fixture()
    f.put.mockResolvedValueOnce(new Response('', { status: 404 }))
    await expect(f.run()).rejects.toThrow('上传空间是否已初始化')
    expect(f.state.uploadId).toBe(f.upload.id)
    expect(f.state.parts).toBeUndefined()
    expect(f.sent.some((request) => request.path.endsWith('/completion'))).toBe(false)
    expect(await f.run()).toEqual(f.accepted)
    expect(f.sent.filter((request) => request.path === '/uploads')).toHaveLength(1)
    expect(f.sent.find((request) => request.path.endsWith('/completion'))?.key).toBe(
      'original-complete'
    )
  })
  it('PUT成功但ETag未暴露时保留原请求，不提交完成或创建模板', async () => {
    const f = await fixture()
    f.put.mockResolvedValueOnce(new Response('', { status: 200 }))
    await expect(f.run()).rejects.toThrow('存储跨域响应头')
    expect(f.state.uploadId).toBe(f.upload.id)
    expect(f.state.parts).toBeUndefined()
    expect(f.sent.some((request) => request.path.endsWith('/completion'))).toBe(false)
    expect(f.sent.some((request) => request.path === '/templates')).toBe(false)
  })
  it('先持久化原身份与分片回执；完成响应丢失后先读ready，不再PUT或完成', async () => {
    const f = await fixture()
    f.loseCompletion()
    await expect(f.run()).rejects.toThrow('completion response lost')
    expect(await f.run()).toEqual(f.accepted)
    expect(f.put).toHaveBeenCalledTimes(1)
    expect(f.sent.filter((request) => request.path.endsWith('/completion'))).toHaveLength(1)
    expect(f.state.template?.assetId).toBe(f.upload.assetId)
  })
  it('上传创建和模板受理的未知响应均复用各自原键与冻结正文', async () => {
    const f = await fixture()
    f.loseCreate()
    await expect(f.run()).rejects.toThrow('create response lost')
    f.failTemplate()
    await expect(f.run()).rejects.toThrow('unknown')
    await expect(f.run()).rejects.toThrow('unknown')
    expect(await f.run()).toEqual(f.accepted)
    const creates = f.sent.filter((item) => item.path === '/uploads')
    expect(creates).toHaveLength(2)
    expect(creates[1]).toEqual(creates[0])
    const templates = f.sent.filter((item) => item.path === '/templates')
    expect(templates).toHaveLength(3)
    expect(templates[1]).toEqual(templates[0])
    expect(templates[2]).toEqual(templates[0])
  })
  it('验证中只读取状态，未ready不得创建模板', async () => {
    const f = await fixture()
    f.upload.status = 'verifying'
    f.state.uploadId = f.upload.id
    expect(await f.run()).toBeNull()
    expect(f.sent).toEqual([])
    expect(f.put).not.toHaveBeenCalled()
  })
  it.each(['digest', 'purpose', 'failed', 'parts'] as const)(
    '拒绝不一致或失败回执：%s',
    async (problem) => {
      const f = await fixture()
      if (problem === 'digest') {
        f.upload.status = 'ready'
        f.upload.assetId = f.upload.id
        f.upload.actualSha256 = 'f'.repeat(64)
      }
      if (problem === 'purpose') f.upload.purpose = 'source'
      if (problem === 'failed') f.upload.status = 'failed'
      if (problem === 'parts') f.upload.parts[0]!.lengthBytes--
      await expect(f.run()).rejects.toThrow()
      expect(f.sent.filter((item) => item.path === '/templates')).toEqual([])
      expect(f.put).not.toHaveBeenCalled()
    }
  )
  it('文件被替换、存储失败或响应后撤权均不继续外发', async () => {
    const f = await fixture()
    f.state.blob = new Blob(['replacement'])
    await expect(f.run()).rejects.toThrow('摘要不同')
    expect(f.put).not.toHaveBeenCalled()
    f.persist.mockRejectedValueOnce(new Error('quota exceeded'))
    const count = f.sent.length
    await expect(f.run()).rejects.toThrow('quota exceeded')
    expect(f.sent).toHaveLength(count)
    f.persist.mockImplementationOnce(async () => {
      await Promise.resolve()
      f.revoke()
    })
    await expect(f.run()).rejects.toThrow('资格已变化')
    expect(f.sent).toHaveLength(count)
  })
  it('分片响应返回前撤权，不提交完成或创建模板', async () => {
    const f = await fixture()
    f.put.mockImplementationOnce(() => {
      f.revoke()
      return Promise.resolve(new Response('', { status: 200, headers: { etag: 'late-part' } }))
    })
    await expect(f.run()).rejects.toThrow('资格已变化')
    expect(f.sent.map((item) => item.path)).toEqual(['/uploads'])
    expect(f.state.parts).toBeUndefined()
  })
  it.each([false, true])(
    '首次明确拒绝可结束，已有未知请求不能因重放拒绝丢弃：unknown=%s',
    async (unknown) => {
      const f = await fixture()
      if (unknown) {
        f.failTemplate()
        await expect(f.run()).rejects.toThrow('unknown')
      }
      f.upload.status = 'ready'
      f.upload.assetId = f.upload.id
      f.upload.actualSha256 = f.state.input.sha256
      // 上传状态核对成功，模板写入才明确拒绝。
      vi.mocked(api.request)
        .mockReset()
        .mockImplementation((path) =>
          path === '/templates'
            ? Promise.reject(new ApiError(422, 'REJECTED', 'template rejected', null))
            : Promise.resolve({ data: structuredClone(f.upload), etag: null })
        )
      await expect(f.run()).rejects.toThrow('template rejected')
      expect(f.state.templateRejected === true).toBe(!unknown)
    }
  )
})
