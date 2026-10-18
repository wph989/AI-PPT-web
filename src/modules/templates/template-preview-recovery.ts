import Dexie, { type Table } from 'dexie'
import type { TemplatePreviewInput } from '@aippt/protocol/types'
import type { PendingFileUpload } from '../authoring/preview-upload'
export interface TemplatePreviewRecovery {
  ownerId: string
  workspaceId?: string
  versionId: string
  bundleHash: string
  revision: number
  samples: Array<{
    sampleId: string
    upload: PendingFileUpload
    blob: Blob
    overflowElementIds: string[]
    uploadStarted?: boolean
  }>
  command?: { key: string; body: TemplatePreviewInput }
}
const database = new Dexie('aippt-template-preview-recovery') as Dexie & {
  previews: Table<TemplatePreviewRecovery, [string, string]>
}
database.version(1).stores({ previews: '[ownerId+versionId],ownerId' })
// 与退出登录清理串行；迟到回执不能再次留下其他账号的私有预览。
export async function saveTemplatePreview(value: TemplatePreviewRecovery, valid: () => boolean) {
  await database.transaction('rw', database.previews, async () => {
    if (!valid()) throw new Error('模板预览资格已变化。')
    await database.previews.put(structuredClone(value))
    if (!valid()) throw new Error('模板预览资格已变化。')
  })
}
export const readTemplatePreview = (ownerId: string, versionId: string) =>
  database.previews.get([ownerId, versionId])
export const removeTemplatePreview = (ownerId: string, versionId: string) =>
  database.previews.delete([ownerId, versionId])
export const clearTemplatePreviews = (ownerId: string) =>
  database.previews.where('ownerId').equals(ownerId).delete()
