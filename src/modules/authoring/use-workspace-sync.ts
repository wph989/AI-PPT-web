import { translate } from './messages'
import { ref, toRaw, type Ref } from 'vue'
import type {
  Message,
  MessageList,
  Proposal,
  ProposalList,
  Task,
  WorkspaceSnapshot,
} from '@aippt/protocol/types'
import { api, ApiError, isAccessDenied } from '../shared/api'
import { isTaskFinished } from './task-state'

const failureText = (value: unknown) =>
  value instanceof Error ? value.message : translate('会话请求失败，请刷新重试。')

interface WorkspaceSyncOptions {
  deckId: string
  /** 工作区处于激活状态；被缓存停用或卸载后，迟到的结果一律丢弃。 */
  active(): boolean
  canRead(): boolean
  canReadTasks(): boolean
  error: Ref<string>
  /** 本地已经绑定的创作任务；没有绑定时才从工作区列出的进行中任务里查找。 */
  boundTaskId(): string | null
  bindTask(id: string): void
  /** 首份快照落位时调用一次，交给编辑器作入口快照。 */
  onFirstSnapshot(workspace: WorkspaceSnapshot): void
  /** 有读取没成功或被作废：任务快照不能再算核对完。 */
  onIncomplete(): void
  /** 服务器明确收回了读取资格：已读内容清空后，任务进度与编辑器入口一并收回。 */
  onRevoked(): void
}

/**
 * 文稿工作区的读取：正文快照、对话记录和提案。
 * 一轮读取独占门禁，期间到来的读取合并为紧随其后的一轮；停用、撤权或显式重试会推进代次，迟到的结果不再写回。
 */
