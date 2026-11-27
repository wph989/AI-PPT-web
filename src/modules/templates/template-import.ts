import type { Accepted, TemplateInput, UploadSession } from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
import {
  fileSha256,
  putUploadParts,
  verifyUploadSession,
  type AssetUpload,
} from '../shared/asset-upload'

export const templateMime =
  'application/vnd.openxmlformats-officedocument.presentationml.presentation'
export class TemplateUploadTerminatedError extends Error {}
export interface TemplateUpload extends AssetUpload {
  ownerId: string
  blob: Blob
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
    verifyUploadSession(upload, state, 'template')
    if (['failed', 'expired'].includes(upload.status))
      throw new TemplateUploadTerminatedError(
        upload.failure?.message ?? '原模板上传已失败或到期，请结束本次操作后重试。'
      )
  }
  verify()
  state.uploadId = upload.id
  await save()
  if (upload.status === 'uploading' && !state.parts) {
    if (
      state.blob.size !== state.input.sizeBytes ||
      (await fileSha256(state.blob)) !== state.input.sha256
    )
      throw new Error('本地原件与原上传摘要不同，不能替换文件重试。')
    check()
    state.parts = await putUploadParts(state.blob, upload.parts, check, {
      onPart: (partNumber) => progress(`正在上传原件 ${partNumber}/${upload.parts.length}…`),
      errorMessage: (status) =>
        status === 404
          ? '原件上传失败（HTTP 404），请联系管理员检查上传空间是否已初始化，再核对原上传重试。'
          : undefined,
    })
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
