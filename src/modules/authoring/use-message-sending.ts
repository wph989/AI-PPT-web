import { ref, shallowRef, type Ref } from 'vue'
import type {
  AgentOptions,
  DocumentModel,
  Message,
  MessageAccepted,
  Task,
} from '@aippt/protocol/types'
import type { AgentAnswer, AgentQuestion } from './decision-input'
import { indexElements } from '@aippt/protocol/model'
import { api, ApiError, isOutcomeUnknown } from '../shared/api'
import { conversationRecovery, type PendingMessage } from './conversation-recovery'

interface SendingOptions {
  context(deckId: string): { ownerId?: string; scope: string | null; valid: () => boolean }
  deckId(): string | null | undefined
  draft: Ref<string>
  decisions: Ref<AgentQuestion[]>
  error: Ref<string>
  accepted(deckId: string, receipt: MessageAccepted, command: PendingMessage): void
  staleDecision(message: string): boolean
  conversationChanged(): void
  lastTurn(): Message | undefined
}

export function useMessageSending(options: SendingOptions) {
  const pending = shallowRef<PendingMessage | null>(null)
  const outgoing = ref('')
  const sending = ref(false)
  const failedDrafts = ref<string[]>([])
  const assistantFailure = shallowRef<Task>()

  async function restoreFailure(deckId: string) {
    const { scope, valid } = options.context(deckId)
    const last = options.lastTurn()
    if (last?.role !== 'user' || !last.taskId) return
    try {
      const { data } = await api.request<Task>('/tasks/' + last.taskId, {
        schema: 'Task',
        workspaceId: scope ?? undefined,
      })
      // 只恢复尚未交付的最后一轮，迟到的失败快照不能替换用户刚发出的新消息。
      if (
        !valid() ||
        sending.value ||
        pending.value ||
        options.error.value ||
        last.id !== options.lastTurn()?.id ||
        data.id !== last.taskId ||
        data.deckId !== deckId ||
        data.state !== 'failed' ||
        !data.error
      )
        return
      assistantFailure.value = data
      options.error.value = data.error.message
    } catch {
      // 历史任务可能已经过期，不阻断文稿和消息的读取。
    }
  }

  function rememberFailedDraft(text: string) {
    if (!failedDrafts.value.includes(text)) failedDrafts.value.push(text)
  }

  function storeFailedDraft(text: string) {
    rememberFailedDraft(text)
    saveFailedDrafts()
  }

  function saveFailedDrafts() {
    const deckId = options.deckId()
    if (!deckId) return
    const { ownerId, valid } = options.context(deckId)
    if (!ownerId || !valid()) return
    const recovery = conversationRecovery(ownerId, deckId)
    try {
      recovery.save({ ...recovery.read(), failedDrafts: failedDrafts.value })
    } catch {
      options.error.value = '浏览器暂存失败，请在离开页面前复制未发送的内容。'
    }
  }

  function restoreFailedDraft() {
    if (options.draft.value.trim() || sending.value || pending.value) return
    const text = failedDrafts.value.shift()
    if (!text) return
    options.draft.value = text
    saveFailedDrafts()
  }

  async function retry() {
    const command = pending.value
    const deckId = options.deckId()
    if (!command || !deckId || sending.value) return
    const { valid, ownerId, scope } = options.context(deckId)
    if (!ownerId || command.workspaceId !== (scope ?? undefined)) {
      options.error.value = '请切回发送时的资源范围，再核对上条消息。'
      return
    }
    sending.value = true
    try {
      await deliver(deckId, command, ownerId, valid)
    } finally {
      if (valid()) sending.value = false
    }
  }

  async function deliver(
    deckId: string,
    command: PendingMessage,
    ownerId: string,
    valid: () => boolean
  ) {
    if (!valid()) return
    const recovery = conversationRecovery(ownerId, deckId)
    const keepDraft = !!(command.answer || command.continueFrom || command.retryQuestion)
    const clear = (failed = false) => {
      const record = recovery.read()
      if (record.pending?.key === command.key)
        recovery.save({
          ...record,
          pending: null,
          // 回答问题前的草稿已在输入框中，不能在下次重开时当成新建文稿的首条消息自动发送。
          draft: '',
          ...(!keepDraft && !failed ? { attachments: [] } : {}),
          ...(failed && !keepDraft
            ? { failedDrafts: [...new Set([...(record.failedDrafts ?? []), command.body.text])] }
            : {}),
        })
      if (valid() && pending.value?.key === command.key) pending.value = null
    }
    options.error.value = ''
    // 只有成功暂存后才发请求。重试使用已保存的原命令，不因存储空间不足丢失核对入口。
    if (pending.value?.key !== command.key) {
      try {
        recovery.save({
          ...recovery.read(),
          pending: command,
          draft: keepDraft ? options.draft.value : '',
        })
        pending.value = command
      } catch {
        if (!keepDraft) rememberFailedDraft(command.body.text)
        options.error.value = '浏览器暂存失败，消息未发送。请在离开页面前复制原文。'
        return
      }
    }
    try {
      outgoing.value = command.body.text
      const accepted = await postMessage(deckId, command)
      clear()
      if (!valid()) return
      const answered = command.body.respondsToDecisionId
      if (answered)
        options.decisions.value = options.decisions.value.filter(
          (question) =>
            question.decisionId !== answered &&
            !command.answer?.items.some((item) => item.id === question.decisionId)
        )
      outgoing.value = ''
      options.accepted(deckId, accepted, command)
    } catch (error) {
      if (!isOutcomeUnknown(error)) {
        // 明确未受理的正文可重新编辑；未知结果仍按原命令核对。
        clear(true)
        if (valid() && !keepDraft) rememberFailedDraft(command.body.text)
      }
      if (valid()) {
        if (
          error instanceof ApiError &&
          error.code === 'CONVERSATION_DECISION_STALE' &&
          options.staleDecision(error.message)
        ) {
          options.decisions.value = []
          options.error.value = ''
        } else {
          options.error.value = error instanceof Error ? error.message : '消息未送达，请重试。'
          if (
            error instanceof ApiError &&
            ['CHAT_CONTINUE_CHANGED', 'CHAT_QUEUE_CHANGED'].includes(error.code)
          )
            options.conversationChanged()
        }
      }
    } finally {
      if (valid()) outgoing.value = ''
    }
  }

  function reset() {
    assistantFailure.value = undefined
    pending.value = null
    outgoing.value = ''
    sending.value = false
    failedDrafts.value = []
  }

  return {
    assistantFailure,
    restoreFailure,
    pending,
    outgoing,
    sending,
    failedDrafts,
    storeFailedDraft,
    restoreFailedDraft,
    retry,
    deliver,
    reset,
  }
}

