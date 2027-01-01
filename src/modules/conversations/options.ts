import type {
  AgentCapabilities,
  AgentMemory,
  AgentMemoryList,
  Message,
  AgentOptions,
  AgentToolActivity,
} from '@aippt/protocol/types'
import { computed, ref, watch } from 'vue'
import { api } from '../shared/api'
import { useSession } from '../identity/session'

export type MemorySuggestion = NonNullable<AgentToolActivity['memory']>
export interface MemoryTarget {
  projectId?: string
  deckId?: string
}
export interface ChatFile {
  assetId: string
  filename: string
}

export function originalFiles(message: Message): ChatFile[] {
  const ids = message.attachmentIds ?? []
  const names = message.attachments ?? []
  if (!ids.length || ids.length !== names.length) return []
  return ids.map((assetId, i) => ({ assetId, filename: names[i]! }))
}

// 只用项目记忆的对话移出项目后，不能悄悄启用个人记忆。
export function memoryMode(options: AgentOptions, hasProject: boolean) {
  const mode = options.memory ?? 'all'
  if (hasProject) return mode
  return mode === 'project' ? 'off' : mode === 'all' ? 'user' : mode
}

export function selectedTools(options: AgentOptions, catalog: AgentCapabilities) {
  return new Set(
    options.toolIds ?? catalog.tools.filter((item) => item.defaultEnabled).map((item) => item.id)
  )
}

/** 仅当前发送命令持有联网授权。草稿、历史偏好和转入文稿都只能沿用常规工具。 */
export function persistentOptions(options: AgentOptions): AgentOptions {
  return options.toolIds?.includes('web_search')
    ? { ...options, toolIds: options.toolIds.filter((id) => id !== 'web_search') }
    : options
}

export function useAgentCatalog(target: 'chat' | 'deck') {
  const session = useSession()
  const workspaceId = computed(() =>
    session.activeScope === 'personal' ? undefined : session.activeScope
  )
  const catalog = ref<AgentCapabilities>({ tools: [], models: [] })
  const error = ref('')
  const loading = ref(false)
  const revision = ref(0)
  watch(
    [() => session.me?.user.id, workspaceId, revision],
    async ([id, workspace], _, onCleanup) => {
      let valid = true
      onCleanup(() => {
        valid = false
      })
      catalog.value = { tools: [], models: [] }
      error.value = ''
      loading.value = !!id
      if (!id) return
      try {
        const { data } = await api.request<AgentCapabilities>(
          target === 'deck' ? '/agent/capabilities?target=deck' : '/agent/capabilities',
          {
            schema: 'AgentCapabilities',
            workspaceId: workspace,
          }
        )
        if (valid) catalog.value = data
      } catch (e) {
        if (valid) error.value = e instanceof Error ? e.message : '工具暂时无法加载。'
      } finally {
        if (valid) loading.value = false
      }
    },
    { immediate: true }
  )
  return {
    catalog,
    error,
    loading,
    reload: () => {
      revision.value++
    },
    workspaceId,
  }
}

export const memoryKey = (item: MemorySuggestion) => item.scope + '\0' + item.content

/** 建议本身不是保存回执，跨刷新和切换项目后按真实记忆列表更新状态。 */
export function useMemoryReceipts(target: () => MemoryTarget, hasSuggestion: () => boolean) {
  const session = useSession()
  const receipts = ref(new Map<string, boolean>())
  let request = 0
  function sync(items: AgentMemory[]) {
    request++
    receipts.value = new Map(items.map((item) => [memoryKey(item), item.enabled]))
  }
  watch(
    [() => session.me?.user.id, () => target().projectId, () => target().deckId, hasSuggestion],
    async ([owner, projectId, deckId, needed]) => {
      const id = ++request
      receipts.value = new Map()
      if (!owner || !needed) return
      const query = new URLSearchParams(projectId ? { projectId } : deckId ? { deckId } : {})
      try {
        const { data } = await api.request<AgentMemoryList>(
          '/agent/memories' + (query.size ? '?' + query : ''),
          { schema: 'AgentMemoryList' }
        )
        if (id === request) sync(data.items)
      } catch {
        // 回执读取失败仍允许打开记忆管理，在弹窗展示可重试的实际错误。
      }
    },
    { immediate: true }
  )
  return { receipts, sync }
}
