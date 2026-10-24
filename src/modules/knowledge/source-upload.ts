import type {
  Accepted,
  SourceDocument,
  SourceInput,
  UploadInput,
  UploadSession,
} from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'

export interface SourceUpload {
  ownerId: string
  knowledgeId: string
  workspaceId: string | null
  blob: Blob
  input: UploadInput
  title: string
  replacing: { id: string; revision: number } | null
  createKey: string
  completeKey: string
  sourceKey: string
  uploadId?: string
  parts?: { partNumber: number; etag: string }[]
  source?: SourceInput
  etag?: string
  accepted?: Accepted
  sourceAttempted?: boolean
  sourceRejected?: boolean
  // 本地记录修订用于拒绝其他标签页持有的旧快照，不参与服务端幂等请求。
  recoveryRevision?: number
}

export async function sourceDigest(blob: Blob): Promise<string> {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())),
    (byte) => byte.toString(16).padStart(2, '0')
  ).join('')
}

/** 原件、范围和写入身份先落盘；断线后从服务端状态接续，避免重建上传或重复登记资料。 */
export async function resumeSourceUpload(
  state: SourceUpload,
  persist: () => Promise<void>,
  valid: () => boolean,
  progress: (message: string, uploaded?: number) => void
): Promise<Accepted | null> {
  const check = () => {
    if (!valid()) throw new Error('资料上传资格已变化，请重新打开知识库。')
  }
  const save = async () => {
    check()
    await persist()
    check()
  }
  const scope = state.workspaceId ? { workspaceId: state.workspaceId } : {}
  await save()
  if (state.accepted) return state.accepted
  if (state.sourceRejected) throw new Error('资料登记已被明确拒绝，请结束本次上传后重新准备。')
  progress('正在核对原上传…')
  let upload = (
    await api.request<UploadSession>(state.uploadId ? `/uploads/${state.uploadId}` : '/uploads', {
      ...scope,
      schema: 'UploadSession',
      ...(!state.uploadId
        ? { method: 'POST' as const, body: state.input, idempotencyKey: state.createKey }
        : {}),
    })
  ).data
  check()
  const verify = () => {
    if (upload.purpose !== 'source' || (state.uploadId && upload.id !== state.uploadId))
      throw new Error('上传回执与原资料不一致。')
    if (['failed', 'expired'].includes(upload.status))
      throw new Error(upload.failure?.message ?? '原上传已失败或到期，请结束本次上传。')
    if (
      upload.status === 'ready' &&
      (!upload.assetId ||
        upload.actualSha256 !== state.input.sha256 ||
        (state.source && state.source.assetId !== upload.assetId))
    )
      throw new Error('已验证原件的摘要或资产身份不一致，不能登记资料。')
  }
  verify()
  state.uploadId = upload.id
  await save()
  if (upload.status === 'uploading') {
    if (!state.parts) {
      if (
        state.blob.size !== state.input.sizeBytes ||
        (await sourceDigest(state.blob)) !== state.input.sha256
      )
        throw new Error('本地原件与原上传摘要不一致。')
      check()
      let offset = 0
      for (const [index, part] of upload.parts.entries()) {
        if (part.partNumber !== index + 1 || part.offsetBytes !== offset || part.lengthBytes <= 0)
          throw new Error('原件上传分片范围不完整。')
        offset += part.lengthBytes
      }
      if (offset !== state.blob.size) throw new Error('原件上传分片范围不完整。')
      const parts: NonNullable<SourceUpload['parts']> = []
      let uploaded = 0
      for (const part of upload.parts) {
        check()
        progress('上传原件分片…', uploaded)
        const response = await fetch(part.url, {
          method: 'PUT',
          body: state.blob.slice(part.offsetBytes, part.offsetBytes + part.lengthBytes),
          credentials: 'omit',
          redirect: 'error',
        })
        check()
        if (!response.ok)
          throw new Error(`原件分片上传失败（HTTP ${response.status}），请核对原上传重试。`)
        const etag = response.headers.get('etag')
        if (!etag) throw new Error('原件已上传，但无法读取ETag，请检查存储跨域响应头后核对原上传。')
        parts.push({ partNumber: part.partNumber, etag })
        uploaded += part.lengthBytes
      }
      state.parts = parts
      await save()
    }
    await api.request(`/uploads/${upload.id}/completion`, {
      ...scope,
      method: 'POST',
      body: { sha256: state.input.sha256, parts: state.parts },
      idempotencyKey: state.completeKey,
      schema: 'Accepted',
    })
    check()
  }
  if (upload.status !== 'ready') {
    upload = (
      await api.request<UploadSession>(`/uploads/${upload.id}`, {
        ...scope,
        schema: 'UploadSession',
      })
    ).data
    check()
    verify()
  }
  if (upload.status !== 'ready') {
    progress('原件正在后台验证，请稍后核对。')
    return null
  }
  if (!state.source) {
    if (state.replacing) {
      const current = await api.request<SourceDocument>(`/source-documents/${state.replacing.id}`, {
        ...scope,
        schema: 'SourceDocument',
      })
      check()
      if (current.data.revision !== state.replacing.revision || !current.etag)
        throw new Error('资料在上传期间已更新或缺少修订回执，请先核对当前版本。')
      state.etag = current.etag
    }
    state.source = { assetId: upload.assetId!, title: state.title }
    await save()
  }
  progress('正在核对资料受理结果…')
  const replaying = state.sourceAttempted === true
  state.sourceAttempted = true
  await save()
  try {
    const result = (
      await api.request<Accepted>(
        state.replacing
          ? `/source-documents/${state.replacing.id}/versions`
          : `/knowledge-bases/${state.knowledgeId}/documents`,
        {
          ...scope,
          method: 'POST',
          body: state.source,
          idempotencyKey: state.sourceKey,
          ...(state.etag ? { etag: state.etag } : {}),
          schema: 'Accepted',
        }
      )
    ).data
    check()
    state.accepted = result
    await save()
    return result
  } catch (failure) {
    // 只有首次明确拒绝能结束；未知请求重放的冲突不能证明之前没有成功。
    if (
      !replaying &&
      failure instanceof ApiError &&
      failure.status >= 400 &&
      failure.status < 500 &&
      ![401, 403, 408, 429].includes(failure.status)
    ) {
      check()
      state.sourceRejected = true
      await save()
    }
    throw failure
  }
}
