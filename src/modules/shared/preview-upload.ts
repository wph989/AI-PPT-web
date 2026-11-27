import type { UploadSession } from '@aippt/protocol/types'
import { api } from './api'
import { fileSha256, putUploadParts, verifyUploadSession, type AssetUpload } from './asset-upload'

export interface PreviewUpload extends AssetUpload {
  workspaceId?: string
  assetId?: string
}

/** 上传与完成请求分别保留身份；先核对上传状态，禁止向已完成上传再次PUT。 */
export async function resumePreviewUpload(
  command: PreviewUpload,
  blob: Blob | null,
  persist: () => void | Promise<void>,
  valid: () => boolean
): Promise<string> {
  const context = command.workspaceId ? { workspaceId: command.workspaceId } : {}
  const check = () => {
    if (!valid()) throw new Error('页面或权限已变化，请重新读取当前预览。')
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
  verifyUploadSession(upload, command)
  command.uploadId = upload.id
  await persist()
  check()
  if (upload.status === 'ready') return upload.assetId
  if (['failed', 'expired'].includes(upload.status))
    throw new Error(upload.failure?.message ?? '页面预览验证失败。')
  if (upload.status === 'uploading' && !command.parts) {
    if (!blob) throw new Error('需要重新准备原页面预览后继续上传。')
    if (blob.size !== command.input.sizeBytes || (await fileSha256(blob)) !== command.input.sha256)
      throw new Error('当前预览与原上传不同，不能覆盖原请求；请重新读取原草稿预览。')
    check()
    command.parts = await putUploadParts(blob, upload.parts, check, {
      errorMessage: () => '页面预览上传失败或存储未返回ETag。',
    })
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
  verifyUploadSession(upload, command)
  if (upload.status === 'ready') return upload.assetId
  if (['failed', 'expired'].includes(upload.status))
    throw new Error(upload.failure?.message ?? '页面预览验证失败。')
  // 后台验证不是前端超时失败；保留完成请求，用户可核对且无需重复PUT文件。
  throw new Error('页面预览仍在后台验证，请稍后核对原上传。')
}
