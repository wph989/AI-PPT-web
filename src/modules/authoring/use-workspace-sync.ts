import {
  readWindow,
  prependMessages,
  type BranchOrigin,
  type EarlierMessages,
  type QuestionVersions,
} from '../conversations/message-window'
import {
  mergeUpdate,
  type ConversationTarget,
  type ConversationUpdate,
} from '../conversations/stream'
import type { Message, Proposal, ProposalList, WorkspaceSnapshot } from '@aippt/protocol/types'
import { computed, reactive, ref, shallowRef, type ComputedRef, type Ref } from 'vue'
import { proposalStatusNames } from './use-proposal-application'
import { api, isAccessDenied, ApiError } from '../shared/api'

export async function readWorkspaceSnapshot(deckId: string, scope: string | null) {
  const { data } = await api.request<WorkspaceSnapshot>(`/decks/${deckId}/workspace`, {
    schema: 'WorkspaceSnapshot',
    workspaceId: scope ?? undefined,
  })
  return data
}

interface ConversationHistory {
  displayedMessages: ComputedRef<Message[]>
  versions: Ref<Map<string, QuestionVersions>>
  origin: Ref<BranchOrigin | undefined>
  earlier: ComputedRef<EarlierMessages | undefined>
  earlierProposals: ComputedRef<Proposal[]>
  error: ComputedRef<string>
  stream(update: ConversationUpdate): boolean
  accept(deckId: string, id: string, text: string, retryOf?: string): void
  refresh(deckId: string, kind: keyof ConversationPages): Promise<boolean>
  reset(): void
}

