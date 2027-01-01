import { ref, watch, type Ref } from 'vue'
import type { AgentOptions } from '@aippt/protocol/types'
import type { ChatFile } from '@/modules/conversations/options'
import type { ConversationRecovery } from '@/modules/authoring/conversation-recovery'
import { composerStorage } from '@/modules/conversations/recovery'

export function useEditorComposer(
  currentOwner: () => string | undefined,
  currentScope: () => string | undefined,
  currentDeck: () => string | null,
  drawerError: Ref<string>
) {
  const chatDraft = ref('')
  const agentOptions = ref<AgentOptions>({})
  const chatFiles = ref<ChatFile[]>([])
  let preferencesKey = ''
  function saveComposer() {
    const owner = currentOwner()
    const deckId = currentDeck()
    const workspace = currentScope()
    if (!owner || !deckId || preferencesKey !== [owner, workspace, deckId].join('/')) return
    try {
      composerStorage(owner, workspace, 'deck/' + deckId).save({
        options: agentOptions.value,
        files: chatFiles.value,
        draft: chatDraft.value,
      })
    } catch {
      drawerError.value = '无法暂存输入，请在离开文稿前复制草稿。'
    }
  }
  watch([chatDraft, agentOptions, chatFiles], saveComposer, { deep: true })

  function resetComposer() {
    preferencesKey = ''
    agentOptions.value = {}
    chatFiles.value = []
    chatDraft.value = ''
  }
  function bindComposer(ownerId: string, deckId: string) {
    preferencesKey = [ownerId, currentScope(), deckId].join('/')
  }
  function restoreComposer(ownerId: string, deckId: string, rec: ConversationRecovery) {
    // 工作台首条指令与普通输入草稿分开保存，避免重开文稿时自动发送尚未写完的追问。
    const stored = composerStorage(ownerId, currentScope(), 'deck/' + deckId).read()
    bindComposer(ownerId, deckId)
    agentOptions.value = stored?.options ?? rec.pending?.body.agent ?? {}
    chatFiles.value =
      stored?.files ?? rec.attachments.map(({ assetId, filename }) => ({ assetId, filename }))
    chatDraft.value = stored?.draft ?? rec.draft
  }
  return { chatDraft, agentOptions, chatFiles, restoreComposer, resetComposer, bindComposer }
}
