import type { MessageInput } from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'
import { isUuid } from '../shared/identity'
import { recoverySession } from '../shared/recovery-storage'
import { restoreAttachments, type ConversationAttachment } from './conversation-attachments'
import type { PendingProposal } from './use-proposal-application'

/** 结果尚未确认的消息；核对完成前保留原幂等键、正文、目标与基准。 */
export interface PendingMessage {
  afterMessageId?: string
  continueFrom?: string
  retryQuestion?: boolean
  fullAccess?: boolean
  key: string
  body: MessageInput
  workspaceId?: string
  /** 断线后用原运行和选项值核对回执，不能重新推算用户的选择。 */
  answer?: {
    threadId: string
    items: { id: string; reason: string; basisHash: string; payload: string | { text: string } }[]
  }
}
export interface TemplateSelection {
  versionId: string
  workspaceId?: string
}
/** 会话现场。字段名就是存储格式，改名会让已有记录读不回来。 */
export interface ConversationRecovery {
  initialFullAccess?: boolean
  pending: PendingMessage | null
  taskId: string | null
  /** undefined表示任务的资源范围尚未核对；null才表示已确认的个人范围。 */
  taskWorkspaceId: string | null | undefined
  draft: string
  failedDrafts?: string[]
  pageId?: string
  attachments: ConversationAttachment[]
  pendingProposal: PendingProposal | null
  templateSelection: TemplateSelection | null
}

/** 请求身份按账号和文稿隔离，只保存在本标签页；页面重开不会把未知写入换成新消息。 */
export function conversationRecovery(ownerId: string | undefined, deckId: string) {
  const key = `aippt:conversation:${ownerId}:${deckId}`
  const save = (record: ConversationRecovery) =>
    recoverySession.setItem(key, JSON.stringify(record))
  return {
    save,
    /** 工作台新建文稿后把主题和所选资料交给会话；这份文稿已有现场时不覆盖。 */
    seed(draft: string, attachments: ConversationAttachment[], fullAccess = false) {
      if (recoverySession.getItem(key)) return
      save({
        ...(fullAccess ? { initialFullAccess: true } : {}),
        pending: null,
        taskId: null,
        taskWorkspaceId: undefined,
        draft,
        attachments,
        pendingProposal: null,
        templateSelection: null,
      })
    },
    /** 记录损坏时抛出；待核对的消息和提案应用通过协议校验后才恢复。 */
    read(): ConversationRecovery {
      const saved = JSON.parse(
        recoverySession.getItem(key) ?? 'null'
      ) as Partial<ConversationRecovery> | null
      const record: ConversationRecovery = {
        ...(saved?.initialFullAccess === true ? { initialFullAccess: true } : {}),
        pending: null,
        taskId: saved?.taskId ?? null,
        taskWorkspaceId: undefined,
        draft: saved?.draft ?? '',
        failedDrafts: Array.isArray(saved?.failedDrafts)
          ? saved.failedDrafts.filter((draft) => typeof draft === 'string' && draft.trim())
          : [],
        pageId: isUuid(saved?.pageId) ? saved.pageId : undefined,
        attachments: restoreAttachments(saved?.attachments),
        pendingProposal: null,
        templateSelection: saved?.templateSelection ?? null,
      }
      if (
        saved?.pending &&
        (saved.pending.continueFrom === undefined ||
          (isUuid(saved.pending.continueFrom) &&
            !saved.pending.afterMessageId &&
            !saved.pending.answer &&
            !saved.pending.body?.respondsToDecisionId &&
            !saved.pending.retryQuestion)) &&
        (saved.pending.afterMessageId === undefined ||
          (isUuid(saved.pending.afterMessageId) &&
            !saved.pending.answer &&
            !saved.pending.body?.respondsToDecisionId)) &&
        !publicValidator.check('MessageInput', saved.pending.body).length
      )
        record.pending = saved.pending
      if (saved?.taskWorkspaceId === null || isUuid(saved?.taskWorkspaceId))
        record.taskWorkspaceId = saved.taskWorkspaceId
      if (
        saved?.pendingProposal &&
        !publicValidator.check('ProposalApplicationInput', saved.pendingProposal.body).length
      )
        record.pendingProposal = saved.pendingProposal
      return record
    },
  }
}
