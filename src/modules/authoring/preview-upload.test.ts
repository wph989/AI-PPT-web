import { afterEach, describe, expect, it, vi } from 'vitest'
import type { UploadSession } from '@aippt/protocol/types'
import { api } from '../shared/api'
import { resumePreviewUpload, type PendingPreview } from './preview-upload'

function pending(): PendingPreview {
  return {
    createKey: 'original-create',
    completeKey: 'original-complete',
    candidateKey: 'original-candidate',
    input: {
      purpose: 'page_preview',
      filename: 'page.png',
      mimeType: 'image/png',
      sizeBytes: 3,
      sha256: 'a'.repeat(64),
    },
    candidate: {} as PendingPreview['candidate'],
    uploadId: 'upload-id',
    parts: [{ partNumber: 1, etag: '"original-etag"' }],
  }
}
function session(status: UploadSession['status']): UploadSession {
  return {
    id: 'upload-id',
    status,
    parts: [],
    assetId: status === 'ready' ? 'asset-id' : null,
  } as UploadSession
}
afterEach(() => vi.restoreAllMocks())

describe('页面PNG上传恢复', () => {
  it('完成响应丢失后核对后台状态，不重传文件或重复完成', async () => {
    const command = pending()
    const request = vi
      .spyOn(api, 'request')
      .mockResolvedValue({ data: session('verifying'), etag: null })
    const fetch = vi.spyOn(globalThis, 'fetch')
    await expect(
      resumePreviewUpload(
        command,
        null,
        () => {},
        () => true
      )
    ).rejects.toThrow('后台验证')
    expect(fetch).not.toHaveBeenCalled()
    expect(request.mock.calls.every(([, options]) => !options?.method)).toBe(true)
    request.mockResolvedValue({ data: session('ready'), etag: null })
    await expect(
      resumePreviewUpload(
        command,
        null,
        () => {},
        () => true
      )
    ).resolves.toBe('asset-id')
    expect(command.completeKey).toBe('original-complete')
  })

  it('完成失败保留原分片、键和正文，再次核对后重放同一请求', async () => {
    const command = pending()
    const request = vi
      .spyOn(api, 'request')
      .mockResolvedValueOnce({ data: session('uploading'), etag: null })
      .mockRejectedValueOnce(new Error('响应丢失'))
    await expect(
      resumePreviewUpload(
        command,
        null,
        () => {},
        () => true
      )
    ).rejects.toThrow('响应丢失')
    const first = request.mock.calls[1]
    request
      .mockResolvedValueOnce({ data: session('uploading'), etag: null })
      .mockResolvedValueOnce({ data: {}, etag: null })
      .mockResolvedValueOnce({ data: session('ready'), etag: null })
    await expect(
      resumePreviewUpload(
        command,
        null,
        () => {},
        () => true
      )
    ).resolves.toBe('asset-id')
    expect(request.mock.calls[3]).toEqual(first)
    expect(first[1]?.idempotencyKey).toBe('original-complete')
  })

  it('上传状态返回时权限或页代次已变化，不继续完成请求', async () => {
    let allowed = true
    const request = vi.spyOn(api, 'request').mockImplementation(() => {
      allowed = false
      return Promise.resolve({ data: session('uploading'), etag: null })
    })
    await expect(
      resumePreviewUpload(
        pending(),
        null,
        () => {},
        () => allowed
      )
    ).rejects.toThrow('页面或权限已变化')
    expect(request).toHaveBeenCalledTimes(1)
  })
})
