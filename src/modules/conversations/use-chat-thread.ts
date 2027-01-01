import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import type { AgentChat, AgentOptions, Message, MessageAccepted } from '@aippt/protocol/types'
import { api, ApiError, isOutcomeUnknown } from '../shared/api'
import { useSession } from '../identity/session'
import { useConversationTask } from '../authoring/use-conversation-task'
import { useConversationHistory } from '../authoring/use-workspace-sync'
import {
  composerStorage,
  saveGuestDraft,
  takeGuestDraft,
  type ChatCommand,
  type ComposerSnapshot,
} from './recovery'
import { originalFiles, persistentOptions, type ChatFile } from './options'
import { chatTitle } from './history-groups'
import { useConversationNotices } from './use-conversation-notices'

interface Navigation {
  chatId: () => string | null
  projectId: () => string | null
  open: (id: string | null, projectId?: string | null, replace?: boolean) => void
  deck: (id: string, projectId: string | null) => void
  login: () => void
  refresh: () => void
}

export function useChatThread(nav: Navigation) {
  const session = useSession()
  const owner = computed(() => session.me?.user.id)
  const workspace = computed(() =>
    session.activeScope === 'personal' ? undefined : session.activeScope
  )
  const identity = computed(() => [owner.value, workspace.value].join('/'))
  const chat = shallowRef<AgentChat | null>(null)
  const draft = ref('')
  const files = ref<ChatFile[]>([])
  const options = ref<AgentOptions>({})
  const pending = shallowRef<ChatCommand>()
  const sentMessageId = ref<string>()
  const failed = ref<string[]>([])
  const failure = shallowRef<{ task: string; message: string }>()
  const sending = ref(false)
  const loading = ref(false)
  const error = ref('')
  const blocked = ref(false)
  const project = computed(() => (chat.value ? chat.value.projectId : nav.projectId()))
  const target = computed(() => (project.value ? { projectId: project.value } : {}))
  const showing = computed(() => nav.chatId() ?? 'new/' + (nav.projectId() ?? ''))
  let epoch = 0
  let activeKey = ''
  let activeIdentity = ''
  let disposed = false
  let creationError = ''

  function context(id: string) {
    const token = epoch
    return {
      scope: workspace.value ?? null,
      valid: () =>
        !disposed &&
        epoch === token &&
        identity.value === activeIdentity &&
        id === nav.chatId() &&
        id === activeKey,
    }
  }
  const history = useConversationHistory(context, 'chat')
  const {
    task,
    decisions,
    replies,
    awaitingSnapshot,
    interrupted,
    offline,
    lastStoppedReply,
    followUp,
    controlling,
    control,
    reset,
    accept,
    discover,
  } = useConversationTask({
    chatId: () => (disposed ? null : nav.chatId()),
    deckId: () => null,
    ownerId: () => owner.value,
    workspaceId: () => workspace.value,
    hasGenerationLock: () => false,
    stream: history.stream,
    openPresentation: (id) => openDeck(id),
    refresh: (id, parts) =>
      parts.messages ? history.refresh(id, 'messages') : Promise.resolve(true),
    error: (message) => {
      error.value = message
    },
    completed: (result) => {
      // 只有最终快照已核对的失败可以重新发起。网络断开或受理回执未知必须沿用原请求身份。
      if (result.state === 'failed' && result.error) {
        failure.value = { task: result.id, message: result.error.message }
      }
      nav.refresh()
    },
  })
  const displayedError = computed(() => error.value || history.error.value)
  const retryable = computed(() => {
    const last = failure.value
    const stopped = lastStoppedReply.value
    const taskId =
      stopped &&
      !history.displayedMessages.value.some(
        (message) =>
          message.taskId === stopped.id && message.role === 'assistant' && message.text.trim()
      )
        ? stopped.id
        : last && last.message === error.value
          ? last.task
          : undefined
    if (
      !taskId ||
      sending.value ||
      pending.value ||
      blocked.value ||
      awaitingSnapshot.value ||
      replies.value.length
    )
      return
    const question = [...history.displayedMessages.value]
      .reverse()
      .find((message) => message.role !== 'system')
    if (question?.role !== 'user' || question.taskId !== taskId) return
    if (
      question.attachments?.length &&
      ((options.value.toolIds && !options.value.toolIds.includes('attachments')) ||
        !originalFiles(question).length)
    )
      return
    return question
  })
  function retryReply() {
    const question = retryable.value
    if (question) send(question, question.text, { retryOf: question.id })
  }
  function snapshot(): ComposerSnapshot {
    return {
      draft: draft.value,
      files: files.value,
      options: persistentOptions(options.value),
      pending: pending.value,
      failed: failed.value,
    }
  }
  function persist() {
    if (
      !owner.value ||
      disposed ||
      loading.value ||
      blocked.value ||
      activeIdentity !== identity.value ||
      activeKey !== showing.value
    )
      return
    try {
      composerStorage(owner.value, workspace.value, activeKey).save(snapshot())
    } catch {
      error.value = '无法暂存输入，请在离开对话前复制草稿。'
    }
  }
  watch([draft, files, options, failed], persist, { deep: true, flush: 'sync' })

  function openDeck(id: string) {
    if (
      disposed ||
      pending.value ||
      !owner.value ||
      activeIdentity !== identity.value ||
      activeKey !== showing.value
    )
      return
    // 文稿接手同一运行；保留用户已输入的下一句，不把它当成工作台首条指令自动发送。
    try {
      const deck = composerStorage(owner.value, workspace.value, 'deck/' + id)
      if (!deck.read() || draft.value || files.value.length)
        deck.save({
          draft: draft.value,
          options: persistentOptions(options.value),
          files: files.value,
        })
      // 历史栏也经过这里。成功交接后停止原会话的暂存，避免重开时覆盖编辑器里的新草稿。
      composerStorage(owner.value, workspace.value, activeKey).clear()
      activeKey = ''
    } catch {
      error.value = '暂存草稿失败，请复制草稿后重新打开文稿。'
      return
    }
    nav.deck(id, project.value)
  }

  async function load() {
    const user = owner.value
    const sessionKey = identity.value
    const key = showing.value
    const chatId = nav.chatId()
    const token = ++epoch
    const valid = () =>
      !disposed && epoch === token && identity.value === sessionKey && showing.value === key
    reset()
    history.reset()
    loading.value = true
    activeIdentity = sessionKey
    activeKey = key
    chat.value = null
    sentMessageId.value = undefined
    pending.value = undefined
    sending.value = false
    error.value = creationError
    creationError = ''
    blocked.value = false
    draft.value = ''
    files.value = []
    failed.value = []
    failure.value = undefined
    options.value = {}
    try {
      if (!user) return
      const recovery = composerStorage(user, workspace.value, key).read()
      pending.value = recovery?.pending
      files.value = recovery?.files ?? []
      draft.value = recovery?.draft ?? ''
      failed.value = recovery?.failed ?? []
      options.value = persistentOptions(recovery?.options ?? {})
      if (!chatId) {
        if (!nav.projectId() && !workspace.value) {
          const guest = takeGuestDraft()
          if (guest) {
            if (draft.value && draft.value !== guest) failed.value.unshift(draft.value)
            draft.value = guest
          }
        }
        return
      }
      let createdBranch: AgentChat | undefined
      if (recovery?.branch) {
        const { sourceId, replyId, create } = recovery.branch
        try {
          // 分支只创建一次，不发送提问。回执丢失后刷新仍沿用相同目标 ID 和分叉点。
          const { data } = await api.request<AgentChat>('/agent/chats?fromReplyId=' + replyId, {
            method: 'POST',
            schema: 'AgentChat',
            workspaceId: workspace.value,
            body: create,
          })
          if (!valid()) return
          if (data.id !== chatId) throw new Error('新对话编号核对失败，请重新加载。')
          createdBranch = data
        } catch (e) {
          if (!valid()) return
          if (isOutcomeUnknown(e)) throw e
          composerStorage(user, workspace.value, key).clear()
          creationError = e instanceof Error ? e.message : '无法从这条回复创建对话。'
          nav.open(sourceId, create.projectId ?? null, true)
          return
        }
        // 已收到完整回执，暂存失败不应阻断阅读，也无需再请求一遍相同的对话信息。
        try {
          composerStorage(user, workspace.value, key).save(snapshot())
        } catch {
          error.value = '分支已创建，无法暂存输入，请在离开对话前复制草稿。'
        }
        nav.refresh()
      }
      if (!pending.value?.create) {
        const found = createdBranch ?? (await readChat(chatId))
        if (!valid()) return
        chat.value = found
        if (!recovery) options.value = persistentOptions(found.options)
        if (found.deckId && !pending.value) {
          openDeck(found.deckId)
          return
        }
        if (!found.deckId && !(await syncMessages(found, valid))) return
      }
      if (valid() && pending.value) {
        loading.value = false
        await retry()
      }
    } catch (e) {
      if (valid()) {
        error.value = e instanceof Error ? e.message : '对话读取失败，请重试。'
        blocked.value = true
      }
    } finally {
      if (valid()) {
        loading.value = false
        if (user && draft.value) persist()
      }
    }
  }

  async function readChat(id: string) {
    const { data } = await api.request<AgentChat>('/agent/chats/' + id, {
      schema: 'AgentChat',
      workspaceId: workspace.value,
    })
    if (data.id !== id) throw new Error('服务端返回的会话与当前对话不一致。')
    return data
  }
  async function syncMessages(found: AgentChat, valid: () => boolean) {
    const refreshed = await history.refresh(found.id, 'messages')
    if (!valid()) return false
    if (!refreshed || history.error.value) {
      if (history.error.value) blocked.value = true
      return false
    }
    // 首字前停止和失败都没有助手正文。重开时只核对最后一条未获回答的任务，不自动重发。
    const last = history.displayedMessages.value.findLast((item) => item.role !== 'system')
    const unresolved = last?.role === 'user' && last.taskId
    discover(!found.activeTaskIds.length && unresolved ? [unresolved] : found.activeTaskIds)
    return true
  }
  const notices = useConversationNotices(
    () =>
      owner.value && nav.chatId() ? [identity.value, 'chat', nav.chatId()].join('/') : undefined,
    () =>
      loading.value ||
      sending.value ||
      !!pending.value ||
      blocked.value ||
      !!history.earlier.value?.busy,
    async () => {
      const id = nav.chatId()
      if (!id) return
      const { valid } = context(id)
      if (!valid()) return
      try {
        const found = await readChat(id)
        if (!valid() || (chat.value && chat.value.revision > found.revision)) return
        if (found.deckId) {
          openDeck(found.deckId)
          return
        }
        // 项目决定记忆范围。另一个窗口移动对话后，先让用户核对再采用新范围。
        if (chat.value && found.projectId !== chat.value.projectId) {
          error.value = '这段对话已移动，重新加载后请核对项目和记忆范围。'
          blocked.value = true
          return
        }
        chat.value = found
        if (await syncMessages(found, valid)) nav.refresh()
      } catch (e) {
        if (!valid()) return
        blocked.value = true
        error.value = e instanceof Error ? e.message : '请重新加载以核对最新回复。'
      }
    }
  )
  function restore() {
    if (draft.value.trim() || sending.value || pending.value) return
    draft.value = failed.value.shift() ?? ''
  }
  function branchFromReply(reply: Message, title: string) {
    const source = chat.value
    const user = owner.value
    if (
      !source ||
      !user ||
      source.deckId ||
      !context(source.id).valid() ||
      loading.value ||
      sending.value ||
      pending.value ||
      blocked.value ||
      offline.value ||
      reply.role !== 'assistant' ||
      reply.chatId !== source.id ||
      reply.streaming ||
      reply.stopped ||
      reply.decision ||
      !reply.text.trim()
    )
      return
    const id = crypto.randomUUID()
    const projectId = source.projectId
    const create = {
      id,
      title: Array.from(title).slice(0, 120).join(''),
      ...(projectId ? { projectId } : {}),
    }
    try {
      // 新对话沿用当前工具和记忆偏好。未发出的草稿、附件和一次性搜索授权留在原处。
      composerStorage(user, workspace.value, source.id).save(snapshot())
      composerStorage(user, workspace.value, id).save({
        draft: '',
        files: [],
        options: persistentOptions(options.value),
        branch: { sourceId: source.id, replyId: reply.id, create },
      })
    } catch {
      error.value = '暂存空间不足，未创建分支。请先保存原对话草稿。'
      return
    }
    nav.open(id, projectId)
  }
  function send(
    question?: Message,
    edit?: string,
    action: Pick<ChatCommand, 'afterMessageId' | 'continueFrom' | 'retryOf'> = {}
  ) {
    const text = (edit ?? draft.value).trim()
    const user = owner.value
    if (!text || loading.value || sending.value || pending.value || blocked.value || offline.value)
      return
    if (!user) {
      try {
        saveGuestDraft(text)
      } catch {
        error.value = '无法暂存输入，请在登录前复制草稿。'
      }
      nav.login()
      return
    }
    const existing = nav.chatId()
    const { afterMessageId, continueFrom, retryOf } = action
    const resending = !!(retryOf || continueFrom)
    if (afterMessageId && (!existing || question || resending)) return
    // 继续回答与重试都针对历史消息，不带走用户给下一轮准备的附件和草稿。
    if (resending && (!existing || retryOf !== question?.id)) return
    if (continueFrom) {
      const last = history.displayedMessages.value.findLast((item) => item.role !== 'system')
      if (!last?.stopped || last.id !== continueFrom) return
    }
    const attachments = question ? originalFiles(question) : resending ? [] : files.value
    const branch = question && !resending
    const id = (!branch && existing) || crypto.randomUUID()
    const projectId = project.value
    const create = !existing || !!branch
    const command: ChatCommand = {
      id,
      key: crypto.randomUUID(),
      ...action,
      ...(create
        ? {
            create: {
              id,
              title: chatTitle(text, attachments[0]?.filename),
              ...(projectId ? { projectId } : {}),
              ...(question && existing
                ? { forkChatId: existing, beforeMessageId: question.id }
                : {}),
            },
          }
        : {}),
      body: {
        text,
        clientMessageId: crypto.randomUUID(),
        agent: question || resending ? persistentOptions(options.value) : options.value,
        expectedProjectId: projectId,
        attachmentIds: attachments.map((item) => item.assetId),
      },
    }
    try {
      // 创建会话和发消息分别具备幂等身份。刷新时即使创建回执丢失，也能找回同一条请求。
      composerStorage(user, workspace.value, id).save({
        ...snapshot(),
        draft: resending ? draft.value : '',
        pending: command,
        ...(branch ? { files: attachments, failed: [] } : {}),
      })
      if (create) {
        if (!question) composerStorage(user, workspace.value, activeKey).clear()
        nav.open(id, projectId, !question)
        return
      }
      pending.value = command
      // 保留待核对命令的原始内容，换一个偏好对象开启下一轮，避免改变幂等请求。
      if (!resending) options.value = persistentOptions(options.value)
      if (!resending) draft.value = ''
      void retry()
    } catch {
      error.value = '消息尚未发出，请检查浏览器暂存空间后重试。'
    }
  }

  async function retry() {
    const command = pending.value
    const user = owner.value
    if (!command || !user || sending.value || loading.value || offline.value) return
    const { valid, scope } = context(command.id)
    if (!valid()) return
    sending.value = true
    error.value = ''
    const disk = composerStorage(user, scope ?? undefined, command.id)
    let created = !command.create
    try {
      if (command.create) {
        const { data } = await api.request<AgentChat>('/agent/chats', {
          method: 'POST',
          body: command.create,
          schema: 'AgentChat',
          workspaceId: scope ?? undefined,
        })
        if (!valid()) return
        if (data.id !== command.id) throw new Error('对话编号核对失败，请重试。')
        chat.value = data
        created = true
        nav.refresh()
        if (command.create.forkChatId) await history.refresh(command.id, 'messages')
        if (!valid()) return
      }
      const { data } = await api.request<MessageAccepted>(
        '/agent/chats/' + command.id + '/messages',
        {
          method: 'POST',
          schema: 'MessageAccepted',
          workspaceId: scope ?? undefined,
          body: command.body,
          idempotencyKey: command.key,
          retryOf: command.retryOf,
          afterMessageId: command.afterMessageId,
          continueFrom: command.continueFrom,
        }
      )
      if (!valid()) return
      pending.value = undefined
      failure.value = undefined
      if (!command.retryOf && !command.continueFrom) files.value = []
      history.accept(command.id, data.messageId, command.body.text, command.retryOf)
      notices.publish()
      if (!command.afterMessageId) sentMessageId.value = data.messageId
      accept(data.taskId)
      persist()
      nav.refresh()
      if (chat.value?.deckId) openDeck(chat.value.deckId)
    } catch (e) {
      if (!valid()) return
      error.value = e instanceof Error ? e.message : '消息送达状态未知，请核对。'
      if (!isOutcomeUnknown(e)) {
        pending.value = undefined
        if (!command.retryOf && !command.continueFrom) {
          if (!draft.value.trim()) draft.value = command.body.text
          else failed.value.push(command.body.text)
        }
        persist()
        if (!created) {
          const projectId = command.create?.projectId ?? null
          const sourceId = command.create?.forkChatId
          try {
            const destination = composerStorage(
              user,
              scope ?? undefined,
              sourceId ?? 'new/' + (projectId ?? '')
            )
            if (sourceId) {
              // 改写和等候回执时新输入的文字都回到原对话，不能覆盖原有草稿或借用新对话的暂存。
              const source = destination.read() ?? { draft: '', files: [], options: {} }
              destination.save({
                ...source,
                failed: [...failed.value, draft.value, ...(source.failed ?? [])],
              })
            } else destination.save(snapshot())
            disk.clear()
          } catch {
            error.value = '无法恢复原草稿，请在离开前复制未发送的内容。'
            return
          }
          creationError = error.value
          nav.open(sourceId ?? null, projectId, true)
          return
        }
        if (
          e instanceof ApiError &&
          (e.code === 'CHAT_RETRY_CHANGED' ||
            e.code === 'CHAT_CONTINUE_CHANGED' ||
            e.code === 'CHAT_QUEUE_CHANGED' ||
            (command.retryOf && e.code === 'CHAT_BUSY'))
        ) {
          notices.reconcile()
        }
        if (e instanceof ApiError && e.code === 'CHAT_PROJECT_CHANGED') {
          // 其他窗口调整了记忆范围。保留原输入，刷新后由本人决定何时再次发送。
          const updated = await readChat(command.id).catch(() => null)
          if (!valid()) return
          if (updated) {
            chat.value = updated
            nav.refresh()
          } else blocked.value = true
        }
        if (e instanceof ApiError && e.code === 'CHAT_LINKED') {
          const found = await readChat(command.id).catch(() => null)
          if (found?.deckId && valid()) openDeck(found.deckId)
        }
      }
    } finally {
      if (valid()) sending.value = false
    }
  }

  watch(
    [identity, showing],
    ([account], [previous]) => {
      if (previous === '/' && owner.value && draft.value.trim()) {
        try {
          saveGuestDraft(draft.value)
        } catch {
          error.value = '无法暂存输入，请先复制草稿。'
        }
      }
      if (previous && previous !== '/' && account !== previous) nav.open(null, null, true)
      void load()
    },
    { immediate: true }
  )
  onScopeDispose(() => {
    disposed = true
    epoch++
    reset()
    history.reset()
  })

  return {
    chat,
    identity,
    draft,
    files,
    options,
    pending,
    sentMessageId,
    failed,
    loading,
    sending,
    blocked,
    error,
    displayedError,
    target,
    project,
    messages: history.displayedMessages,
    versions: history.versions,
    origin: history.origin,
    earlier: history.earlier,
    task,
    decisions,
    replies,
    awaitingSnapshot,
    interrupted,
    offline,
    lastStoppedReply,
    followUp,
    controlling,
    control,
    retry,
    retryReply,
    retryable,
    branchFromReply,
    send,
    restore,
    load,
  }
}
