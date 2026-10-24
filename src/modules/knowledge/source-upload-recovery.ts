import Dexie, { type Table } from 'dexie'
import { publicValidator } from '@aippt/protocol/validate'
import { sourceDigest, type SourceUpload } from './source-upload'

const database = new Dexie('aippt-source-upload') as Dexie & {
  uploads: Table<SourceUpload, [string, string]>
}
database.version(1).stores({ uploads: '[ownerId+knowledgeId], ownerId' })
database
  .version(2)
  .stores({ uploads: '[ownerId+knowledgeId], ownerId' })
  .upgrade(async (transaction) => {
    // 旧记录也必须带修订，否则被删除后仍可能当作首次上传重新写入。
    await transaction.table('uploads').toCollection().modify({ recoveryRevision: 1 })
  })

export class SourceUploadConflictError extends Error {
  constructor() {
    super('其他页面已更新或结束上传，请核对最新记录。')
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
    throw new Error('本地资料上传记录与当前账号、知识库或原件不一致。')
}

export async function saveSourceUpload(state: SourceUpload, valid: () => boolean) {
  validate(state, state.ownerId, state.knowledgeId, state.workspaceId)
  const recoveryRevision = (state.recoveryRevision ?? 0) + 1
  await database.transaction('rw', database.uploads, async () => {
    if (!valid()) throw new Error('资料上传资格已失效。')
    // IndexedDB读写事务跨标签串行；身份防止串单，修订防止同一上传进度回退。
    requireCurrent(state, await database.uploads.get([state.ownerId, state.knowledgeId]))
    await database.uploads.put({ ...structuredClone(state), recoveryRevision })
    // 与登出清理串行，防止迟到回执重新保存已撤销账号的原件。
    if (!valid()) throw new Error('资料上传资格已失效。')
  })
  // 只有提交成功才推进内存修订，事务回滚后仍可用原快照重试。
  state.recoveryRevision = recoveryRevision
}
export async function readSourceUpload(
  ownerId: string,
  knowledgeId: string,
  workspaceId: string | null
) {
  const state = await database.uploads.get([ownerId, knowledgeId])
  if (!state) return null
  validate(state, ownerId, knowledgeId, workspaceId)
  if ((await sourceDigest(state.blob)) !== state.input.sha256)
    throw new Error('本地资料原件摘要不一致。')
  return state
}
export async function removeSourceUpload(state: SourceUpload, valid: () => boolean) {
  await database.transaction('rw', database.uploads, async () => {
    if (!valid()) throw new Error('资料上传资格已失效。')
    const key: [string, string] = [state.ownerId, state.knowledgeId]
    const current = await database.uploads.get(key)
    requireCurrent(state, current)
    // 旧页面的“结束”按钮可能尚未更新；持久状态不允许丢弃已发出的未知登记。
    if (current?.source && !current.sourceRejected && !current.accepted)
      throw new Error('资料登记结果尚未确认，请先核对原请求。')
    await database.uploads.delete(key)
    if (!valid()) throw new Error('资料上传资格已失效。')
  })
}
export const clearSourceUploads = (ownerId: string) =>
  database.uploads.where('ownerId').equals(ownerId).delete()
