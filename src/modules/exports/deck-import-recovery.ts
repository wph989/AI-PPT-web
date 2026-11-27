import type { Dexie, Table } from 'dexie'
import { recoveryDatabase } from '../shared/recovery-storage'
import { publicValidator } from '@aippt/protocol/validate'
import { documentIssues } from '@aippt/protocol/model'
import { PPTIST_IMPORT_PARSER } from '../editor/pptist-import-contract'
import { fileSha256 } from '../shared/asset-upload'
import { deckImportMime, type DeckImportState } from './deck-import'

const getDatabase = recoveryDatabase<
  Dexie & {
    imports: Table<DeckImportState, string>
  }
>('aippt-deck-import-recovery', (database) => {
  database.version(1).stores({ imports: 'ownerId' })
})

export async function validateDeckImportState(state: DeckImportState, ownerId: string) {
  if (
    state.ownerId !== ownerId ||
    !ownerId ||
    !(state.blob instanceof Blob) ||
    state.blob.size !== state.input.sizeBytes ||
    publicValidator.check('UploadInput', state.input).length ||
    state.input.purpose !== 'deck_import' ||
    state.input.mimeType !== deckImportMime ||
    state.input.visibility !== 'private' ||
    (state.input.workspaceId !== undefined && state.input.workspaceId !== null) ||
    !/\.pptx$/i.test(state.input.filename) ||
    !state.title.trim() ||
    state.title.length > 200 ||
    !state.normalizedModel ||
    !state.normalization ||
    state.normalization.parserId !== PPTIST_IMPORT_PARSER.id ||
    state.normalization.parserVersion !== PPTIST_IMPORT_PARSER.version ||
    !Array.isArray(state.normalization.warnings) ||
    state.normalization.warnings.length > 50 ||
    state.normalization.warnings.some(
      (warning) => typeof warning !== 'string' || !warning.length || warning.length > 500
    ) ||
    publicValidator.check('DocumentModel', state.normalizedModel).length ||
    documentIssues(state.normalizedModel).length ||
    !state.normalizedModel.pages.length ||
    [state.createKey, state.completeKey, state.importKey].some((key) => !key)
  )
    throw new Error('本地 Office 导入记录不属于当前账号、原件或规范化文稿信息无效。')
  if ((await fileSha256(state.blob)) !== state.input.sha256)
    throw new Error('本地 Office 原件摘要不一致，请清除本站恢复记录后重新导入。')
  if (
    state.parts &&
    (!state.uploadId ||
      !state.parts.length ||
      state.parts.some((part, index) => part.partNumber !== index + 1 || !part.etag))
  )
    throw new Error('本地 Office 上传分片回执不完整。')
  if (state.run && publicValidator.check('DeckImportRun', state.run).length)
    throw new Error('本地 Office 导入状态回执无效。')
  if (
    state.terminal &&
    (!['upload', 'import'].includes(state.terminal.stage) ||
      !state.terminal.code ||
      !state.terminal.message)
  )
    throw new Error('本地 Office 导入终止状态无效。')
  if (state.decisions && publicValidator.check('DeckImportDecisionInput', state.decisions).length)
    throw new Error('本地 Office 导入决策无效。')
  if (state.decisionsAttempted && (!state.decisionsKey || !state.decisions))
    throw new Error('本地 Office 导入决策请求不完整。')
}

export async function saveDeckImport(state: DeckImportState, valid: () => boolean) {
  await validateDeckImportState(state, state.ownerId)
  await getDatabase().transaction('rw', getDatabase().imports, async () => {
    if (!valid()) throw new Error('导入资格已失效。')
    await getDatabase().imports.put(structuredClone(state))
    // 与登出清理串行，防止迟到响应重新留下私密 Office 原件。
    if (!valid()) throw new Error('导入资格已失效。')
  })
}

export async function readDeckImport(ownerId: string) {
  const state = await getDatabase().imports.get(ownerId)
  if (!state) return null
  await validateDeckImportState(state, ownerId)
  return state
}

export const removeDeckImport = (ownerId: string) => getDatabase().imports.delete(ownerId)