export function useWorkspaceSync(options: WorkspaceSyncOptions) {
  const { deckId, error, active, canRead } = options
  // 写明类型：逐层展开的推断结果太长，编译器无法把它写进这个函数的返回类型。
  const snapshot = ref<WorkspaceSnapshot | null>(null) as Ref<WorkspaceSnapshot | null>,
    messages = ref<Message[]>([]) as Ref<Message[]>,
    proposals = ref<Proposal[]>([]) as Ref<Proposal[]>
  const loading = ref(false),
    messagesLoading = ref(false),
    messagesLoaded = ref(false),
    proposalLoading = ref(false)
  let generation = 0
  // 读取门禁与界面上的“读取中”分开：后台核对同样独占一轮读取，但不占用前台状态。
  let refreshing = false,
    refreshQueued = false,
    queuedQuiet = true
  // 工作区快照按请求发起的先后落位：保存后的单独读取与整轮核对并行时，先发起的迟到结果不能盖掉后发起的。
  let workspaceReads = 0,
    workspaceApplied = 0
  // 首份快照只向编辑器交接一次；读取资格收回后重新计。
  let initialEntry = true
  let completedAt = 0
  // 读取留下的失败说明在下一次完整读取成功后自行撤下；发送、提案等操作留下的说明不受影响。
  let readError = ''

  // 操作被拒只说明原因，不清空已经读到的内容；读取资格是否还在，由随后的一次静默核对确认。
  function failure(value: unknown) {
    readError = ''
    error.value = failureText(value)
    if (isAccessDenied(value)) void refreshQuietly()
  }
  function readFailure(value: unknown) {
    readError = failureText(value)
    error.value = readError
    // 有读取没成功时，下一轮任务核对必须重新读全，不能按“没有新进展”跳过。
    options.onIncomplete()
    if (isAccessDenied(value)) {
      snapshot.value = null
      initialEntry = true
      messages.value = []
      messagesLoaded.value = false
      options.onRevoked()
    }
  }
  function readRecovered() {
    if (readError && error.value === readError) error.value = ''
    readError = ''
  }
  async function readWorkspaceSnapshot() {
    const order = ++workspaceReads
    const workspace = (
      await api.request<WorkspaceSnapshot>(`/decks/${deckId}/workspace`, {
        schema: 'WorkspaceSnapshot',
      })
    ).data
    return {
      workspace,
      // 调用方确认这一轮仍然有效后再落位；已有更晚发起的读取落位时返回false。
      apply(replace = true) {
        if (
          order < workspaceApplied ||
          workspace.documentModel.contentRevision <
            (snapshot.value?.documentModel.contentRevision ?? 0)
        )
          return false
        workspaceApplied = order
        if (replace) snapshot.value = workspace
        return true
      },
    }
  }
  // 画布轮询和会话刷新共享请求顺序。无变化时保留原对象，避免每轮重建大纲与溯源。
  async function readForEditor() {
    const current = generation
    const { workspace, apply } = await readWorkspaceSnapshot()
    const previous = snapshot.value
    if (
      !active() ||
      !canRead() ||
      current !== generation ||
      !previous ||
      workspace.deck.id !== deckId ||
      workspace.deck.ownerId !== previous.deck.ownerId
    )
      return workspace
    const changed =
      workspace.documentModel.contentRevision !== previous.documentModel.contentRevision ||
      workspace.writeControl.revision !== previous.writeControl.revision ||
      workspace.writeControl.mode !== previous.writeControl.mode ||
      workspace.deck.revision !== previous.deck.revision ||
      workspace.sourcePolicy.revision !== previous.sourcePolicy.revision
    // 即使内容相同也要记录请求顺序，防止较早的只读状态迟到后覆盖当前状态。
    return apply(changed) ? workspace : toRaw(previous)
  }
  /** 编辑器保存后单独更新正文快照：慢聊天记录不能使历史版本及导出信息一直停留在旧状态。 */
  async function refreshAfterEdit() {
    if (!active() || !canRead()) return
    const current = generation
    try {
      const { apply } = await readWorkspaceSnapshot()
      if (active() && canRead() && current === generation) apply()
    } catch (value) {
      if (active() && current === generation) readFailure(value)
    }
  }
  /** 作废在途读取。旧请求仍可能返回；清理等待状态时同步推进代次，避免迟到结果写回新一轮读取。 */
  function invalidate() {
    generation++
    refreshing = false
    refreshQueued = false
    options.onIncomplete()
    loading.value = false
    messagesLoading.value = false
  }
  /** 失去读取资格：作废在途读取并清空已读内容。 */
  function reset() {
    invalidate()
    snapshot.value = null
    messages.value = []
    messagesLoaded.value = false
    initialEntry = true
  }
  function retryWorkspace() {
    if (!active() || !canRead()) return
    // 正文失败后的显式重试不能排在慢聊天之后；新代次独立恢复正文和消息。
    invalidate()
    void refresh()
  }
  /** 用户发起或进入页面时的读取：呈现读取中，并撤下旧的失败说明。 */
  function refresh() {
    return syncWorkspace(false)
  }
  /** 任务核对带出的读取：不改变界面上的读取状态，也不撤下操作留下的说明。 */
  function refreshQuietly() {
    return syncWorkspace(true)
  }
  /** 重新激活时补读：正文可能早于聊天抵达，被停用打断的消息不能因已有正文快照而跳过。 */
  function resume() {
    if ((!snapshot.value || !messagesLoaded.value) && !refreshing) void refresh()
  }
  async function syncWorkspace(quiet: boolean) {
    if (!active() || !canRead()) return
    if (!quiet) {
      // 即使要排在一轮后台核对之后，也立即呈现读取中。
      loading.value = true
      error.value = ''
    }
    if (refreshing) {
      // 恢复旧任务绑定可能发生在消息仍在读取时；接续刷新，不能丢掉重新发现创作任务的请求。
      queuedQuiet = refreshQueued ? queuedQuiet && quiet : quiet
      refreshQueued = true
      return
    }
    const current = generation
    let revoked = false,
      complete = false
    refreshing = true
    const reportFailure = (value: unknown) => {
      if (active() && current === generation) {
        if (isAccessDenied(value)) revoked = true
        readFailure(value)
      }
      return false
    }
    const readWorkspace = async () => {
      const { workspace, apply } = await readWorkspaceSnapshot()
      if (!active() || !canRead() || current !== generation || revoked) return false
      // 正文不等待聊天分页；首次快照只交接一次，重新打开编辑器仍读取最新授权状态。
      if (apply() && initialEntry) {
        initialEntry = false
        options.onFirstSnapshot(workspace)
      }
      if (!options.boundTaskId() && workspace.activeTaskIds.length && options.canReadTasks()) {
        // 工作区同时列出导出等任务；逐个核对能力和文稿，避免误绑后阻挡新消息。
        for (const id of workspace.activeTaskIds) {
          let result: Task
          try {
            result = (await api.request<Task>(`/tasks/${id}`, { schema: 'Task' })).data
          } catch (value) {
            // 读不到的任务不参与绑定，也不能据此判定整份文稿不可读。
            if (value instanceof ApiError && [403, 404].includes(value.status)) continue
            throw value
          }
          if (!active() || current !== generation || revoked) return false
          if (
            result.capability !== 'agent.execute' ||
            result.deckId !== deckId ||
            isTaskFinished(result)
          )
            continue
          options.bindTask(id)
          break
        }
      }
      return loadProposals()
    }
    // 对话记录要完整才能核对提案与回复的对应关系：逐页读完再一次替换，轮询期间列表不会先缩短再变长。
    const readMessages = async () => {
      if (!quiet) {
        messagesLoaded.value = false
        messagesLoading.value = true
      }
      try {
        const restored: Message[] = []
        let cursor: string | null = null
        do {
          const query = new URLSearchParams({ limit: '100' })
          if (cursor) query.set('cursor', cursor)
          const page = (
            await api.request<MessageList>(`/decks/${deckId}/messages?${query}`, {
              schema: 'MessageList',
            })
          ).data
          if (!active() || current !== generation || revoked) return false
          restored.push(...page.items)
          cursor = page.nextCursor
        } while (cursor)
        if (!active() || current !== generation || revoked) return false
        messages.value = restored
        messagesLoaded.value = true
        return true
      } finally {
        if (!quiet && current === generation) messagesLoading.value = false
      }
    }
    try {
      // 等待两个读取都收束后再释放刷新门禁，防止失败分支与下一轮请求交错写入。
      complete = (
        await Promise.all([
          readWorkspace().catch(reportFailure),
          readMessages().catch(reportFailure),
        ])
      ).every(Boolean)
    } finally {
      if (current === generation) {
        refreshing = false
        if (!quiet) loading.value = false
        if (complete) {
          completedAt = Date.now()
          readRecovered()
        } else options.onIncomplete()
        if (refreshQueued && active() && canRead()) {
          refreshQueued = false
          void syncWorkspace(queuedQuiet)
        }
      }
    }
  }
  /** 返回这一轮是否读完了提案；失败或让位给另一轮读取时由下一次核对补读。 */
  async function loadProposals() {
    if (!canRead() || proposalLoading.value) return false
    const current = generation
    proposalLoading.value = true
    try {
      const result = (
        await api.request<ProposalList>(`/decks/${deckId}/proposals?limit=100`, {
          schema: 'ProposalList',
        })
      ).data
      if (!active() || current !== generation) return false
      proposals.value = result.items
      return true
    } catch (value) {
      if (!active() || current !== generation) return false
      // 提案读取失败不能清空消息中的提案状态，避免把网络失败显示成没有提案。
      if (!isAccessDenied(value)) {
        readFailure(value)
        return false
      }
      proposals.value = []
      return true
    } finally {
      proposalLoading.value = false
    }
  }
  return {
    snapshot,
    messages,
    proposals,
    loading,
    messagesLoading,
    messagesLoaded,
    proposalLoading,
    /** 当前读取代次；任务核对和发送流程据此丢弃失效后的结果。 */
    generation: () => generation,
    /** 最近一次完整读完正文、消息和提案的时间。 */
    completedAt: () => completedAt,
    refresh,
    refreshQuietly,
    readForEditor,
    refreshAfterEdit,
    retryWorkspace,
    resume,
    invalidate,
    reset,
    loadProposals,
    failure,
    readFailure,
  }
}
