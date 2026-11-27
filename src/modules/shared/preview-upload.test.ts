import { afterEach, describe, expect, it, vi } from 'vitest'
import type { UploadSession } from '@aippt/protocol/types'
import { api } from './api'
import { fileSha256 } from './asset-upload'
import { resumePreviewUpload, type PreviewUpload } from './preview-upload'

function pending(purpose: 'page_preview' | 'template_preview' = 'page_preview'): PreviewUpload {
  return {
    createKey: 'original-create',
    completeKey: 'original-complete',
    input: {
      purpose,
      filename: 'page.png',
      mimeType: 'image/png',
      sizeBytes: 3,
      sha256: 'a'.repeat(64),
    },
    uploadId: 'upload-id',
    parts: [{ partNumber: 1, etag: '"original-etag"' }],
  }
}
function session(
  status: UploadSession['status'],
  patch: Partial<UploadSession> = {}
): UploadSession {
  return {
    id: 'upload-id',
    status,
    parts: [],
    purpose: 'page_preview',
    expiresAt: '2030-01-01T00:00:00Z',
    assetId: status === 'ready' ? 'asset-id' : null,
    actualSha256: status === 'ready' ? 'a'.repeat(64) : null,
    revision: 1,
    taskId: null,
    failure: null,
    configVersion: 1,
    pagePreview: null,
    ...patch,
  }
}
afterEach(() => vi.restoreAllMocks())

describe('页面及模板PNG上传恢复', () => {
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

  it.each(['page_preview', 'template_preview'] as const)(
    '%s拒绝其他上传、其他用途或不同摘要的就绪回执',
    async (purpose) => {
      const command = pending(purpose)
      const save = vi.fn()
      const request = vi.spyOn(api, 'request')
      for (const patch of [
        { id: 'other-upload' },
        { purpose: 'deck_import' as const },
        { actualSha256: 'b'.repeat(64) },
      ]) {
        request.mockResolvedValue({ data: session('ready', { purpose, ...patch }), etag: null })
        await expect(resumePreviewUpload(command, null, save, () => true)).rejects.toThrow('不一致')
      }
      expect(save).not.toHaveBeenCalled()
      expect(command.uploadId).toBe('upload-id')
    }
  )

  it('后续分片留有空隙时不发送首片，也不提交完成请求', async () => {
    const blob = new Blob(['abc'])
    const command = pending()
    delete command.parts
    command.input.sha256 = await fileSha256(blob)
    const request = vi.spyOn(api, 'request').mockResolvedValue({
      data: session('uploading', {
        parts: [
          { partNumber: 1, offsetBytes: 0, lengthBytes: 1, url: 'https://storage.test/first' },
          { partNumber: 2, offsetBytes: 2, lengthBytes: 1, url: 'https://storage.test/second' },
        ],
      }),
      etag: null,
    })
    const put = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null))
    await expect(
      resumePreviewUpload(
        command,
        blob,
        () => {},
        () => true
      )
    ).rejects.toThrow('分片范围不完整')
    expect(put).not.toHaveBeenCalled()
    expect(request).toHaveBeenCalledTimes(1)
    expect(command.parts).toBeUndefined()
  })
})
