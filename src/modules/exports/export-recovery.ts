import { translate } from './messages'
import type { Dexie, Table } from 'dexie'
import { recoveryDatabase } from '../shared/recovery-storage'
import type { CompleteBrowserExport, ExportAccepted } from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'
import { fileSha256, type AssetUpload } from '../shared/asset-upload'

export interface ExportRecovery {
  ownerId: string
  resourceWorkspaceId?: string
  deckId: string
  versionId: string
  versionSha256: string
  createKey: string
  completionKey: string
  accepted?: ExportAccepted
  blob?: Blob
  upload?: AssetUpload
  completion?: CompleteBrowserExport
  /** 原请求已被明确拒绝或原上传已失效，按原身份无法继续；只能结束本次导出后重新选择版本。 */
  terminal?: { stage: 'create' | 'upload' | 'completion'; message: string }
}
const getDatabase = recoveryDatabase<
  Dexie & {
    exports: Table<ExportRecovery, [string, string]>
  }
>('aippt-export-recovery', (database) => {
  database.version(1).stores({ exports: '[ownerId+deckId], ownerId' })
})

async function validate(state: ExportRecovery, ownerId: string, deckId: string) {
  if (
    state.ownerId !== ownerId ||
    state.deckId !== deckId ||
    !state.versionId ||
    !state.createKey ||
    !state.completionKey ||
    !/^[a-f0-9]{64}$/.test(state.versionSha256)
  )
    throw new Error(translate('exports.exportOwnerMismatch'))
  if (state.accepted && publicValidator.check('ExportAccepted', state.accepted).length)
    throw new Error(translate('exports.invalidExportReceipt'))
  if (state.blob && !state.upload) throw new Error(translate('exports.missingUploadBinding'))
  if (state.upload) {
    const input = state.upload.input
    if (
      !state.blob ||
      publicValidator.check('UploadInput', input).length ||
      input.purpose !== 'deck_export' ||
      input.exportId !== state.accepted?.exportId ||
      input.sizeBytes !== state.blob.size ||
      input.sha256 !== (await fileSha256(state.blob))
    )
      throw new Error(translate('exports.exportUploadMismatch'))
  }
  if (
    state.completion &&
    (publicValidator.check('CompleteBrowserExport', state.completion).length ||
      state.completion.sourceSha256 !== state.versionSha256 ||
      state.completion.fileSha256 !== state.upload?.input.sha256 ||
      state.completion.uploadId !== state.upload?.uploadId)
  )
    throw new Error(translate('exports.completionRequestMismatch'))
  if (
    state.terminal &&
    (!['create', 'upload', 'completion'].includes(state.terminal.stage) || !state.terminal.message)
  )
    throw new Error(translate('exports.invalidExportTerminal'))
}
export async function saveExportRecovery(state: ExportRecovery, valid: () => boolean) {
  await validate(state, state.ownerId, state.deckId)
  await getDatabase().transaction('rw', getDatabase().exports, async () => {
    if (!valid()) throw new Error(translate('exports.exportExpired'))
    await getDatabase().exports.put(structuredClone(state))
    // 与登出清理串行，禁止迟到生成或上传重新留下私密文件。
    if (!valid()) throw new Error(translate('exports.exportExpired'))
  })
}
export async function readExportRecovery(ownerId: string, deckId: string) {
  const state = await getDatabase().exports.get([ownerId, deckId])
  if (!state) return null
  await validate(state, ownerId, deckId)
  return state
}
export const removeExportRecovery = (ownerId: string, deckId: string) =>
  getDatabase().exports.delete([ownerId, deckId])
export const clearExportRecovery = (ownerId: string) =>
  getDatabase().exports.where('ownerId').equals(ownerId).delete()
