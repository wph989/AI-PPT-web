import type { Dexie, Table } from 'dexie'
import { recoveryDatabase } from '../shared/recovery-storage'
import type { CompleteBrowserExport, ExportAccepted, UploadInput } from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'

export interface ExportRecovery {
  ownerId: string
  deckId: string
  versionId: string
  versionSha256: string
  createKey: string
  completionKey: string
  accepted?: ExportAccepted
  blob?: Blob
  upload?: {
    input: UploadInput
    createKey: string
    completeKey: string
    uploadId?: string
    parts?: { partNumber: number; etag: string }[]
  }
  completion?: CompleteBrowserExport
}
const getDatabase = recoveryDatabase<
  Dexie & {
    exports: Table<ExportRecovery, [string, string]>
  }
>('aippt-export-recovery', (database) => {
  database.version(1).stores({ exports: '[ownerId+deckId], ownerId' })
})

export async function fileSha256(blob: Blob): Promise<string> {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())),
    (byte) => byte.toString(16).padStart(2, '0')
  ).join('')
}
async function validate(state: ExportRecovery, ownerId: string, deckId: string) {
  if (
    state.ownerId !== ownerId ||
    state.deckId !== deckId ||
    !state.versionId ||
    !state.createKey ||
    !state.completionKey ||
    !/^[a-f0-9]{64}$/.test(state.versionSha256)
  )
    throw new Error('本地导出记录不属于当前文稿或身份无效。')
  if (state.accepted && publicValidator.check('ExportAccepted', state.accepted).length)
    throw new Error('本地导出受理回执无效。')
  if (state.blob && !state.upload) throw new Error('本地文件缺少原上传绑定。')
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
      throw new Error('本地导出文件与原上传身份不一致。')
  }
  if (
    state.completion &&
    (publicValidator.check('CompleteBrowserExport', state.completion).length ||
      state.completion.sourceSha256 !== state.versionSha256 ||
      state.completion.fileSha256 !== state.upload?.input.sha256 ||
      state.completion.uploadId !== state.upload?.uploadId)
  )
    throw new Error('本地文件完成请求不一致。')
}
export async function saveExportRecovery(state: ExportRecovery, valid: () => boolean) {
  await validate(state, state.ownerId, state.deckId)
  await getDatabase().transaction('rw', getDatabase().exports, async () => {
    if (!valid()) throw new Error('导出资格已失效。')
    await getDatabase().exports.put(structuredClone(state))
    // 与登出清理串行，禁止迟到生成或上传重新留下私密文件。
    if (!valid()) throw new Error('导出资格已失效。')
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
