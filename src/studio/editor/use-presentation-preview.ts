import { computed, ref, type Ref } from 'vue'
import type { Message, Task } from '@aippt/protocol/types'
import { api } from '@/modules/shared/api'
import { isGenerationTask } from '@/modules/authoring/agent-task-completion'
import { useStudioStore } from '../state/studio-store'

export function usePresentationPreview(
  displayedMessages: Readonly<Ref<Message[]>>,
  scopeParam: () => { workspaceId?: string }
) {
  const store = useStudioStore()
  const presentationTaskId = ref<string>()
  function hasPresentation(task: Task) {
    return (
      task.state === 'succeeded' &&
      isGenerationTask(task) &&
      (task.progress.pageProgress?.adoptedPages ?? 0) > 0
    )
  }
  const presentationReplyId = computed(() => {
    const id = presentationTaskId.value
    if (!id) return
    return displayedMessages.value.findLast(
      (m) =>
        m.role === 'assistant' && m.taskId === id && !m.decision && !m.streaming && m.text.trim()
    )?.id
  })
  async function restorePreview(deckId: string, valid: () => boolean) {
    if (!store.state.chatId) return
    const messages = displayedMessages.value
    // 仅核对最近一次决策对应的交付任务，普通追问不应将旧文稿挂到新的回复上。
    const answer = messages.findLast((m) => m.decision === 'answer')
    const id =
      answer?.taskId ?? messages.findLast((m) => m.role === 'assistant' && !m.decision)?.taskId
    if (!id) return
    try {
      const { data } = await api.request<Task>('/tasks/' + id, { schema: 'Task', ...scopeParam() })
      if (
        valid() &&
        !presentationTaskId.value &&
        data.deckId === deckId &&
        data.id === id &&
        hasPresentation(data)
      )
        presentationTaskId.value = id
    } catch {
      // 历史任务过期时仍可从标题栏打开当前画布。
    }
  }

  return { presentationTaskId, presentationReplyId, restorePreview, hasPresentation }
}
