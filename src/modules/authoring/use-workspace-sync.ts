import type { Message, MessageList, Proposal, ProposalList } from '@aippt/protocol/types'
import { api } from '../shared/api'

// 接口按时间升序分页，只有读完同一个快照才能把流式回复和较早的用户要求按原顺序放回会话。
export async function readConversation(
  deckId: string,
  workspaceId: string | undefined,
  valid: () => boolean
) {
  async function read<T extends MessageList | ProposalList>(
    kind: 'messages' | 'proposals',
    schema: 'MessageList' | 'ProposalList'
  ) {
    const rows: Array<Message | Proposal> = []
    let cursor: string | null = null
    do {
      const query = new URLSearchParams({ limit: '100' })
      if (cursor) query.set('cursor', cursor)
      const page: T = (
        await api.request<T>(`/decks/${deckId}/${kind}?${query}`, { schema, workspaceId })
      ).data
      if (!valid()) return []
      rows.push(...page.items)
      cursor = page.nextCursor
    } while (cursor)
    return rows as T['items']
  }
  const [messages, proposals] = await Promise.all([
    read<MessageList>('messages', 'MessageList'),
    read<ProposalList>('proposals', 'ProposalList'),
  ])
  return { messages, proposals }
}
