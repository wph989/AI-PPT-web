import { translate } from './messages'
import type { Dexie, Table } from 'dexie'
import { recoveryDatabase } from '../shared/recovery-storage'
import { publicValidator } from '@aippt/protocol/validate'
import { fileSha256 } from '../shared/asset-upload'
import { type SourceUpload } from './source-upload'

const getDatabase = recoveryDatabase<
  Dexie & {
    uploads: Table<SourceUpload, [string, string]>
  }
>('aippt-source-upload', (database) => {
  database.version(1).stores({ uploads: '[ownerId+knowledgeId], ownerId' })
})

export class SourceUploadConflictError extends Error {
  constructor() {
    super(translate('knowledge.detail.uploadUpdatedElsewhere'))
    this.name = 'SourceUploadConflictError'
  }
}

function requireCurrent(state: SourceUpload, current: SourceUpload | undefined) {
  if (
    current
      ? current.sourceKey !== state.sourceKey || current.recoveryRevision !== state.recoveryRevision
      : state.recoveryRevision !== undefined
  )
    throw new SourceUploadConflictError()
}

function validate(
  state: SourceUpload,
  ownerId: string,
  knowledgeId: string,
  workspaceId: string | null
) {
  if (
    state.ownerId !== ownerId ||
    state.knowledgeId !== knowledgeId ||
    state.workspaceId !== workspaceId ||
    !ownerId ||
    !knowledgeId ||
    !(state.blob instanceof Blob) ||
    state.blob.size !== state.input.sizeBytes ||
    publicValidator.check('UploadInput', state.input).length ||
    state.input.purpose !== 'source' ||
    (state.input.workspaceId ?? null) !== workspaceId ||
    (state.input.visibility ?? 'private') !== (workspaceId ? 'workspace' : 'private') ||
    !state.title.trim() ||
    state.title.length > 200 ||
    [state.createKey, state.completeKey, state.sourceKey].some((key) => !key) ||
    (state.source &&
      (publicValidator.check('SourceInput', state.source).length ||
        state.source.title !== state.title)) ||
    (state.accepted &&
      (!state.source || publicValidator.check('Accepted', state.accepted).length)) ||
    (state.parts &&
      (!state.uploadId ||
        !state.parts.length ||
        state.parts.some((part, index) => part.partNumber !== index + 1 || !part.etag))) ||
    (state.replacing &&
      (!state.replacing.id ||
        !Number.isSafeInteger(state.replacing.revision) ||
        state.replacing.revision < 1)) ||
    (state.source && state.replacing && (!state.etag || !/^"\d+"$/.test(state.etag))) ||
    (state.sourceRejected && (!state.sourceAttempted || !state.source || state.accepted)) ||
    (state.recoveryRevision !== undefined &&
      (!Number.isSafeInteger(state.recoveryRevision) || state.recoveryRevision < 1))
  )
    throw new Error(translate('knowledge.detail.uploadRecordMismatch'))
}

export async function saveSourceUpload(state: SourceUpload, valid: () => boolean) {
  validate(state, state.ownerId, state.knowledgeId, state.workspaceId)
  const recoveryRevision = (state.recoveryRevision ?? 0) + 1
  await getDatabase().transaction('rw', getDatabase().uploads, async () => {
    if (!valid()) throw new Error(translate('knowledge.detail.uploadExpired'))
    // IndexedDB读写事务跨标签串行；身份防止串单，修订防止同一上传进度回退。
    requireCurrent(state, await getDatabase().uploads.get([state.ownerId, state.knowledgeId]))
    await getDatabase().uploads.put({ ...structuredClone(state), recoveryRevision })
    // 与登出清理串行，防止迟到回执重新保存已撤销账号的原件。
    if (!valid()) throw new Error(translate('knowledge.detail.uploadExpired'))
  })
  // 只有提交成功才推进内存修订，事务回滚后仍可用原快照重试。
  state.recoveryRevision = recoveryRevision
}
export async function readSourceUpload(
  ownerId: string,
  knowledgeId: string,
  workspaceId: string | null
) {
  const state = await getDatabase().uploads.get([ownerId, knowledgeId])
  if (!state) return null
  validate(state, ownerId, knowledgeId, workspaceId)
  if ((await fileSha256(state.blob)) !== state.input.sha256)
    throw new Error(translate('knowledge.detail.sourceDigestMismatch'))
  return state
}
export async function removeSourceUpload(state: SourceUpload, valid: () => boolean) {
  await getDatabase().transaction('rw', getDatabase().uploads, async () => {
    if (!valid()) throw new Error(translate('knowledge.detail.uploadExpired'))
    const key: [string, string] = [state.ownerId, state.knowledgeId]
    const current = await getDatabase().uploads.get(key)
    requireCurrent(state, current)
    // 旧页面的“结束”按钮可能尚未更新；持久状态不允许丢弃已发出的未知登记。
    if (current?.source && !current.sourceRejected && !current.accepted)
      throw new Error(translate('knowledge.detail.registrationUnknown'))
    await getDatabase().uploads.delete(key)
    if (!valid()) throw new Error(translate('knowledge.detail.uploadExpired'))
  })
}
export const clearSourceUploads = (ownerId: string) =>
  getDatabase().uploads.where('ownerId').equals(ownerId).delete()
