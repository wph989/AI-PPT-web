import { translate } from './messages'
import type { Dexie, Table } from 'dexie'
import { recoveryDatabase } from '../shared/recovery-storage'
import { validateEditorRecovery, type EditorRecovery, type EditorRecoveryStore } from './save-queue'

// 使用独立库保存未获服务器确认的正文，PPTist撤销快照的生命周期不能充当离线保存。
const getDatabase = recoveryDatabase<
  Dexie & {
    drafts: Table<EditorRecovery, [string, string]>
  }
>('aippt-editor-recovery', (database) => {
  database.version(1).stores({ drafts: '[ownerId+deckId], ownerId' })
})

export function editorRecoveryStore(
  ownerId: string,
  deckId: string,
  eligible: () => boolean
): EditorRecoveryStore {
  return {
    async save(state) {
      validateEditorRecovery(state, ownerId, deckId)
      try {
        await getDatabase().transaction('rw', getDatabase().drafts, async () => {
          if (!eligible()) throw new Error(translate('编辑资格已失效'))
          // 传入的是队列刚生成、此后不再修改的私有副本，存储写入时自会序列化，不必再拷贝一次。
          await getDatabase().drafts.put(state)
          // 登出清理与迟到落盘串行；事务提交前失去资格必须回滚，不能重新留下私密正文。
          if (!eligible()) throw new Error(translate('编辑资格已失效'))
        })
      } catch {
        throw new Error(translate('本地编辑草稿无法保存，已停止发送，请检查浏览器存储空间。'))
      }
    },
  }
}

export async function readEditorRecovery(
  ownerId: string,
  deckId: string
): Promise<EditorRecovery | null> {
  const state = await getDatabase().drafts.get([ownerId, deckId])
  if (!state) return null
  validateEditorRecovery(state, ownerId, deckId)
  return state
}

export async function clearEditorRecovery(ownerId: string): Promise<void> {
  await getDatabase().drafts.where('ownerId').equals(ownerId).delete()
}

/** 登出会清理整个账号的草稿，必须同时核对已离开文稿的未确认编辑。 */
export async function findPendingEditorRecovery(ownerId: string): Promise<string | undefined> {
  const drafts = await getDatabase().drafts.where('ownerId').equals(ownerId).toArray()
  for (const draft of drafts) {
    validateEditorRecovery(draft, ownerId, draft.deckId)
    if (draft.edits.length || draft.saveRequest) return draft.deckId
  }
}

export async function removeEditorRecovery(ownerId: string, deckId: string): Promise<void> {
  await getDatabase().drafts.delete([ownerId, deckId])
}
