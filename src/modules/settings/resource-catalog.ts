import { computed, nextTick, onActivated, onMounted, reactive, ref, watch, type Ref } from 'vue'
import { api } from '../shared/api'
import { useCursorList } from '../shared/cursor-list'

/** 供应商、模型两张列表共用的页面状态：查询、翻页、打开哪一项的编辑器。 */
export interface ResourceCatalog<Item, Mode extends string> {
  /** 搜索框里还没有提交的输入。 */
  draftQuery: string
  readonly items: Item[]
  readonly busy: boolean
  readonly error: string
  readonly limit: number
  readonly nextCursor: string | null
  readonly pageIndex: number
  readonly total: number | null
  /** 当前带着搜索词或筛选条件。 */
  readonly filtered: boolean
  readonly editorOpen: boolean
  /** 正在编辑的那一项；新建时为 null。 */
  readonly editingId: string | null
  readonly editorMode: Mode
  load(): Promise<void>
  resetPage(): void
  resize(limit: number): void
  first(): void
  previous(): void
  next(): void
  search(): void
  open(id: string | null, origin: Event | HTMLElement | null, mode?: Mode): void
  close(): Promise<void>
  /** 编辑器里的内容已经保存或删除。 */
  changed(): void
}

interface ResourceCatalogOptions<Mode extends string> {
  path: string
  schema: string
  failureText: string
  defaultMode: Mode
  workspaceId(): string | null
  canRead(): boolean
  /** 搜索词以外的筛选条件，交给服务端筛完再分页；值为空串表示不筛。切换范围时全部清空。 */
  filters?: Record<string, string>
  /** 编辑器关闭后原来的触发按钮已经不可用时，焦点落到这个元素（“新增”按钮）。 */
  fallbackFocusId: string
  /** 所在页面从缓存里重新显示时重读当前页，才能看到别处刚刚新增的条目。 */
  refreshOnActivate?: boolean
  editing(open: boolean): void
  loading(busy: boolean): void
}

export function useResourceCatalog<Item extends { id: string }, Mode extends string>(
  options: ResourceCatalogOptions<Mode>
): ResourceCatalog<Item, Mode> {
  const draftQuery = ref(''),
    query = ref('')
  const editorOpen = ref(false),
    editingId = ref<string | null>(null),
    editorMode = ref(options.defaultMode) as Ref<Mode>
  const filters = options.filters ?? {}
  let trigger: HTMLElement | null = null,
    restoring = false,
    shownBefore = false

  const list = useCursorList<Item>({
    canRead: options.canRead,
    failureText: options.failureText,
    async read(cursor, limit) {
      const params = new URLSearchParams({ limit: String(limit) })
      if (query.value) params.set('query', query.value)
      for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value)
      if (cursor) params.set('cursor', cursor)
      const workspaceId = options.workspaceId()
      return (
        await api.request<{ items: Item[]; nextCursor: string | null; totalCount?: number | null }>(
          `${options.path}?${params}`,
          { schema: options.schema, ...(workspaceId ? { workspaceId } : {}) }
        )
      ).data
    },
  })
  const filtered = computed(() => !!query.value || Object.values(filters).some(Boolean))

  function search() {
    query.value = draftQuery.value.trim()
    list.resetPage()
  }
  function resize(limit: number) {
    list.limit.value = limit
    list.resetPage()
  }
  function open(
    id: string | null,
    origin: Event | HTMLElement | null,
    mode: Mode = options.defaultMode
  ) {
    if (editorOpen.value) return
    trigger = origin instanceof Event ? (origin.currentTarget as HTMLElement | null) : origin
    editingId.value = id
    editorMode.value = mode
    editorOpen.value = true
    options.editing(true)
  }
  async function restoreFocus() {
    await nextTick()
    // 保存后的列表重读会暂时禁用触发按钮：等这次读取结束再把焦点放回去。
    if (!restoring || list.busy.value || editorOpen.value) return
    restoring = false
    if (trigger?.isConnected && !(trigger as HTMLButtonElement).disabled) trigger.focus()
    else document.getElementById(options.fallbackFocusId)?.focus()
  }
  async function close() {
    editorOpen.value = false
    editingId.value = null
    options.editing(false)
    restoring = true
    await restoreFocus()
  }
  function changed() {
    // 新建后回到第一页；其余变更重读当前页，列表不跳走，焦点也能回到原来那一行。
    if (editingId.value === null) list.resetPage()
    else void list.load()
  }
  watch(list.busy, (value) => {
    options.loading(value)
    if (!value) void restoreFocus()
  })
  watch([options.workspaceId, options.canRead], ([workspaceId], [before]) => {
    if (workspaceId !== before) {
      query.value = ''
      draftQuery.value = ''
      for (const key of Object.keys(filters)) filters[key] = ''
      // 上一个范围的条目不留到新范围的读取期间。
      list.items.value = []
      list.nextCursor.value = null
    }
    // 换了范围，或读取权限有变化（重新核对后恢复、被撤销）都从第一页重读；没有权限时这一步只清空。
    list.resetPage()
  })
  onMounted(list.load)
  if (options.refreshOnActivate)
    onActivated(() => {
      // 随缓存根首次挂载时也会触发一次激活，那一次由上面的挂载读取负责。
      if (shownBefore) void list.load()
      shownBefore = true
    })

  return reactive({
    draftQuery,
    items: list.items,
    busy: list.busy,
    error: list.error,
    limit: list.limit,
    nextCursor: list.nextCursor,
    pageIndex: list.pageIndex,
    total: list.total,
    filtered,
    editorOpen,
    editingId,
    editorMode,
    load: list.load,
    resetPage: list.resetPage,
    resize,
    first: list.first,
    previous: list.previous,
    next: list.next,
    search,
    open,
    close,
    changed,
  }) as unknown as ResourceCatalog<Item, Mode>
}