export function useConversationHistory(
  contextFor: (deckId: string) => { scope: string | null; valid: () => boolean },
  target: ConversationTarget = 'deck'
): ConversationHistory {
  const reads = { messages: 0, proposals: 0 }
  const failures = reactive({ messages: '', proposals: '' })
  // 增量合并按消息身份替换数组，不必为长历史中的每个正文、附件和工具回执创建深层代理。
  const messages = shallowRef<Message[]>([])
  const versions = shallowRef(new Map<string, QuestionVersions>())
  const origin = shallowRef<BranchOrigin>()
  let currentId = ''
  let windowPages = 1
  const more = ref<string | null>(null)
  const readingEarlier = ref(false)
  const pageError = ref('')
  const earlier = computed(() =>
    more.value
      ? { busy: readingEarlier.value, error: pageError.value, load: loadEarlier }
      : undefined
  )
  async function loadEarlier() {
    const id = currentId
    const cursor = more.value
    if (!id || !cursor || readingEarlier.value) return
    const context = contextFor(id)
    const request = reads.messages
    const valid = () => context.valid() && currentId === id && request === reads.messages
    if (!valid()) return
    readingEarlier.value = true
    pageError.value = ''
    try {
      const page = await readWindow(context.scope, target, id, cursor)
      if (!valid()) return
      messages.value = prependMessages(page.items, messages.value)
      versions.value = new Map([...page.versions, ...versions.value])
      if (page.origin) origin.value = page.origin
      windowPages++
      more.value = page.nextCursor
    } catch (error) {
      if (!valid()) return
      if (isAccessDenied(error)) {
        reset()
        failures.messages = error.message
      } else if (error instanceof ApiError && error.code === 'CURSOR_INVALID') {
        // 长时间停留后用新快照恢复相同深度，避免过期游标使旧消息永久无法读取。
        await refresh(id, 'messages', windowPages + 1)
      } else pageError.value = error instanceof Error ? error.message : '较早的消息暂时无法加载。'
    } finally {
      if (valid()) readingEarlier.value = false
    }
  }
  let inflight: Map<string, ConversationUpdate> | undefined
  function stream(update: ConversationUpdate) {
    if (!currentId || !contextFor(currentId).valid()) return false
    const next = mergeUpdate(messages.value, update, target, currentId)
    if (!next) return false
    if (update.messages.length) inflight?.set(update.taskId, update)
    messages.value = next
    accepted.value = accepted.value.filter((row) => !next.some((m) => m.id === row.id))
    return true
  }
  const accepted = ref<Message[]>([])
  const proposals = ref<Proposal[]>([])
  const byMessage = computed(() => new Map(proposals.value.map((p) => [p.messageId, p])))
  const displayedMessages = computed(() => {
    // 消息与提案分别刷新，已应用或放弃后用新修订替换历史快照，保留助手撰写的补充说明。
    const rows = messages.value.map((message) => {
      if (message.role !== 'assistant') return message
      const listed = byMessage.value.get(message.id)
      const original = message.proposal
      const proposal =
        listed && (!original || listed.revision >= original.revision) ? listed : original
      if (!proposal) return message
      const prompt = '待确认：' + proposal.summary + '。请预览后应用，当前正文保持不变。'
      const text =
        message.text === prompt && proposal.status !== 'awaiting_confirmation'
          ? proposalStatusNames[proposal.status] + ' · ' + proposal.summary
          : message.text
      return proposal === original && text === message.text
        ? message
        : { ...message, proposal, text }
    })
    return [...rows, ...accepted.value]
  })
  // 只加载最近一页消息时，较早的待办仍需能从当前对话访问。
  const earlierProposals = computed(() => {
    const visible = new Set(messages.value.filter((m) => m.role === 'assistant').map((m) => m.id))
    return proposals.value.filter(
      (p) => p.status === 'awaiting_confirmation' && !visible.has(p.messageId)
    )
  })
  const error = computed(() => failures.messages || failures.proposals)

  function accept(deckId: string, id: string, text: string, retryOf?: string) {
    currentId = deckId
    if (retryOf) {
      // 服务端已经替换无回复的提问。在新任务首帧到达之前也只展示一次，并保留原版本导航。
      messages.value = messages.value.filter((item) => item.id !== retryOf)
      accepted.value = accepted.value.filter((item) => item.id !== retryOf)
      const previous = versions.value.get(retryOf)
      if (previous) {
        const links = new Map(versions.value)
        links.delete(retryOf)
        links.set(id, previous)
        versions.value = links
      }
    }
    if (displayedMessages.value.some((item) => item.id === id)) return
    accepted.value.push({
      id,
      role: 'user',
      text,
      deckId: target === 'deck' ? deckId : null,
      ...(target === 'chat' ? { chatId: deckId } : {}),
      createdAt: new Date().toISOString(),
      proposal: null,
    })
  }

  async function refresh(deckId: string, kind: keyof ConversationPages, pages = windowPages) {
    const request = ++reads[kind]
    const context = contextFor(deckId)
    const valid = () => context.valid() && request === reads[kind]
    try {
      if (!valid()) return false
      if (kind === 'messages') {
        currentId = deckId
        inflight = new Map()
        readingEarlier.value = false
        pageError.value = ''
        let items: Message[] = []
        const links = new Map<string, QuestionVersions>()
        let parent: BranchOrigin | undefined
        let cursor: string | null = null
        let loaded = 0
        // 首屏只读取最近一页。终态刷新时至少覆盖当前已展开的记录，不让新回复挤掉正在看的第一条消息。
        const anchor = windowPages > 1 ? messages.value[0]?.id : undefined
        do {
          const page = await readWindow(context.scope, target, deckId, cursor ?? undefined)
          if (!valid()) return false
          items = prependMessages(page.items, items)
          for (const [id, version] of page.versions) links.set(id, version)
          if (page.origin) parent = page.origin
          loaded++
          cursor = page.nextCursor
        } while (
          cursor &&
          (loaded < pages ||
            (loaded === pages && anchor && !items.some((row) => row.id === anchor)))
        )
        if (!valid()) return false
        // SDK 的最新快照已包含前面所有增量，慢分页期间每个任务只保留一份。
        for (const update of inflight.values()) {
          const merged = mergeUpdate(items, update, target, deckId)
          if (!merged) return false
          items = merged
        }
        messages.value = items
        versions.value = links
        origin.value = parent
        windowPages = loaded
        more.value = cursor
        // 受理回执先到达时保留本地消息，直到正式列表包含同一 ID。
        const ids = new Set(items.map((item) => item.id))
        accepted.value = accepted.value.filter((item) => !ids.has(item.id))
      } else {
        const items = await readProposals(deckId, context.scope ?? undefined, valid)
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
          versions.value = new Map()
          origin.value = undefined
          more.value = null
          accepted.value = []
        } else proposals.value = []
      }
      failures[kind] = failure instanceof Error ? failure.message : '对话读取失败，请重试。'
      // 明确拒绝访问后停止重复核对。瞬时错误由对话轮询恢复。
      return denied
    } finally {
      if (kind === 'messages' && request === reads.messages) inflight = undefined
    }
  }

  function reset() {
    // 同一文稿被撤权时也使在途列表失效，避免迟到的结果重新显示原内容。
    currentId = ''
    windowPages = 1
    more.value = null
    readingEarlier.value = false
    pageError.value = ''
    inflight = undefined
    reads.messages++
    reads.proposals++
    failures.messages = ''
    failures.proposals = ''
    messages.value = []
    versions.value = new Map()
    origin.value = undefined
    accepted.value = []
    proposals.value = []
  }

  return {
    displayedMessages,
    versions,
    origin,
    earlier,
    earlierProposals,
    error,
    accept,
    refresh,
    reset,
    stream,
  }
}

// 待处理提案可能来自较早的消息，应独立完整读取。
async function readProposals(
  deckId: string,
  workspaceId: string | undefined,
  valid: () => boolean
): Promise<Proposal[] | null> {
  const rows: Proposal[] = []
  let cursor: string | null = null
  do {
    const query = new URLSearchParams({ limit: '100' })
    if (cursor) query.set('cursor', cursor)
    const page: ProposalList = (
      await api.request<ProposalList>(`/decks/${deckId}/proposals?${query}`, {
        schema: 'ProposalList',
        workspaceId,
      })
    ).data
    if (!valid()) return null
    if (page.items.some((item) => item.deckId !== deckId))
      throw new Error('修改提案与当前文稿不一致。')
    rows.push(...page.items)
    cursor = page.nextCursor
  } while (cursor)
  return rows
}

interface ConversationPages {
  messages: Message
  proposals: Proposal
}
