import Dexie, { type Table } from 'dexie'
import { validateEditorRecovery, type EditorRecovery, type EditorRecoveryStore } from './save-queue'

// 使用独立库保存未获服务器确认的正文，PPTist撤销快照的生命周期不能充当离线保存。
const database = new Dexie('aippt-editor-recovery') as Dexie & {
  drafts: Table<EditorRecovery, [string, string]>
}
database.version(1).stores({ drafts: '[ownerId+deckId], ownerId' })

export function editorRecoveryStore(
  ownerId: string,
  deckId: string,
  eligible: () => boolean
): EditorRecoveryStore {
  return {
    async save(state) {
      validateEditorRecovery(state, ownerId, deckId)
      try {
        await database.transaction('rw', database.drafts, async () => {
          if (!eligible()) throw new Error('编辑资格已失效')
          await database.drafts.put(structuredClone(state))
          // 登出清理与迟到落盘串行；事务提交前失去资格必须回滚，不能重新留下私密正文。
          if (!eligible()) throw new Error('编辑资格已失效')
        })
      } catch {
        throw new Error('本地编辑草稿无法保存，已停止发送，请检查浏览器存储空间。')
      }
    },
  }
}

export async function readEditorRecovery(
  ownerId: string,
  deckId: string
): Promise<EditorRecovery | null> {
  const state = await database.drafts.get([ownerId, deckId])
  if (!state) return null
  validateEditorRecovery(state, ownerId, deckId)
  return structuredClone(state)
}

export async function clearEditorRecovery(ownerId: string): Promise<void> {
  await database.drafts.where('ownerId').equals(ownerId).delete()
}

export async function removeEditorRecovery(ownerId: string, deckId: string): Promise<void> {
  await database.drafts.delete([ownerId, deckId])
}
