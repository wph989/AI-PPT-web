import { translate } from './messages'
import type { Dexie, Table } from 'dexie'
import { recoveryDatabase } from '../shared/recovery-storage'
import { publicValidator } from '@aippt/protocol/validate'
import { fileSha256 } from '../shared/asset-upload'
import { templateMime, type TemplateImport } from './template-import'

const getDatabase = recoveryDatabase<
  Dexie & {
    imports: Table<TemplateImport, string>
  }
>('aippt-template-import', (database) => {
  database.version(1).stores({ imports: 'ownerId' })
})

function validate(state: TemplateImport, ownerId: string) {
  if (
    state.ownerId !== ownerId ||
    !ownerId ||
    !(state.blob instanceof Blob) ||
    state.blob.size !== state.input.sizeBytes ||
    publicValidator.check('UploadInput', state.input).length ||
    state.input.purpose !== 'template' ||
    state.input.mimeType !== templateMime ||
    (state.input.workspaceId
      ? state.input.visibility !== 'workspace'
      : state.input.visibility !== 'private') ||
    !/\.pptx$/i.test(state.input.filename) ||
    !state.name.trim() ||
    state.name.length > 120 ||
    !['16:9', '4:3'].includes(state.aspectRatio) ||
    [state.createKey, state.completeKey, state.templateKey].some((key) => !key)
  )
    throw new Error(translate('templates.detail.invalidImportRecord'))
  if (
    state.parts &&
    (!state.uploadId ||
      !state.parts.length ||
      state.parts.some((part, index) => part.partNumber !== index + 1 || !part.etag))
  )
    throw new Error(translate('templates.detail.incompleteParts'))
  if (
    state.template &&
    (!state.uploadId ||
      publicValidator.check('TemplateInput', state.template).length ||
      state.template.name !== state.name ||
      state.template.aspectRatio !== state.aspectRatio ||
      state.template.visibility !== state.input.visibility ||
      (state.template.workspaceId ?? null) !== (state.input.workspaceId ?? null))
  )
    throw new Error(translate('templates.detail.requestFileMismatch'))
  if (
    state.accepted &&
    (!state.template || publicValidator.check('Accepted', state.accepted).length)
  )
    throw new Error(translate('templates.detail.invalidImportReceipt'))
  if (state.templateRejected && (!state.template || !state.templateAttempted || state.accepted))
    throw new Error(translate('templates.detail.invalidRejection'))
}

export async function saveTemplateImport(state: TemplateImport, valid: () => boolean) {
  validate(state, state.ownerId)
  await getDatabase().transaction('rw', getDatabase().imports, async () => {
    if (!valid()) throw new Error(translate('templates.detail.importExpired'))
    await getDatabase().imports.put(structuredClone(state))
    // 与登出清理串行；迟到的网络回执不能重新留下私密原件。
    if (!valid()) throw new Error(translate('templates.detail.importExpired'))
  })
}
export async function readTemplateImport(ownerId: string) {
  const state = await getDatabase().imports.get(ownerId)
  if (!state) return null
  validate(state, ownerId)
  if ((await fileSha256(state.blob)) !== state.input.sha256)
    throw new Error(translate('templates.detail.localDigestMismatch'))
  return state
}
export const removeTemplateImport = (ownerId: string) => getDatabase().imports.delete(ownerId)
