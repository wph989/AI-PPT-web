import { afterEach, describe, expect, it, vi } from 'vitest'
import type {
  Accepted,
  DeckImportRun,
  DocumentModel,
  ImportDecision,
  UploadSession,
} from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
import { PPTIST_IMPORT_PARSER, PPTIST_IMPORT_WARNINGS } from '../editor/pptist-import-contract'
import { fileSha256 } from '../shared/asset-upload'
import {
  deckImportMime,
  resumeDeckImport,
  submitDeckImportDecisions,
  type DeckImportState,
} from './deck-import'

afterEach(() => vi.restoreAllMocks())

async function fixture() {
  const blob = new Blob(['office-pptx'])
  const id = '00000000-0000-4000-8000-000000000001'
  const state: DeckImportState = {
    ownerId: id,
    blob,
    title: '外部修改版',
    input: {
      purpose: 'deck_import',
      filename: '外部修改版.pptx',
      mimeType: deckImportMime,
      sizeBytes: blob.size,
      sha256: await fileSha256(blob),
      visibility: 'private',
    },
    normalizedModel: { deckId: id, pages: [] } as unknown as DocumentModel,
    normalization: {
      parserId: PPTIST_IMPORT_PARSER.id,
      parserVersion: PPTIST_IMPORT_PARSER.version,
      warnings: [...PPTIST_IMPORT_WARNINGS],
    },
    createKey: 'original-create',
    completeKey: 'original-complete',
    importKey: 'original-import',
  }
  const upload: UploadSession = {
    id,
    status: 'uploading',
    expiresAt: '2030-01-01T00:00:00Z',
    parts: [
      { partNumber: 1, offsetBytes: 0, lengthBytes: blob.size, url: 'https://storage.test/part' },
    ],
    assetId: null,
    purpose: 'deck_import',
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
    resourceUrl: `/api/v1/deck-imports/${id}`,
  }
  const run = {
    id,
    revision: 1,
    taskId: id,
    sourceAssetId: id,
    state: 'completed',
    origin: {
      status: 'not_provided',
      originalDeckId: null,
      originalDeckVersionId: null,
      exportId: null,
      method: 'none',
      reason: null,
    },
    capabilityReport: null,
    differenceReportHash: null,
    differences: [],
    resultDeckId: id,
    resultDeckVersionId: id,
    failure: null,
    createdAt: '2030-01-01T00:00:00Z',
    updatedAt: '2030-01-01T00:00:00Z',
  } as DeckImportRun
  const sent: { path: string; key?: string; body?: unknown }[] = []
  const persist = vi.fn(async () => {
    await Promise.resolve()
  })
  const put = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(new Response('', { status: 200, headers: { etag: 'part-etag' } }))
  vi.spyOn(api, 'request').mockImplementation(async (path, options = {}) => {
    await Promise.resolve()
    if (options.method === 'POST')
      sent.push({ path, key: options.idempotencyKey, body: structuredClone(options.body) })
    if (path === '/uploads') return { data: upload, etag: null }
    if (path === `/uploads/${id}`) return { data: upload, etag: null }
    if (path === `/uploads/${id}/completion`) {
      upload.status = 'ready'
      upload.assetId = id
      upload.actualSha256 = state.input.sha256
      return { data: accepted, etag: null }
    }
    if (path === '/deck-imports') return { data: accepted, etag: null }
    if (path === `/deck-imports/${id}`) return { data: run, etag: '"1"' }
    throw new Error(`unexpected ${path}`)
  })
  return { state, upload, accepted, run, sent, persist, put }
}

