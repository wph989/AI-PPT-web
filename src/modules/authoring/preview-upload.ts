import type { SubmitPageCandidate, UploadInput, UploadSession } from '@aippt/protocol/types'
import { api } from '../shared/api'

export interface PendingFileUpload {
  input: UploadInput
  createKey: string
  completeKey: string
  workspaceId?: string
  assetId?: string
  uploadId?: string
  parts?: { partNumber: number; etag: string }[]
}

export interface PendingPreview extends PendingFileUpload {
  candidateKey: string
  candidate: Omit<SubmitPageCandidate, 'previewUploadId'>
}

/** 上传与完成请求分别保留身份；先核对上传状态，禁止向已完成上传再次PUT。 */
export async function resumePreviewUpload(
  command: PendingFileUpload,
  blob: Blob | null,
  persist: () => void | Promise<void>,
  valid: () => boolean
): Promise<string> {
  const context = command.workspaceId ? { workspaceId: command.workspaceId } : {}
  const check = () => {
    if (!valid()) throw new Error('页面或权限已变化，请重新读取当前草稿。')
  }
  check()
  let upload = command.uploadId
    ? (
        await api.request<UploadSession>(`/uploads/${command.uploadId}`, {
          schema: 'UploadSession',
          ...context,
        })
      ).data
    : (
        await api.request<UploadSession>('/uploads', {
          method: 'POST',
          body: command.input,
          idempotencyKey: command.createKey,
          schema: 'UploadSession',
          ...context,
        })
      ).data
  check()
  command.uploadId = upload.id
  await persist()
  if (upload.status === 'ready' && upload.assetId) return upload.assetId
  if (['failed', 'expired'].includes(upload.status))
    throw new Error(upload.failure?.message ?? '页面预览验证失败。')
  if (upload.status === 'uploading' && !command.parts) {
    if (!blob) throw new Error('需要重新准备原页面预览后继续上传。')
    const bytes = await blob.arrayBuffer()
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (byte) =>
      byte.toString(16).padStart(2, '0')
    ).join('')
    check()
    if (hash !== command.input.sha256)
      throw new Error('当前预览与原上传不同，不能覆盖原请求；请重新读取原草稿预览。')
    const parts: { partNumber: number; etag: string }[] = []
    for (const part of upload.parts) {
      check()
      const response = await fetch(part.url, {
        method: 'PUT',
        body: bytes.slice(part.offsetBytes, part.offsetBytes + part.lengthBytes),
        credentials: 'omit',
        redirect: 'error',
      })
      check()
      const etag = response.headers.get('etag')
      if (!response.ok || !etag) throw new Error('页面预览上传失败或存储未返回ETag。')
      parts.push({ partNumber: part.partNumber, etag })
    }
    command.parts = parts
    await persist()
  }
  if (upload.status === 'uploading') {
    if (!command.parts) throw new Error('原上传分片回执缺失，请核对上传状态。')
    check()
    await api.request(`/uploads/${upload.id}/completion`, {
      method: 'POST',
      body: { sha256: command.input.sha256, parts: command.parts },
      idempotencyKey: command.completeKey,
      schema: 'Accepted',
      ...context,
    })
  }
  check()
  upload = (
    await api.request<UploadSession>(`/uploads/${upload.id}`, {
      schema: 'UploadSession',
      ...context,
    })
  ).data
  check()
  if (upload.status === 'ready' && upload.assetId) return upload.assetId
  if (['failed', 'expired'].includes(upload.status))
    throw new Error(upload.failure?.message ?? '页面预览验证失败。')
  // 后台验证不是前端超时失败；保留完成请求，用户可核对且无需重复PUT文件。
  throw new Error('页面预览仍在后台验证，请稍后核对原上传。')
}
