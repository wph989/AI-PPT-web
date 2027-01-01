import type { Message, MessageList } from '@aippt/protocol/types'
import { api } from '../shared/api'
import { isUuid } from '../shared/identity'
import { inConversation, type ConversationTarget } from './stream'

export interface EarlierMessages {
  busy: boolean
  error: string
  load: () => Promise<void>
}

export interface VersionTarget {
  chatId: string
  messageId: string
}
export type BranchOrigin = VersionTarget & { anchor: string }
export type ChatMatch = { chatId: string; query: string; matchId?: string }
export type MessageLocation = (VersionTarget & { offset?: number }) | ChatMatch

export interface QuestionVersions {
  position: number
  total: number
  prev?: VersionTarget
  next?: VersionTarget
}

// 仅接受本站消息页上的分支来源，且锚点必须是已读取的本页回复。
export function branchOrigin(
  header: string | null,
  id: string,
  items: Message[]
): BranchOrigin | undefined {
  if (!header || header.length > 4608) return
  for (const link of header.split(/,\s*/)) {
    const match = link.match(
      /^<\/api\/v1\/agent\/chats\/([\da-f-]+)\/messages#([\da-f-]+)>; rel="up"; anchor="#([\da-f-]+)"$/
    )
    if (!match) continue
    const [, chatId, messageId, anchor] = match
    if (
      isUuid(chatId) &&
      chatId !== id &&
      isUuid(messageId) &&
      isUuid(anchor) &&
      items.some(
        (row) =>
          row.id === anchor &&
          row.chatId === id &&
          row.role === 'assistant' &&
          !row.streaming &&
          !row.stopped &&
          !row.decision
      )
    ) {
      return { chatId, messageId, anchor }
    }
  }
}

// 只提取本站消息资源的身份。链接不能决定目标地址、工作区、项目或要提交的内容。
export function questionVersions(header: string | null, items: Message[]) {
  const result = new Map<string, QuestionVersions>()
  if (!header || header.length > 4608) return result
  const anchors = new Set(items.filter((item) => item.role === 'user').map((item) => item.id))
  for (const link of header.split(/,\s*/)) {
    const match = link.match(
      /^<\/api\/v1\/agent\/chats\/([\da-f-]+)\/messages#([\da-f-]+)>; rel="(prev|next)"; anchor="#([\da-f-]+)"; position=(\d+); total=(\d+)$/
    )
    if (!match) continue
    const [, chatId, messageId, direction, anchor, index, count] = match
    const position = Number(index)
    const total = Number(count)
    if (
      !isUuid(chatId) ||
      !isUuid(messageId) ||
      !anchor ||
      !anchors.has(anchor) ||
      !Number.isSafeInteger(total) ||
      !Number.isSafeInteger(position) ||
      position < 1 ||
      position > total ||
      (direction === 'prev' ? position === 1 : position === total)
    )
      continue
    const versions: QuestionVersions = result.get(anchor) ?? { position, total }
    if (versions.position !== position || versions.total !== total) continue
    versions[direction === 'prev' ? 'prev' : 'next'] = { chatId, messageId }
    result.set(anchor, versions)
  }
  return result
}

export async function readWindow(
  scope: string | null,
  target: ConversationTarget,
  id: string,
  cursor?: string
) {
  const prefix = target === 'deck' ? 'decks' : 'agent/chats'
  const params = new URLSearchParams({ limit: '60', direction: 'older' })
  if (cursor) params.set('cursor', cursor)
  const { data, link } = await api.request<MessageList>(`/${prefix}/${id}/messages?${params}`, {
    schema: 'MessageList',
    workspaceId: scope ?? undefined,
  })
  if (data.items.some((message) => !inConversation(message, target, id)))
    throw new Error('消息与当前对话不一致。')
  return {
    ...data,
    origin: target === 'chat' ? branchOrigin(link ?? null, id, data.items) : undefined,
    versions: questionVersions(target === 'chat' ? (link ?? null) : null, data.items),
  }
}

/** 消息按时间升序显示。历史页与实时流重叠时保留较新的流式内容和工具回执。 */
export function prependMessages(older: Message[], current: Message[]) {
  const ids = new Set(current.map((item) => item.id))
  return [...older.filter((item) => !ids.has(item.id)), ...current]
}
