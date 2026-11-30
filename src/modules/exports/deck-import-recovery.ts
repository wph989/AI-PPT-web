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
    const stored = await getDatabase().imports.get(state.ownerId)
    if (stored && stored.importKey !== state.importKey)
      throw new Error('另一份导入正在使用恢复记录，请重新打开文件核对。')
    await getDatabase().imports.put(structuredClone(state))
    // 与登出清理串行，防止迟到响应重新留下私密 Office 原件。
    if (!valid()) throw new Error('导入资格已失效。')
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
