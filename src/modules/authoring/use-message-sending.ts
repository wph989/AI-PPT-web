import type { DocumentModel, MessageAccepted } from '@aippt/protocol/types'
import type { AgentAnswer } from './agent-decision-run'
import { indexElements } from '@aippt/protocol/model'
import { api } from '../shared/api'
import type { PendingMessage } from './conversation-recovery'

export function createMessage(
  model: DocumentModel,
  text: string,
  pageId: string | undefined,
  workspaceId: string | undefined,
  answer?: AgentAnswer,
  attachmentIds: string[] = []
): PendingMessage {
  if (pageId && !model.slideOrder.includes(pageId))
    throw new Error('原页面已变更，请重新选择修改范围。')
  const decision = answer?.[0]?.decision
  return {
    key: crypto.randomUUID(),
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
      body: command.body,
      idempotencyKey: command.key,
      workspaceId: command.workspaceId,
    })
  ).data
}
