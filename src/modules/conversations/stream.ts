import type { Message } from '@aippt/protocol/types'

export type ConversationTarget = 'chat' | 'deck'
export interface ConversationUpdate {
  taskId: string
  messages: Message[]
}

export function inConversation(message: Message, target: ConversationTarget, id: string) {
  return target === 'chat' ? message.chatId === id && !message.deckId : message.deckId === id
}

/** SDK 已按消息合并增量。这里按任务与分页历史对齐，重连期间不能回滚已完成的正文。 */
export function mergeUpdate(
  rows: Message[],
  update: ConversationUpdate,
  target: ConversationTarget,
  id: string
): Message[] | null {
  const messages = new Map(rows.map((row) => [row.id, row]))
  const seen = new Set<string>()
  let reorder = false
  for (const message of update.messages) {
    if (
      seen.has(message.id) ||
      !inConversation(message, target, id) ||
      message.taskId !== update.taskId
    )
      return null
    seen.add(message.id)
    const old = messages.get(message.id)
    if (old && (old.taskId !== update.taskId || old.role !== message.role)) return null
    if (old && message.streaming && (!old.streaming || old.text.startsWith(message.text))) continue
    if (!old || old.createdAt !== message.createdAt) reorder = true
    messages.set(message.id, message)
  }
  // 仅移除被当前任务正式消息替换的临时回答。空快照不证明已读内容已删除。
  if (seen.size) {
    for (const row of rows)
      if (row.taskId === update.taskId && row.streaming && !seen.has(row.id))
        messages.delete(row.id)
  }
  const next = Array.from(messages.values())
  return reorder
    ? next.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
    : next
}
