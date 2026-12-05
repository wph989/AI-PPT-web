import { translate } from './messages'
import type { Accepted, TemplateInput } from '@aippt/protocol/types'
import { api, ApiError, isOutcomeUnknown } from '../shared/api'
import { advanceUpload, type AssetUpload } from '../shared/asset-upload'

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

/**
 * 每次恢复先读真实上传状态；后台验证中只核对，不重复PUT或提交完成。
 * 调用方须已把state落盘：这里只在上传身份或分片回执变化时再写，核对一次不重写整份原件。
 */
export async function resumeTemplateUpload(
  state: TemplateUpload,
  persist: () => Promise<void>,
  valid: () => boolean,
  progress: (text: string) => void
): Promise<string | null> {
  progress(translate('templates.detail.checkingUpload'))
  const upload = await advanceUpload(state, state.blob, {
    persist,
    check() {
      if (!valid()) throw new Error(translate('templates.detail.importAccessChanged'))
    },
    workspaceId: state.input.workspaceId ?? undefined,
    purpose: 'template',
    get changedText() {
      return translate('templates.detail.replacementMismatch')
    },
    onPart: (partNumber, _, partCount) =>
      progress(
        translate('templates.detail.uploadProgress', { part: partNumber, count: partCount })
      ),
    onCompleting: () => progress(translate('templates.detail.submittingValidation')),
    errorMessage: (status) =>
      status === 404 ? translate('templates.detail.uploadMissing') : undefined,
  })
  if (upload.status === 'failed' || upload.status === 'expired')
    throw new TemplateUploadTerminatedError(
      upload.failure?.message ?? translate('templates.detail.uploadExpired')
    )
  if (upload.status !== 'ready') {
    progress(translate('templates.detail.quarantinePending'))
    return null
  }
  return upload.assetId
}

/** 模板初次导入与在线调整复用同一原件上传协议，创建动作仍分别绑定各自的永久幂等请求。 */
export async function resumeTemplateImport(
  state: TemplateImport,
  persist: () => Promise<void>,
  valid: () => boolean,
  progress: (text: string) => void
): Promise<Accepted | null> {
  const check = () => {
    if (!valid()) throw new Error(translate('templates.detail.importAccessChanged'))
  }
  const save = async () => {
    check()
    await persist()
    check()
  }
  check()
  await save()
  if (state.accepted) return state.accepted
  if (state.templateRejected) throw new Error(translate('templates.detail.creationRejected'))
  const assetId = await resumeTemplateUpload(state, persist, valid, progress)
  if (!assetId) return null
  if (state.template && state.template.assetId !== assetId)
    throw new Error(translate('templates.detail.assetMismatch'))
  // 模板写入前冻结正文并落盘，响应丢失后同键重放，不能产生第二个模板。
  state.template ??= {
    name: state.name,
    assetId,
    aspectRatio: state.aspectRatio,
    visibility: state.input.workspaceId ? 'workspace' : 'private',
    workspaceId: state.input.workspaceId ?? null,
  }
  const previouslyAttempted = state.templateAttempted === true
  state.templateAttempted = true
  await save()
  progress(translate('templates.detail.checkingAcceptance'))
  try {
    const { data } = await api.request<Accepted>('/templates', {
      method: 'POST',
      body: state.template,
      idempotencyKey: state.templateKey,
      schema: 'Accepted',
      ...(state.input.workspaceId ? { workspaceId: state.input.workspaceId } : {}),
    })
    check()
    state.accepted = data
    await save()
    return data
  } catch (failure) {
    // 仅首次发送且服务器确定没有执行时可以结束；重放时的拒绝不能证明此前未知的写入没有成功，
    // 登录或权限变化恢复后仍按原请求继续。
    if (
      !previouslyAttempted &&
      !isOutcomeUnknown(failure) &&
      !(failure instanceof ApiError && [401, 403].includes(failure.status))
    ) {
      check()
      state.templateRejected = true
      await save()
    }
    throw failure
  }
}
