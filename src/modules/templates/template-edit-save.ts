import { translate } from './messages'
import type { Dexie, Table } from 'dexie'
import { recoveryDatabase } from '../shared/recovery-storage'
import type { Accepted, NewTemplateVersion, Template } from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'
import { api, ApiError, isOutcomeUnknown } from '../shared/api'
import { fileSha256 } from '../shared/asset-upload'
import {
  resumeTemplateUpload,
  templateMime,
  TemplateUploadTerminatedError,
  type TemplateUpload,
} from './template-import'

export interface TemplateEditSave extends TemplateUpload {
  templateId: string
  sourceVersionId: string
  versionKey: string
  command?: { body: NewTemplateVersion; etag: string }
  attempted?: boolean
  rejected?: boolean
  uploadTerminated?: boolean
  accepted?: Accepted
}
const getDatabase = recoveryDatabase<
  Dexie & {
    saves: Table<TemplateEditSave, [string, string]>
  }
>('aippt-template-edits', (database) => {
  database.version(1).stores({ saves: '[ownerId+templateId], ownerId' })
})

/** 记录的归属、请求身份和原件登记是否自洽。不读原件内容：摘要只在从本机读回时核对。 */
function inspect(state: TemplateEditSave, ownerId: string, templateId: string) {
  if (
    state.ownerId !== ownerId ||
    state.templateId !== templateId ||
    !state.sourceVersionId ||
    !state.versionKey ||
    !state.createKey ||
    !state.completeKey ||
    !(state.blob instanceof Blob) ||
    state.blob.size !== state.input.sizeBytes ||
    publicValidator.check('UploadInput', state.input).length ||
    state.input.purpose !== 'template' ||
    state.input.mimeType !== templateMime
  )
    throw new Error(translate('templates.detail.saveRecordMismatch'))
  if (
    state.command &&
    (publicValidator.check('NewTemplateVersion', state.command.body).length ||
      state.command.body.sourceVersionId !== state.sourceVersionId ||
      !state.command.body.replacementAssetId ||
      !/^"[1-9]\d*"$/.test(state.command.etag))
  )
    throw new Error(translate('templates.detail.versionRequestMismatch'))
  if (
    state.accepted &&
    (!state.command || publicValidator.check('Accepted', state.accepted).length)
  )
    throw new Error(translate('templates.detail.invalidSaveReceipt'))
}
export async function saveTemplateEdit(state: TemplateEditSave, valid: () => boolean) {
  // 保存流程每走一步都要落盘。内存里的原件在生成时已经算过摘要，这里不再重读整份文件。
  inspect(state, state.ownerId, state.templateId)
  await getDatabase().transaction('rw', getDatabase().saves, async () => {
    if (!valid()) throw new Error(translate('templates.detail.saveAccessChanged'))
    await getDatabase().saves.put(structuredClone(state))
    // 与登出清理串行，迟到的文件生成或上传响应不能重新留下私有模板。
    if (!valid()) throw new Error(translate('templates.detail.saveAccessChanged'))
  })
}
export async function readTemplateEdit(ownerId: string, templateId: string) {
  const state = await getDatabase().saves.get([ownerId, templateId])
  if (!state) return null
  inspect(state, ownerId, templateId)
  if ((await fileSha256(state.blob)) !== state.input.sha256)
    throw new Error(translate('templates.detail.saveRecordMismatch'))
  return state
}
export const removeTemplateEdit = (ownerId: string, templateId: string) =>
  getDatabase().saves.delete([ownerId, templateId])
export const clearTemplateEdits = (ownerId: string) =>
  getDatabase().saves.where('ownerId').equals(ownerId).delete()

/** 未知版本写入仍须原键核对，上传终态不能成为丢弃已提交请求的依据。 */
export const canResetTemplateEdit = (state: TemplateEditSave | null) =>
  !!state && !state.accepted && (state.rejected || (!!state.uploadTerminated && !state.attempted))

/** 保存生成的新原件，按源版本创建新草稿；结果未知时始终重放同一正文、修订和幂等键。 */
export async function resumeTemplateEdit(
  state: TemplateEditSave,
  persist: () => Promise<void>,
  valid: () => boolean,
  progress: (message: string) => void
): Promise<Accepted | null> {
  const check = () => {
    if (!valid()) throw new Error(translate('templates.detail.saveAccessChanged'))
  }
  const save = async () => {
    check()
    await persist()
    check()
  }
  check()
  if (state.accepted) return state.accepted
  if (state.rejected) throw new Error(translate('templates.detail.saveRejected'))
  const workspaceId = state.input.workspaceId ?? undefined
  let assetId: string | null
  try {
    // 版本请求已提交时只重放冻结命令；上传会话后来到期不能阻断受理结果核对。
    assetId =
      state.attempted && state.command
        ? state.command.body.replacementAssetId!
        : await resumeTemplateUpload(state, persist, valid, progress)
  } catch (failure) {
    if (failure instanceof TemplateUploadTerminatedError) {
      state.uploadTerminated = true
      await save()
    }
    throw failure
  }
  if (!assetId) return null
  if (!state.command) {
    const { data, etag } = await api.request<Template>(`/templates/${state.templateId}`, {
      schema: 'Template',
      workspaceId,
    })
    check()
    if (
      data.id !== state.templateId ||
      data.ownerId !== state.ownerId ||
      data.workspaceId !== (workspaceId ?? null) ||
      data.visibility !== state.input.visibility ||
      !etag
    )
      throw new Error(translate('templates.detail.saveConflict'))
    state.command = {
      body: { sourceVersionId: state.sourceVersionId, replacementAssetId: assetId },
      etag,
    }
    await save()
  }
  if (state.command.body.replacementAssetId !== assetId)
    throw new Error(translate('templates.detail.newFileMismatch'))
  const previouslyAttempted = state.attempted === true
  state.attempted = true
  await save()
  progress(translate('templates.detail.savingVersion'))
  try {
    const { data } = await api.request<Accepted>(`/templates/${state.templateId}/versions`, {
      method: 'POST',
      body: state.command.body,
      etag: state.command.etag,
      idempotencyKey: state.versionKey,
      schema: 'Accepted',
      workspaceId,
    })
    check()
    state.accepted = data
    await save()
    return data
  } catch (failure) {
    // 仅首次发送且服务器确定没有执行时可以结束；登录或权限变化恢复后仍按原请求继续。
    if (
      !previouslyAttempted &&
      !isOutcomeUnknown(failure) &&
      !(failure instanceof ApiError && [401, 403].includes(failure.status))
    ) {
      state.rejected = true
      await save()
    }
    throw failure
  }
}