export function createMessage(
  model: DocumentModel,
  text: string,
  pageId: string | undefined,
  workspaceId: string | undefined,
  answer?: AgentAnswer,
  attachmentIds: string[] = [],
  fullAccess = false,
  agent?: AgentOptions
): PendingMessage {
  if (pageId && !model.slideOrder.includes(pageId))
    throw new Error('原页面已变更，请重新选择修改范围。')
  const decision = answer?.[0]?.decision
  return {
    key: crypto.randomUUID(),
    ...(fullAccess && !answer ? { fullAccess: true } : {}),
    ...(answer && decision
      ? {
          answer: {
            threadId: decision.threadId,
            items: answer.map(({ decision: question, text, choice }) => ({
              id: question.decisionId,
              reason: question.reason,
              basisHash: question.basisHash,
              payload: choice ?? { text },
            })),
          },
        }
      : {}),
    ...(workspaceId ? { workspaceId } : {}),
    body: {
      clientMessageId: crypto.randomUUID(),
      text,
      intentHint: 'auto',
      ...(agent && !answer ? { agent } : {}),
      attachmentIds,
      ...(decision
        ? { respondsToDecisionId: decision.decisionId, decisionBasisHash: decision.basisHash }
        : {}),
      target: pageId ? { scope: 'page', pageIds: [pageId] } : { scope: 'deck' },
      basis: {
        contentRevision: model.contentRevision,
        elementRevisions: [...indexElements(model).values()]
          .filter(({ page }) => !pageId || page.slideId === pageId)
          .map(({ element }) => ({
            elementId: element.elementId,
            elementRevision: element.elementRevision,
          })),
        structureRevision: model.structureRevision,
        environmentRevision: model.environmentRevision,
      },
    },
  }
}

// 网络中断后沿原幂等身份核对，不能重取最新选区或用新的键重复发送。
export async function postMessage(deckId: string, command: PendingMessage) {
  if (command.answer) return (await import('./agent-decision-run')).resumeQuestion(deckId, command)
  return (
    await api.request<MessageAccepted>(`/decks/${deckId}/messages`, {
      method: 'POST',
      schema: 'MessageAccepted',
      fullAccess: command.fullAccess === true,
      afterMessageId: command.afterMessageId,
      continueFrom: command.continueFrom,
      body: command.body,
      idempotencyKey: command.key,
      workspaceId: command.workspaceId,
    })
  ).data
}
