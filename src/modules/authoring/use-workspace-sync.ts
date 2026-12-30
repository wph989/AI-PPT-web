import type {
  Message,
  MessageList,
  Proposal,
  ProposalList,
  WorkspaceSnapshot,
} from '@aippt/protocol/types'
import { computed, reactive, ref, type ComputedRef, type Ref } from 'vue'
import { api, isAccessDenied } from '../shared/api'

export async function readWorkspaceSnapshot(deckId: string, scope: string | null) {
  const { data } = await api.request<WorkspaceSnapshot>(`/decks/${deckId}/workspace`, {
    schema: 'WorkspaceSnapshot',
    workspaceId: scope ?? undefined,
  })
  return data
}

interface ConversationHistory {
  displayedMessages: ComputedRef<Message[]>
  proposals: Ref<Proposal[]>
  error: ComputedRef<string>
  accept(deckId: string, id: string, text: string): void
  refresh(deckId: string, kind: keyof ConversationPages): Promise<boolean>
  reset(): void
}

export function useConversationHistory(
  contextFor: (deckId: string) => { scope: string | null; valid: () => boolean }
): ConversationHistory {
  const reads = { messages: 0, proposals: 0 }
  const failures = reactive({ messages: '', proposals: '' })
  const messages = ref<Message[]>([])
  const accepted = ref<Message[]>([])
  const proposals = ref<Proposal[]>([])
  const displayedMessages = computed(() => [...messages.value, ...accepted.value])
  const error = computed(() => failures.messages || failures.proposals)

  function accept(deckId: string, id: string, text: string) {
    if (displayedMessages.value.some((item) => item.id === id)) return
    accepted.value.push({
      id,
      role: 'user',
      text,
      deckId,
      createdAt: new Date().toISOString(),
      proposal: null,
    })
  }

  async function refresh(deckId: string, kind: keyof ConversationPages) {
    const request = ++reads[kind]
    const context = contextFor(deckId)
    const valid = () => context.valid() && request === reads[kind]
    try {
      if (!valid()) return false
      if (kind === 'messages') {
        const items = await readConversationPages(deckId, kind, context.scope ?? undefined, valid)
        if (!items || !valid()) return false
        messages.value = items
        // 受理回执先到达时保留本地消息，直到正式列表包含同一 ID。
        const ids = new Set(items.map((item) => item.id))
        accepted.value = accepted.value.filter((item) => !ids.has(item.id))
      } else {
        const items = await readConversationPages(deckId, kind, context.scope ?? undefined, valid)
        if (!items || !valid()) return false
        proposals.value = items
      }
      failures[kind] = ''
      return true
    } catch (failure) {
      if (!valid()) return false
      const denied = isAccessDenied(failure)
      if (denied) {
        if (kind === 'messages') {
          messages.value = []
          accepted.value = []
        } else proposals.value = []
      }
      failures[kind] = failure instanceof Error ? failure.message : '对话读取失败，请重试。'
      // 明确拒绝访问后停止重复核对。瞬时错误由对话轮询恢复。
      return denied
    }
  }

  function reset() {
    // 同一文稿被撤权时也使在途列表失效，避免迟到的结果重新显示原内容。
    reads.messages++
    reads.proposals++
    failures.messages = ''
    failures.proposals = ''
    messages.value = []
    accepted.value = []
    proposals.value = []
  }

  return { displayedMessages, proposals, error, accept, refresh, reset }
}

// 接口按时间升序分页。每次读完该游标对应的消息或提案，保持顺序和范围一致。
async function readConversationPages<K extends keyof ConversationPages>(
  deckId: string,
  kind: K,
  workspaceId: string | undefined,
  valid: () => boolean
): Promise<ConversationPages[K][] | null> {
  const schema = kind === 'messages' ? 'MessageList' : 'ProposalList'
  const rows: Array<Message | Proposal> = []
  let cursor: string | null = null
  do {
    const query = new URLSearchParams({ limit: '100' })
    if (cursor) query.set('cursor', cursor)
    const page: MessageList | ProposalList = (
      await api.request<MessageList | ProposalList>(`/decks/${deckId}/${kind}?${query}`, {
        schema,
        workspaceId,
      })
    ).data
    if (!valid()) return null
    if (page.items.some((item) => item.deckId !== deckId))
      throw new Error(
        kind === 'messages' ? '对话消息与当前文稿不一致。' : '修改提案与当前文稿不一致。'
      )
    rows.push(...page.items)
    cursor = page.nextCursor
  } while (cursor)
  return rows as ConversationPages[K][]
}

interface ConversationPages {
  messages: Message
  proposals: Proposal
}
