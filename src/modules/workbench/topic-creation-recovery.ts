import { translate } from './messages'
import { isUuid } from '../shared/identity'
import { recoverySession } from '../shared/recovery-storage'
import type { CreateDeck } from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'
import {
  restoreAttachments,
  type ConversationAttachment,
} from '../authoring/conversation-attachments'
import type { SourcePolicyRequest } from '../knowledge/source-policy-recovery'

function validLibraries(value: { id: string; name: string }[]) {
  return (
    Array.isArray(value) &&
    value.length <= 100 &&
    value.every((item) => item && isUuid(item.id) && typeof item.name === 'string') &&
    new Set(value.map((item) => item.id)).size === value.length
  )
}
function validAttachments(value: ConversationAttachment[]) {
  return (
    Array.isArray(value) &&
    restoreAttachments(value).length === value.length &&
    new Set(value.map((item) => item.sourceId)).size === value.length
  )
}

export interface TopicCreation {
  ownerId: string
  topic: string
  create: { key: string; body: CreateDeck }
  /** 创建前选择的确切资料版本，交接到会话后由消息发送时再次校验权限。 */
  attachments?: ConversationAttachment[]
  libraries?: { id: string; name: string }[]
  sourceRequest?: SourcePolicyRequest
  sourceConflict?: boolean
  sourceRejected?: boolean
  deckId?: string
}
export const topicCreationKey = (ownerId: string) => `aippt:topic-creation:${ownerId}`
export interface WorkbenchDraft {
  topic: string
  attachments: ConversationAttachment[]
  libraries: { id: string; name: string }[]
}
export const workbenchDraftKey = (ownerId: string) => `aippt:workbench-draft:${ownerId}`
/** 保存尚未提交的主题和资料选择；全部清空后不留记录。 */
export function saveWorkbenchDraft(ownerId: string, draft: WorkbenchDraft) {
  const key = workbenchDraftKey(ownerId)
  if (!draft.topic && !draft.attachments.length && !draft.libraries.length)
    recoverySession.removeItem(key)
  else recoverySession.setItem(key, JSON.stringify(draft))
}
export function readWorkbenchDraft(ownerId: string): WorkbenchDraft | null {
  const raw = recoverySession.getItem(workbenchDraftKey(ownerId))
  if (!raw) return null
  const value = JSON.parse(raw) as WorkbenchDraft
  if (
    !value ||
    typeof value.topic !== 'string' ||
    value.topic.length > 20_000 ||
    !validAttachments(value.attachments) ||
    !validLibraries(value.libraries)
  )
    throw new Error(translate('decks.draftReadFailed'))
  return value
}
export function readTopicCreation(ownerId: string): TopicCreation | null {
  const raw = recoverySession.getItem(topicCreationKey(ownerId))
  if (!raw) return null
  const value = JSON.parse(raw) as TopicCreation
  if (
    !value ||
    value.ownerId !== ownerId ||
    typeof value.topic !== 'string' ||
    !value.topic.trim() ||
    value.topic.length > 20_000 ||
    !isUuid(value.create?.key) ||
    publicValidator.check('CreateDeck', value.create?.body).length ||
    value.create.body.origin !== 'blank' ||
    (value.attachments !== undefined && !validAttachments(value.attachments)) ||
    (value.libraries !== undefined && !validLibraries(value.libraries)) ||
    (value.sourceConflict !== undefined && typeof value.sourceConflict !== 'boolean') ||
    (value.sourceRejected !== undefined && typeof value.sourceRejected !== 'boolean') ||
    (value.sourceRequest !== undefined &&
      (!value.sourceRequest ||
        !value.deckId ||
        value.sourceRequest.version !== 1 ||
        value.sourceRequest.ownerId !== ownerId ||
        value.sourceRequest.deckId !== value.deckId ||
        !isUuid(value.sourceRequest.key) ||
        !/^"\d+"$/.test(value.sourceRequest.etag) ||
        publicValidator.check('SourcePolicy', value.sourceRequest.body).length)) ||
    (value.deckId !== undefined && !isUuid(value.deckId))
  )
    throw new Error(translate('decks.invalidTopicRecord'))
  if (value.sourceRequest && !value.sourceRejected) {
    const policy = value.sourceRequest.body
    // 未知请求恢复后仍须锁定原选择，不能显示一组资料却重放另一份正文。
    if (
      policy.mode !== 'selected_only' ||
      policy.webSearch ||
      policy.imageSearch ||
      policy.knowledgeBaseImages ||
      JSON.stringify(policy.priority) !== '["user_material"]' ||
      JSON.stringify(policy.knowledgeBaseIds) !==
        JSON.stringify((value.libraries ?? []).map((item) => item.id)) ||
      JSON.stringify(policy.sourceVersionIds) !==
        JSON.stringify((value.attachments ?? []).map((item) => item.sourceVersionId))
    )
      throw new Error(translate('decks.sourceRecordMismatch'))
  }
  return value
}
export function saveTopicCreation(value: TopicCreation) {
  recoverySession.setItem(topicCreationKey(value.ownerId), JSON.stringify(value))
}
export function clearTopicCreation(ownerId: string) {
  recoverySession.removeItem(topicCreationKey(ownerId))
  recoverySession.removeItem(workbenchDraftKey(ownerId))
}
