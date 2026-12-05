import { translate } from './messages'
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
    throw new Error(translate('exports.importOwnerMismatch'))
  if ((await fileSha256(state.blob)) !== state.input.sha256)
    throw new Error(translate('exports.importDigestMismatch'))
  if (
    state.parts &&
    (!state.uploadId ||
      !state.parts.length ||
      state.parts.some((part, index) => part.partNumber !== index + 1 || !part.etag))
  )
    throw new Error(translate('exports.importPartsMissing'))
  if (state.run && publicValidator.check('DeckImportRun', state.run).length)
    throw new Error(translate('exports.invalidImportStatus'))
  if (
    state.terminal &&
    (!['upload', 'import'].includes(state.terminal.stage) ||
      !state.terminal.code ||
      !state.terminal.message)
  )
    throw new Error(translate('exports.invalidImportTerminal'))
}

export async function saveDeckImport(state: DeckImportState, valid: () => boolean) {
  await validateDeckImportState(state, state.ownerId)
  await getDatabase().transaction('rw', getDatabase().imports, async () => {
    if (!valid()) throw new Error(translate('exports.importExpired'))
    const stored = await getDatabase().imports.get(state.ownerId)
    if (stored && stored.importKey !== state.importKey)
      throw new Error(translate('exports.importInUse'))
    await getDatabase().imports.put(structuredClone(state))
    // 与登出清理串行，防止迟到响应重新留下私密 Office 原件。
    if (!valid()) throw new Error(translate('exports.importExpired'))
  })
}

export async function readDeckImport(ownerId: string, observed: (key: string | null) => void) {
  const state = await getDatabase().imports.get(ownerId)
  if (!state) return null
  // 即使内容校验失败，用户清理时也只能删除本次实际读到的那份记录。
  observed(typeof state.importKey === 'string' ? state.importKey : null)
  await validateDeckImportState(state, ownerId)
  return state
}

export function removeDeckImport(ownerId: string, expectedKey: string | null) {
  const db = getDatabase()
  return db.transaction('rw', db.imports, async () => {
    const stored = await db.imports.get(ownerId)
    if (!stored) return true
    // 标签页共用此表；核对和删除必须在同一事务里，期间其他页不能替换这条记录。
    const key = typeof stored.importKey === 'string' ? stored.importKey : null
    if (key !== expectedKey) return false
    await db.imports.delete(ownerId)
    return true
  })
}

/** 退出登录时清除该账号的私有文件，包括其他标签页留下的恢复记录。 */
export const clearDeckImports = (ownerId: string) => getDatabase().imports.delete(ownerId)
