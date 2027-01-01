import { computed, ref, shallowRef, watch, onScopeDispose } from 'vue'
import type {
  AgentChat,
  AgentChatList,
  AgentProject,
  AgentProjectList,
  Message,
  MessageList,
} from '@aippt/protocol/types'
import { api, ApiError, isOutcomeUnknown } from '../shared/api'
import { useSession } from '../identity/session'
import { composerStorage } from './recovery'
import { useBackgroundChats } from './use-background-chats'

export type LibraryRecord = AgentChat | AgentProject
type SearchExcerpt = { hit: Message; reply?: Message }
export type LibraryEdit = {
  action: 'create' | 'rename' | 'remove' | 'move'
  record?: LibraryRecord
  id: string
}

export function useChatLibrary(
  current: () => string | null,
  projectId: () => string | null,
  open: (chat: string | null, project: string | null, replace?: boolean) => void,
  changed: (chat: AgentChat) => void,
  enabled: () => boolean = () => true
) {
  const session = useSession()
  const workspaceId = computed(() =>
    session.activeScope === 'personal' ? undefined : session.activeScope
  )
  const identity = computed(() => [session.me?.user.id, workspaceId.value].join('/'))
  const projects = shallowRef<AgentProject[]>([])
  const chats = shallowRef<AgentChat[]>([])
  const loading = ref(false)
  const saving = ref(false)
  const query = ref('')
  const matches = shallowRef(new Map<string, SearchExcerpt>())
  const readingExcerpts = ref(false)
  const excerptsUnavailable = ref(false)
  const searchAll = ref(false)
  const archived = ref(false)
  const lastArchive = shallowRef<AgentChat>()
  const searchProject = computed(() =>
    (archived.value || query.value.trim()) && searchAll.value ? null : projectId()
  )
  const error = ref('')
  const projectError = ref('')
  const cursor = ref<string | null>()
  const failure = ref('')
  const edit = shallowRef<LibraryEdit>()
  const name = ref('')
  const destination = ref('')
  let revision = 0
  let projectRequest = 0
  let generation = 0
  let timer: number | undefined
  let pending: AbortController | undefined
  let searching: Promise<void> | undefined
  const background = useBackgroundChats(
    chats,
    current,
    () => session.me?.user.id,
    () => workspaceId.value
  )
  const selectedProject = computed(() => projects.value.find((p) => p.id === projectId()))
  const title = computed(() => chats.value.find((chat) => chat.id === current())?.title)

  async function readProjects() {
    const id = ++projectRequest
    if (!session.me || !enabled()) return
    projectError.value = ''
    try {
      const { data } = await api.request<AgentProjectList>('/agent/projects', {
        schema: 'AgentProjectList',
        workspaceId: workspaceId.value,
      })
      if (id === projectRequest) projects.value = data.items
    } catch (e) {
      if (id === projectRequest)
        projectError.value = e instanceof Error ? e.message : '项目读取失败。'
    }
  }

  function invalidate() {
    window.clearTimeout(timer)
    timer = undefined
    revision++
    pending?.abort()
    pending = undefined
    readingExcerpts.value = false
    searching = undefined
  }
  function refresh(after?: string) {
    invalidate()
    const controller = new AbortController()
    pending = controller
    searching = readChats(controller, revision, after)
    return searching
  }
  // 回车可能早于防抖。正在读取同一批结果时直接等待它，不额外发一次请求。
  async function ready() {
    const term = query.value.trim()
    const result = searching ?? refresh()
    await result
    return result === searching && !error.value && term === query.value.trim()
  }
  async function readChats(controller: AbortController, token: number, after?: string) {
    if (!session.me || !enabled()) return
    const before = chats.value
    loading.value = true
    error.value = ''
    const params = new URLSearchParams({ limit: '40' })
    const project = searchProject.value
    const term = query.value.trim()
    if (archived.value) params.set('archived', 'true')
    if (project) params.set('projectId', project)
    if (term) params.set('query', term)
    if (after) params.set('cursor', after)
    try {
      const { data } = await api.request<AgentChatList>('/agent/chats?' + params, {
        schema: 'AgentChatList',
        workspaceId: workspaceId.value,
        signal: controller.signal,
      })
      if (token !== revision) return
      // 列表查询和后台任务核对可同时进行。任务结束不一定增加会话版本，保留查询期间已核实的结果。
      if (before !== chats.value) {
        const previous = new Map(before.map((item) => [item.id, item]))
        const latest = new Map(chats.value.map((item) => [item.id, item]))
        data.items = data.items.flatMap((item) => {
          const row = latest.get(item.id)
          if (!row) return previous.has(item.id) ? [] : [item]
          return row !== previous.get(item.id) && row.revision >= item.revision ? [row] : [item]
        })
      }
      chats.value = after
        ? [...new Map([...chats.value, ...data.items].map((item) => [item.id, item])).values()]
        : data.items
      cursor.value = data.nextCursor
      if (!after) {
        matches.value = new Map()
        excerptsUnavailable.value = false
      }
      if (!term || !data.items.length) return
      // 键盘选取只等待列表。片段较慢时仍能进对话，在原文中直接查找。
      void readExcerpts(data.items, term, project, controller.signal, token)
    } catch (e) {
      if (token !== revision) return
      clearIfDenied(e)
      error.value = e instanceof Error ? e.message : '对话读取失败。'
    } finally {
      if (token === revision) loading.value = false
    }
  }
  function clearIfDenied(e: unknown): e is ApiError {
    if (!(e instanceof ApiError) || ![401, 403].includes(e.status)) return false
    chats.value = []
    matches.value = new Map()
    cursor.value = null
    excerptsUnavailable.value = false
    return true
  }
  async function readExcerpts(
    items: AgentChat[],
    term: string,
    project: string | null,
    signal: AbortSignal,
    token: number
  ) {
    readingExcerpts.value = true
    const page = new Map(items.map((chat) => [chat.id, chat.deckId]))
    const filter = new URLSearchParams({ query: term, chatIds: [...page.keys()].join(',') })
    if (archived.value) filter.set('archived', 'true')
    if (project) filter.set('projectId', project)
    try {
      const { data } = await api.request<MessageList>('/agent/chat-matches?' + filter, {
        schema: 'MessageList',
        workspaceId: workspaceId.value,
        signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]),
      })
      if (token !== revision) return
      const next = new Map(matches.value)
      for (const id of page.keys()) next.delete(id)
      for (const message of data.items) {
        const id = message.chatId
        if (!id || page.get(id) !== message.deckId || message.role === 'system') continue
        // 每个对话首条是定位目标。同轮回答只供辨认，不能替换提问的高亮位置。
        const entry = next.get(id)
        if (!entry) next.set(id, { hit: message })
        else if (entry.hit.role === 'user' && message.role === 'assistant') entry.reply = message
      }
      matches.value = next
    } catch (err) {
      if (token !== revision) return
      if (clearIfDenied(err)) error.value = err.message
      else excerptsUnavailable.value = true
    } finally {
      if (token === revision) readingExcerpts.value = false
    }
  }

  function begin(action: LibraryEdit['action'], record?: LibraryRecord) {
    failure.value = ''
    edit.value = { action, record, id: record?.id ?? crypto.randomUUID() }
    destination.value = record && 'projectId' in record ? (record.projectId ?? '') : ''
    name.value = record ? ('title' in record ? record.title : record.name) : ''
  }

  async function setArchive(
    id: string,
    target: boolean,
    options: { etag: string; workspaceId?: string },
    valid: () => boolean
  ) {
    const path = '/agent/chats/' + id
    try {
      return await api.request<AgentChat>(path + '/archive?archived=' + target, {
        ...options,
        method: 'PUT',
        schema: 'AgentChat',
      })
    } catch (e) {
      if (!valid() || !isOutcomeUnknown(e)) throw e
      // 归档不改变更新时间，对话也可能不在列表首页。按原 ID 核实所属列表，不重复提交。
      const detail = await api.request<AgentChat>(path, {
        schema: 'AgentChat',
        workspaceId: options.workspaceId,
        signal: AbortSignal.timeout(6000),
      })
      if (
        detail.data.id !== id ||
        detail.link !== '</api/v1/agent/chats?archived=' + target + '>; rel="collection"'
      )
        throw e
      return detail
    }
  }

  async function change(
    operation:
      LibraryEdit | { action: 'pin' | 'archive' | 'restore'; record: AgentChat; id: string }
  ) {
    const user = session.me?.user.id
    if (!user || saving.value) return
    const token = generation
    const valid = () => token === generation
    failure.value = ''
    saving.value = true
    const { record, action, id } = operation
    const chat = record && 'title' in record
    const workspace = workspaceId.value
    try {
      if (!record) {
        const { data } = await api.request<AgentProject>('/agent/projects', {
          method: 'POST',
          schema: 'AgentProject',
          workspaceId: workspace,
          body: { id, name: name.value.trim() },
        })
        if (!valid()) return
        projects.value = [data, ...projects.value.filter((p) => p.id !== data.id)]
        query.value = ''
        open(null, data.id)
      } else {
        const prefix = chat ? '/agent/chats/' : '/agent/projects/'
        const options = { etag: '"' + record.revision + '"', workspaceId: workspace }
        if (action === 'archive' || action === 'restore') {
          const target = action === 'archive'
          const { data } = await setArchive(id, target, options, valid)
          if (!valid()) return
          // 只改变历史栏归属。当前会话仍可读写，草稿和未发送的附件继续绑定原对话。
          if (current() === id) changed(data)
          lastArchive.value = archived.value === target ? undefined : data
          if (archived.value !== target) chats.value = chats.value.filter((item) => item.id !== id)
        } else if (action === 'remove') {
          await api.request(prefix + id, { ...options, method: 'DELETE' })
          if (!valid()) return
          if (chat) {
            background.clear(id)
            composerStorage(user, workspace, id).clear()
            if (current() === id) open(null, projectId(), true)
          } else if (projectId() === id) open(null, null, true)
        } else {
          const body = chat
            ? action === 'pin'
              ? { pinned: !record.pinned }
              : action === 'move'
                ? { projectId: destination.value || null }
                : { title: name.value.trim() }
            : { name: name.value.trim() }
          const { data } = await api.request<AgentChat | AgentProject>(prefix + id, {
            ...options,
            method: 'PATCH',
            body,
            schema: chat ? 'AgentChat' : 'AgentProject',
          })
          if (valid() && chat && current() === id && 'projectId' in data) changed(data)
        }
        if (!valid()) return
        if (chat) await refresh()
        else await readProjects()
      }
      if (valid()) edit.value = undefined
    } catch (e) {
      if (!valid()) return
      const message = e instanceof Error ? e.message : '操作失败，请重试。'
      if (clearIfDenied(e)) {
        lastArchive.value = undefined
        edit.value = undefined
        error.value = message
      } else if (
        (e instanceof ApiError && [404, 412].includes(e.status)) ||
        ((action === 'archive' || action === 'restore') && isOutcomeUnknown(e))
      ) {
        if (lastArchive.value?.id === id) lastArchive.value = undefined
        if (chat) await refresh()
        else await readProjects()
        if (!valid()) return
        edit.value = undefined
        error.value = message
      } else if (action === 'pin' || action === 'archive' || action === 'restore')
        error.value = message
      else failure.value = message
    } finally {
      if (valid()) saving.value = false
    }
  }
  watch(
    [identity, enabled],
    () => {
      background.reset()
      generation++
      projectRequest++
      invalidate()
      edit.value = undefined
      saving.value = false
      loading.value = false
      query.value = ''
      matches.value = new Map()
      searchAll.value = false
      archived.value = false
      lastArchive.value = undefined
      excerptsUnavailable.value = false
      error.value = ''
      projectError.value = ''
      projects.value = []
      chats.value = []
      cursor.value = null
      void readProjects()
    },
    { immediate: true }
  )
  watch(
    [identity, enabled, searchProject, () => query.value.trim(), archived],
    ([, active, , term], previous) => {
      invalidate()
      if (!term && !archived.value) searchAll.value = false
      lastArchive.value = undefined
      chats.value = []
      matches.value = new Map()
      cursor.value = null
      error.value = ''
      excerptsUnavailable.value = false
      loading.value = !!session.me && active
      if (!loading.value) return
      if (term && term !== previous[3]) timer = window.setTimeout(() => void refresh(), 220)
      else void refresh()
    },
    { immediate: true }
  )
  onScopeDispose(() => {
    generation++
    invalidate()
    projectRequest++
  })
  return {
    chats,
    activity: background.states,
    projects,
    selectedProject,
    title,
    query,
    archived,
    lastArchive,
    searchAll,
    matches,
    readingExcerpts,
    excerptsUnavailable,
    ready,
    error,
    projectError,
    loading,
    saving,
    cursor,
    readProjects,
    refresh,
    edit,
    begin,
    change,
    name,
    destination,
    failure,
  }
}
