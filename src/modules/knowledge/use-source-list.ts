import { translate } from './messages'
import { computed, ref, watch } from 'vue'
import type { KnowledgeBase, SourceDocument, SourceList } from '@aippt/protocol/types'
import { api } from '../shared/api'
import { useCursorList } from '../shared/cursor-list'

interface SourceListOptions {
  knowledge(): KnowledgeBase
  canRead(): boolean
  /** 读取成功：工作区据此解除“读取被拒”的状态。 */
  loaded(): void
  /** 读取失败交给工作区判断是否属于撤权。 */
  failed(failure: unknown): void
}
export interface SourceFilters {
  query: string
  state: string
  fileType: string
}

/** 知识库资料列表：按条件分页读取，并维护本页的勾选。须在组件 setup 中调用。 */
export function useSourceList(options: SourceListOptions) {
  const filters = ref<SourceFilters>({ query: '', state: '', fileType: '' }),
    total = ref<number | null>(null),
    selectedIds = ref<string[]>([])
  let accessEpoch = 0
  const list = useCursorList<SourceDocument>({
    canRead: options.canRead,
    get failureText() {
      return translate('knowledge.detail.sourceReadFailed')
    },
    async read(cursor, limit) {
      const epoch = accessEpoch
      const knowledge = options.knowledge()
      const params = new URLSearchParams({ limit: String(limit), query: filters.value.query })
      if (filters.value.state) params.set('state', filters.value.state)
      if (filters.value.fileType) params.set('fileType', filters.value.fileType)
      if (cursor) params.set('cursor', cursor)
      try {
        const { data } = await api.request<SourceList>(
          `/knowledge-bases/${knowledge.id}/documents?${params}`,
          {
            ...(knowledge.workspaceId ? { workspaceId: knowledge.workspaceId } : {}),
            schema: 'SourceList',
          }
        )
        if (epoch !== accessEpoch)
          throw new Error(translate('knowledge.detail.sourceAccessChanged'))
        if (options.canRead()) {
          total.value = data.totalCount
          options.loaded()
        }
        return data
      } catch (failure) {
        total.value = null
        if (epoch === accessEpoch && options.canRead()) options.failed(failure)
        throw failure
      }
    },
  })
  const selected = computed(() =>
    list.items.value.filter((item) => selectedIds.value.includes(item.id))
  )
  // 重读或翻页后，不在当前页里的勾选自动失效。
  watch(list.items, (items) => {
    selectedIds.value = selectedIds.value.filter((id) => items.some((item) => item.id === id))
  })
  /** 其他资料操作被拒时，在途列表也不能再恢复旧内容或解除拒绝状态。 */
  function clear() {
    accessEpoch++
    list.items.value = []
    list.nextCursor.value = null
    total.value = null
    selectedIds.value = []
  }
  // 读取资格一旦失去立即清空，不等在途读取结束；资格恢复后从第一页重读。
  watch(
    options.canRead,
    () => {
      clear()
      list.resetPage()
    },
    { flush: 'sync' }
  )
  /** 换一组筛选条件，从第一页重读。 */
  function apply(next: SourceFilters) {
    filters.value = next
    selectedIds.value = []
    list.resetPage()
  }
  /** 资料改名后就地替换这一行，不必重读整页。 */
  function replace(item: SourceDocument) {
    list.items.value = list.items.value.map((value) => (value.id === item.id ? item : value))
  }
  return {
    items: list.items,
    busy: list.busy,
    error: list.error,
    limit: list.limit,
    nextCursor: list.nextCursor,
    pageIndex: list.pageIndex,
    total,
    filters,
    selectedIds,
    selected,
    load: list.load,
    resetPage: list.resetPage,
    first: list.first,
    previous: list.previous,
    next: list.next,
    apply,
    replace,
    clear,
  }
}
