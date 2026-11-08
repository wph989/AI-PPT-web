import type { Accepted, TemplateInput, UploadInput, UploadSession } from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'

export const templateMime =
  'application/vnd.openxmlformats-officedocument.presentationml.presentation'
export class TemplateUploadTerminatedError extends Error {}
export interface TemplateUpload {
  ownerId: string
  blob: Blob
  input: UploadInput
  createKey: string
  completeKey: string
  uploadId?: string
  parts?: { partNumber: number; etag: string }[]
}
export interface TemplateImport extends TemplateUpload {
  name: string
  aspectRatio: TemplateInput['aspectRatio']
  templateKey: string
  template?: TemplateInput
  templateAttempted?: boolean
  templateRejected?: boolean
  accepted?: Accepted
}

export async function templateSha256(blob: Blob): Promise<string> {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())),
    (byte) => byte.toString(16).padStart(2, '0')
  ).join('')
}

/** 每次恢复先读真实上传状态；后台验证中只核对，不重复PUT或提交完成。 */
export async function resumeTemplateUpload(
  state: TemplateUpload,
  persist: () => Promise<void>,
  valid: () => boolean,
  progress: (text: string) => void
): Promise<string | null> {
  const check = () => {
    if (!valid()) throw new Error('模板导入资格已变化，请重新打开页面。')
  }
  const save = async () => {
    check()
    await persist()
    check()
  }
  check()
  await save()
  const workspaceId = state.input.workspaceId ?? undefined
  progress('正在核对原上传…')
  let upload = (
    state.uploadId
      ? await api.request<UploadSession>(`/uploads/${state.uploadId}`, {
          schema: 'UploadSession',
          workspaceId,
        })
      : await api.request<UploadSession>('/uploads', {
          method: 'POST',
          body: state.input,
          idempotencyKey: state.createKey,
          schema: 'UploadSession',
          workspaceId,
        })
  ).data
  check()
  const verify = () => {
    if (upload.purpose !== 'template' || (state.uploadId && upload.id !== state.uploadId))
      throw new Error('上传回执与原模板不一致，不能继续。')
    if (['failed', 'expired'].includes(upload.status))
      throw new TemplateUploadTerminatedError(
        upload.failure?.message ?? '原模板上传已失败或到期，请结束本次操作后重试。'
      )
    if (
      upload.status === 'ready' &&
      (!upload.assetId || upload.actualSha256 !== state.input.sha256)
    )
      throw new Error('已验证原件的摘要或资产身份不一致，不能创建模板。')
  }
  verify()
  state.uploadId = upload.id
  await save()
  if (upload.status === 'uploading' && !state.parts) {
    if (
      state.blob.size !== state.input.sizeBytes ||
      (await templateSha256(state.blob)) !== state.input.sha256
    )
      throw new Error('本地原件与原上传摘要不同，不能替换文件重试。')
    check()
    // 服务端分片必须恰好覆盖原件；错误回执不能造成缺页或重复上传区间。
    let offset = 0
    const numbers = new Set<number>()
    for (const part of upload.parts) {
      if (
        part.offsetBytes !== offset ||
        part.lengthBytes <= 0 ||
        numbers.has(part.partNumber) ||
        part.partNumber !== numbers.size + 1
      )
        throw new Error('上传分片范围不完整，请核对原上传。')
      numbers.add(part.partNumber)
      offset += part.lengthBytes
    }
    if (offset !== state.blob.size) throw new Error('上传分片范围不完整，请核对原上传。')
    const parts: NonNullable<TemplateImport['parts']> = []
    for (const part of upload.parts) {
      check()
      progress(`正在上传原件 ${parts.length + 1}/${upload.parts.length}…`)
      const response = await fetch(part.url, {
        method: 'PUT',
        body: state.blob.slice(part.offsetBytes, part.offsetBytes + part.lengthBytes),
        credentials: 'omit',
        redirect: 'error',
      })
      check()
      // 存储拒绝请求时通常没有ETag，先报告HTTP状态，避免误导成浏览器响应头问题。
      if (!response.ok)
        throw new Error(
          response.status === 404
            ? '原件上传失败（HTTP 404），请联系管理员检查上传空间是否已初始化，再核对原上传重试。'
            : `原件分片上传失败（HTTP ${response.status}），请核对原上传后重试。`
        )
      const etag = response.headers.get('etag')
      if (!etag)
        throw new Error('原件已上传，但无法读取ETag，请联系管理员检查存储跨域响应头后核对原上传。')
      parts.push({ partNumber: part.partNumber, etag })
    }
    state.parts = parts
    await save()
  }
  if (upload.status === 'uploading') {
    progress('正在提交原件验证…')
    check()
    await api.request(`/uploads/${upload.id}/completion`, {
      method: 'POST',
      body: { sha256: state.input.sha256, parts: state.parts },
      idempotencyKey: state.completeKey,
      schema: 'Accepted',
      workspaceId,
    })
    check()
  }
  if (upload.status !== 'ready') {
    upload = (
      await api.request<UploadSession>(`/uploads/${upload.id}`, {
        schema: 'UploadSession',
        workspaceId,
      })
    ).data
    check()
    verify()
  }
  if (upload.status !== 'ready') {
    progress('原件正在后台隔离验证，请稍后核对。')
    return null
  }
  return upload.assetId!
}

/** 模板初次导入与在线调整复用同一原件上传协议，创建动作仍分别绑定各自的永久幂等请求。 */
export async function resumeTemplateImport(
  state: TemplateImport,
  persist: () => Promise<void>,
  valid: () => boolean,
  progress: (text: string) => void
): Promise<Accepted | null> {
  const check = () => {
    if (!valid()) throw new Error('模板导入资格已变化，请重新打开页面。')
  }
  const save = async () => {
    check()
    await persist()
    check()
  }
  check()
  await save()
  if (state.accepted) return state.accepted
  if (state.templateRejected) throw new Error('模板创建已被明确拒绝，请结束本次导入后重新准备。')
  const assetId = await resumeTemplateUpload(state, persist, valid, progress)
  if (!assetId) return null
  if (state.template && state.template.assetId !== assetId)
    throw new Error('模板请求与原上传资产不一致。')
  // 模板写入前冻结正文并落盘，响应丢失后同键重放，不能产生第二个模板。
  state.template ??= {
    name: state.name,
    assetId,
    aspectRatio: state.aspectRatio,
    visibility: 'private',
    workspaceId: null,
  }
  const previouslyAttempted = state.templateAttempted === true
  state.templateAttempted = true
  await save()
  progress('正在核对模板受理结果…')
  try {
    const { data } = await api.request<Accepted>('/templates', {
      method: 'POST',
      body: state.template,
      idempotencyKey: state.templateKey,
      schema: 'Accepted',
    })
    check()
    state.accepted = data
    await save()
    return data
  } catch (failure) {
    // 仅首次明确拒绝可结束；重放时的4xx不能证明此前未知写入未成功。
    if (
      !previouslyAttempted &&
      failure instanceof ApiError &&
      failure.status >= 400 &&
      failure.status < 500 &&
      ![401, 403, 408, 429].includes(failure.status)
    ) {
      check()
      state.templateRejected = true
      await save()
    }
    throw failure
  }
}
