import { ref, shallowRef, type Ref } from 'vue'
import type { DocumentModel, MessageAccepted } from '@aippt/protocol/types'
import type { AgentAnswer, AgentQuestion } from './agent-decision-run'
import { indexElements } from '@aippt/protocol/model'
import { api, ApiError, isOutcomeUnknown } from '../shared/api'
import { conversationRecovery, type PendingMessage } from './conversation-recovery'

interface SendingOptions {
  context(deckId: string): { ownerId?: string; scope: string | null; valid: () => boolean }
  deckId(): string | null | undefined
  draft: Ref<string>
  decisions: Ref<AgentQuestion[]>
  error: Ref<string>
  accepted(deckId: string, receipt: MessageAccepted, text: string): void
  staleDecision(message: string): boolean
}

export function useMessageSending(options: SendingOptions) {
  const pending = shallowRef<PendingMessage | null>(null)
  const outgoing = ref('')
  const sending = ref(false)
  const failedDrafts = ref<string[]>([])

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
    const clear = (failed = false) => {
      const record = recovery.read()
      if (record.pending?.key === command.key)
        recovery.save({
          ...record,
          pending: null,
          // 回答问题前的草稿已在输入框中，不能在下次重开时当成新建文稿的首条消息自动发送。
          draft: '',
          ...(!command.answer && !failed ? { attachments: [] } : {}),
          ...(failed && !command.answer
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
          draft: command.answer ? options.draft.value : '',
        })
        pending.value = command
      } catch {
        if (!command.answer) rememberFailedDraft(command.body.text)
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
      options.accepted(deckId, accepted, command.body.text)
    } catch (error) {
      if (!isOutcomeUnknown(error)) {
        // 明确未受理的正文可重新编辑；未知结果仍按原命令核对。
        clear(true)
        if (valid() && !command.answer) rememberFailedDraft(command.body.text)
      }
      if (valid()) {
        if (
          error instanceof ApiError &&
          error.code === 'CONVERSATION_DECISION_STALE' &&
          options.staleDecision(error.message)
        ) {
          options.decisions.value = []
          options.error.value = ''
        } else options.error.value = error instanceof Error ? error.message : '消息未送达，请重试。'
      }
    } finally {
      if (valid()) outgoing.value = ''
    }
  }

  function reset() {
    pending.value = null
    outgoing.value = ''
    sending.value = false
    failedDrafts.value = []
  }

  return {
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
  fullAccess = false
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
      body: command.body,
      idempotencyKey: command.key,
      workspaceId: command.workspaceId,
    })
  ).data
}