describe('Office 修改版云端导入', () => {
  it('上传已验证 PPTX 后创建独立文稿，并复用固定请求身份', async () => {
    const f = await fixture()
    const result = await resumeDeckImport(f.state, f.persist, () => true, vi.fn())
    expect(result?.resultDeckId).toBe(f.run.resultDeckId)
    expect(f.state.importId).toBe(f.accepted.taskId)
    expect(f.state.parts).toEqual([{ partNumber: 1, etag: 'part-etag' }])
    expect(f.put).toHaveBeenCalledTimes(1)
    expect(f.sent.map((item) => item.path)).toEqual([
      '/uploads',
      `/uploads/${f.state.uploadId}/completion`,
      '/deck-imports',
    ])
    expect(f.sent[1]?.key).toBe('original-complete')
    expect(f.sent[2]?.key).toBe('original-import')
    expect(f.sent[2]?.body).toMatchObject({
      assetId: f.state.ownerId,
      title: f.state.title,
      originExportId: null,
      normalizedModel: f.state.normalizedModel,
      normalization: f.state.normalization,
    })
  })

  it('导入响应未知后重试仍发送同一冻结模型和解析器说明', async () => {
    const f = await fixture()
    f.state.uploadId = f.state.ownerId
    f.state.parts = [{ partNumber: 1, etag: 'part-etag' }]
    let first = true
    const requests: { key?: string; body?: unknown }[] = []
    vi.mocked(api.request).mockImplementation(async (path, options = {}) => {
      await Promise.resolve()
      if (path === `/uploads/${f.state.ownerId}`)
        return {
          data: {
            ...f.upload,
            status: 'ready',
            assetId: f.state.ownerId,
            actualSha256: f.state.input.sha256,
          },
          etag: null,
        }
      if (path === '/deck-imports') {
        requests.push({ key: options.idempotencyKey, body: structuredClone(options.body) })
        if (first) {
          first = false
          throw new TypeError('网络响应丢失')
        }
        return { data: f.accepted, etag: null }
      }
      if (path === `/deck-imports/${f.accepted.taskId}`) return { data: f.run, etag: '"1"' }
      throw new Error(`unexpected ${path}`)
    })
    await expect(resumeDeckImport(f.state, f.persist, () => true, vi.fn())).rejects.toThrow(
      '网络响应丢失'
    )
    await expect(resumeDeckImport(f.state, f.persist, () => true, vi.fn())).resolves.toEqual(f.run)
    expect(requests).toHaveLength(2)
    expect(requests[1]?.key).toBe(requests[0]?.key)
    expect(requests[1]?.body).toEqual(requests[0]?.body)
  })

  it('验证中只保留原上传，刷新后不重复上传即可继续创建', async () => {
    const f = await fixture()
    f.state.uploadId = f.state.ownerId
    f.state.parts = [{ partNumber: 1, etag: 'part-etag' }]
    f.state.importId = undefined
    const uploadRequest = vi.mocked(api.request)
    uploadRequest.mockImplementationOnce(async () => {
      await Promise.resolve()
      return {
        data: { ...f.upload, status: 'verifying' } as unknown as UploadSession,
        etag: null,
      }
    })
    await expect(resumeDeckImport(f.state, f.persist, () => true, vi.fn())).resolves.toBeNull()
    expect(f.put).not.toHaveBeenCalled()
  })

  it('原上传已失败时保存终止状态，允许界面清除恢复记录', async () => {
    const f = await fixture()
    f.state.uploadId = f.state.ownerId
    vi.mocked(api.request).mockImplementationOnce(async () => {
      await Promise.resolve()
      return {
        data: {
          ...f.upload,
          status: 'failed',
          failure: {
            stage: 'upload',
            code: 'UPLOAD_EXPIRED',
            retryable: false,
            message: '原文件上传已过期',
          },
        },
        etag: null,
      }
    })
    await expect(resumeDeckImport(f.state, f.persist, () => true, vi.fn())).rejects.toThrow(
      '原文件上传已过期'
    )
    expect(f.state.terminal).toEqual({
      stage: 'upload',
      code: 'UPLOAD_FAILED',
      message: '原文件上传已过期',
    })
  })

  it('恢复上传会话已不存在时保存终止状态，避免记录无法退出', async () => {
    const f = await fixture()
    f.state.uploadId = f.state.ownerId
    vi.mocked(api.request).mockRejectedValueOnce(
      new ApiError(410, 'UPLOAD_GONE', '原上传会话已过期', null)
    )
    await expect(resumeDeckImport(f.state, f.persist, () => true, vi.fn())).rejects.toThrow(
      '原上传会话已过期'
    )
    expect(f.state.terminal).toEqual({
      stage: 'upload',
      code: 'UPLOAD_GONE',
      message: '原上传会话已过期',
    })
  })

  it('创建上传被明确拒绝时保存终止状态', async () => {
    const f = await fixture()
    vi.mocked(api.request).mockRejectedValueOnce(
      new ApiError(422, 'UPLOAD_INPUT_INVALID', '上传参数无效', null)
    )
    await expect(resumeDeckImport(f.state, f.persist, () => true, vi.fn())).rejects.toThrow(
      '上传参数无效'
    )
    expect(f.state.terminal).toEqual({
      stage: 'upload',
      code: 'UPLOAD_INPUT_INVALID',
      message: '上传参数无效',
    })
  })

  it.each([undefined, true])(
    '本地容量预检失败保留模型、请求身份及既有发送状态 %s',
    async (attempted) => {
      const f = await fixture()
      f.state.uploadId = f.state.ownerId
      f.state.importAttempted = attempted
      f.upload.status = 'ready'
      f.upload.assetId = f.state.ownerId
      f.upload.actualSha256 = f.state.input.sha256
      const original = vi.mocked(api.request).getMockImplementation()!
      vi.mocked(api.request).mockImplementation(async (path, options) => {
        await Promise.resolve()
        if (path === '/deck-imports')
          throw new ApiError(413, 'REQUEST_TOO_LARGE', '请求超过容量预算', null, true)
        return original(path, options)
      })
      const model = structuredClone(f.state.normalizedModel)
      await expect(resumeDeckImport(f.state, f.persist, () => true, vi.fn())).rejects.toThrow(
        '请求超过容量预算'
      )
      expect(f.state.importAttempted).toBe(attempted)
      expect(f.state.normalizedModel).toEqual(model)
      expect(f.state.importKey).toBe('original-import')
      expect(f.state.importRejected).toBeUndefined()
      expect(f.state.terminal).toBeUndefined()
      expect(f.persist).toHaveBeenLastCalledWith()
    }
  )

  it('创建导入被明确拒绝时保存终止状态，不能无限重试同一记录', async () => {
    const f = await fixture()
    f.state.uploadId = f.state.ownerId
    f.state.parts = [{ partNumber: 1, etag: 'part-etag' }]
    vi.mocked(api.request).mockImplementation(async (path) => {
      await Promise.resolve()
      if (path === `/uploads/${f.state.ownerId}`)
        return {
          data: {
            ...f.upload,
            status: 'ready',
            assetId: f.state.ownerId,
            actualSha256: f.state.input.sha256,
          },
          etag: null,
        }
      if (path === '/deck-imports')
        throw new ApiError(422, 'IMPORT_ASSET_INVALID', '导入原件无效', null)
      throw new Error(`unexpected ${path}`)
    })
    await expect(resumeDeckImport(f.state, f.persist, () => true, vi.fn())).rejects.toThrow(
      '导入原件无效'
    )
    expect(f.state.importRejected).toBe(true)
    expect(f.state.terminal).toEqual({
      stage: 'import',
      code: 'IMPORT_ASSET_INVALID',
      message: '导入原件无效',
    })
  })

  it('重放已冻结的导入请求收到明确拒绝时也保存终止状态', async () => {
    const f = await fixture()
    f.state.uploadId = f.state.ownerId
    f.state.parts = [{ partNumber: 1, etag: 'part-etag' }]
    f.state.importAttempted = true
    vi.mocked(api.request).mockImplementation(async (path) => {
      await Promise.resolve()
      if (path === `/uploads/${f.state.ownerId}`)
        return {
          data: {
            ...f.upload,
            status: 'ready',
            assetId: f.state.ownerId,
            actualSha256: f.state.input.sha256,
          },
          etag: null,
        }
      if (path === '/deck-imports')
        throw new ApiError(409, 'IDEMPOTENCY_CONFLICT', '原导入请求已失效', null)
      throw new Error(`unexpected ${path}`)
    })
    await expect(resumeDeckImport(f.state, f.persist, () => true, vi.fn())).rejects.toThrow(
      '原导入请求已失效'
    )
    expect(f.state.importRejected).toBe(true)
    expect(f.state.terminal).toEqual({
      stage: 'import',
      code: 'IDEMPOTENCY_CONFLICT',
      message: '原导入请求已失效',
    })
  })

  it('刷新到其他决策阶段后清除旧决策，避免错误重放到新报告', async () => {
    const f = await fixture()
    f.state.importId = f.state.ownerId
    f.state.runEtag = '"1"'
    f.state.run = { ...f.run, state: 'awaiting_decision', differenceReportHash: 'a'.repeat(64) }
    f.state.decisionsKey = 'decision-key'
    f.state.decisions = {
      reportHash: 'a'.repeat(64),
      decisions: [
        {
          kind: 'remove_advanced_object',
          sourceObjectRef: 'slide-1#object-1',
          confirmed: true,
        },
      ],
    }
    f.state.decisionsAttempted = true
    await expect(resumeDeckImport(f.state, f.persist, () => true, vi.fn())).resolves.toEqual(f.run)
    expect(f.state.decisionsAttempted).toBeUndefined()
    expect(f.state.decisions).toBeUndefined()
    expect(f.state.decisionsKey).toBeUndefined()
  })

  it('决策响应未知后重试冻结原请求体，不把新选择塞进同一幂等键', async () => {
    const f = await fixture()
    f.state.importId = f.state.ownerId
    f.state.run = {
      ...f.run,
      state: 'awaiting_decision',
      differenceReportHash: 'a'.repeat(64),
    }
    f.state.runEtag = '"1"'
    const first: ImportDecision = {
      kind: 'remove_advanced_object',
      sourceObjectRef: 'slide-1#object-1',
      confirmed: true,
    }
    const second: ImportDecision = {
      kind: 'remove_advanced_object',
      sourceObjectRef: 'slide-1#object-2',
      confirmed: true,
    }
    const sent: { key?: string; body?: unknown }[] = []
    vi.mocked(api.request).mockImplementation(async (path, options = {}) => {
      await Promise.resolve()
      if (!path.endsWith('/decisions')) throw new Error(`unexpected ${path}`)
      sent.push({ key: options.idempotencyKey, body: structuredClone(options.body) })
      if (sent.length === 1) throw new TypeError('网络响应丢失')
      return {
        data: { ...f.run, state: 'compiling', revision: 2 },
        etag: '"2"',
      }
    })
    await expect(
      submitDeckImportDecisions(f.state, [first], f.persist, () => true)
    ).rejects.toThrow('网络响应丢失')
    expect(f.state.decisionsAttempted).toBe(true)
    await submitDeckImportDecisions(f.state, [second], f.persist, () => true)
    expect(sent).toHaveLength(2)
    expect(sent[1]?.key).toBe(sent[0]?.key)
    expect(sent[1]?.body).toEqual(sent[0]?.body)
    expect(f.state.decisionsAttempted).toBeUndefined()
    expect(f.state.decisions).toBeUndefined()
  })
})
