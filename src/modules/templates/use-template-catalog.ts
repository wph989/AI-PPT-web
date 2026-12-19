import { translate } from './messages'
import {
  computed,
  onActivated,
  onBeforeUnmount,
  onDeactivated,
  onMounted,
  reactive,
  ref,
  shallowRef,
  watch,
} from 'vue'
import type { Template, TemplateList, Workspace } from '@aippt/protocol/types'
import { api, isAccessDenied, isForbidden } from '../shared/api'
import { useSession } from '../identity/session'
import { isTeamAdmin } from '../shared/team-admin'

const filterKeys = [
  'purpose',
  'style',
  'ownerQuery',
  'aspectRatio',
  'status',
  'versionNumber',
] as const
export type TemplateFilters = Record<(typeof filterKeys)[number], string>
/** 列表当前生效的查询条件。每次应用或清空都换一个新对象，页面据此同步输入框。 */
export interface TemplateCriteria {
  query: string
  filters: TemplateFilters
}
export const emptyTemplateFilters = () =>
  Object.fromEntries(filterKeys.map((key) => [key, ''])) as TemplateFilters

interface CatalogHooks {
  /** 文稿内选择模板时，目录范围独立于侧栏。 */
  targetScope(): string | null
  /** 保留草稿和未结束的操作，直到可以安全切换范围。 */
  locked(): boolean
  /**
   * 当前范围下打开的版本和预览不再可信，需要收起。
   * lost 为 true 表示访问资格已变化，本地保存的模板编辑也要清掉；为 false 表示只是换了范围。
   */
  discard(lost: boolean): void
}

const readTeamActions = async (workspace: string) =>
  (
    await api.request<Workspace>(`/workspaces/${workspace}`, {
      workspaceId: workspace,
      schema: 'Workspace',
    })
  ).data.actions

/**
 * 模板库的范围与列表：个人或某个团队范围、该范围下的权限、按条件分页读取的模板。
 * 换范围、访问资格变化和重新进入页面都会作废在途读取，迟到的旧范围响应不会把内容带回来。
 */
export function useTemplateCatalog(hooks: CatalogHooks) {
  const session = useSession(),
    ownerId = session.me?.user.id
  const guest = computed(() => !session.me)
  let active = true,
    visible = true,
    scopeRequest = 0,
    listRequest = 0,
    authorizationEpoch = 0

  const scope = ref('personal'),
    teamActions = ref<string[]>([])
  const workspaceId = computed(() => (scope.value === 'personal' ? undefined : scope.value))
  const actions = computed(() =>
    workspaceId.value ? teamActions.value : (session.me?.personalActions ?? [])
  )
  const accessLost = ref(false),
    /** 切换到团队范围时权限没有读到：既不是没有权限，也无从读取列表，刷新时要重新核对范围。 */
    scopeFailed = ref(false),
    /** 重新进入页面时正在核对团队权限；期间隐藏旧内容。 */
    checking = ref(false),
    /** 重新核对没有结果的原因；非空时内容保持隐藏，等用户重试。 */
    authorizationError = ref('')
  const canRead = computed(
    () =>
      guest.value ||
      (!accessLost.value &&
        session.me?.user.id === ownerId &&
        actions.value.includes('template.read'))
  )
  /** 支持在个人或当前有权限的团队范围导入模板。 */
  const canCreate = computed(
    () =>
      !guest.value &&
      !accessLost.value &&
      session.me?.user.id === ownerId &&
      ['template.create', 'asset.create', 'asset.owner'].every((action) =>
        actions.value.includes(action)
      )
  )
  function canManageTemplate(template: Template) {
    return (
      canRead.value &&
      actions.value.includes('template.manage') &&
      (template.ownerId === session.me?.user.id ||
        (!!workspaceId.value && isTeamAdmin(actions.value)))
    )
  }

  const items = ref<Template[]>([]),
    total = ref<number | null>(null),
    limit = ref(10),
    busy = ref(false),
    error = ref(''),
    notice = ref('')
  const criteria = shallowRef<TemplateCriteria>({ query: '', filters: emptyTemplateFilters() })
  // 游标只能向后取：当前页和下一页的游标，以及回到前面各页所需的游标。
  const pageCursor = ref<string | null>(null),
    nextCursor = ref<string | null>(null),
    pageHistory = ref<(string | null)[]>([])
  function clearPage() {
    items.value = []
    total.value = null
    pageCursor.value = null
    nextCursor.value = null
    pageHistory.value = []
  }

  /** 访问资格已变化：收起一切已读到的内容，等用户重新选择范围核对授权。 */
  function lose() {
    hooks.discard(true)
    scopeRequest++
    listRequest++
    clearPage()
    accessLost.value = true
    busy.value = false
    teamActions.value = []
    error.value = translate('templates.detail.refreshAccess')
  }

  /** 读取一页并返回是否读到；读取失败保留上次成功读到的内容。 */
  async function load(target: string | null = pageCursor.value) {
    const request = ++listRequest
    if (!canRead.value) {
      items.value = []
      nextCursor.value = null
      busy.value = false
      return false
    }
    busy.value = true
    error.value = ''
    try {
      const params = new URLSearchParams({
        limit: String(limit.value),
        query: criteria.value.query,
      })
      const allowedFilterKeys = guest.value
        ? (['purpose', 'style', 'aspectRatio'] as const)
        : filterKeys
      for (const key of allowedFilterKeys) {
        const value = criteria.value.filters[key]
        if (value) params.set(key, value)
      }
      if (target) params.set('cursor', target)
      const { data } = await api.request<TemplateList>(
        guest.value ? `/public/templates?${params}` : `/templates?${params}`,
        {
          schema: 'TemplateList',
          ...(guest.value ? {} : { workspaceId: workspaceId.value }),
        }
      )
      if (request !== listRequest || !canRead.value) return false
      items.value = data.items
      nextCursor.value = data.nextCursor
      pageCursor.value = target
      total.value = data.totalCount
      return true
    } catch (failure) {
      if (request !== listRequest) return false
      if (isAccessDenied(failure)) {
        lose()
        return false
      }
      error.value =
        (failure instanceof Error ? failure.message : translate('templates.detail.readFailed')) +
        (items.value.length ? translate('templates.detail.staleSnapshot') : '')
      return false
    } finally {
      if (request === listRequest) busy.value = false
    }
  }
  /** 条件、每页条数或范围变化后从第一页重读。 */
  function resetPage() {
    clearPage()
    void load()
  }
  // 页码只在新的一页读到之后才移动，读取失败时仍停在原来那一页。
  async function nextPage() {
    const from = pageCursor.value
    if (nextCursor.value && (await load(nextCursor.value))) pageHistory.value.push(from)
  }
  async function previousPage() {
    const history = pageHistory.value
    if (history.length && (await load(history[history.length - 1] ?? null))) history.pop()
  }
  function resize(value: number) {
    limit.value = value
    resetPage()
  }
  /** 应用新的查询条件；条件不合法时说明原因并保留原结果。 */
  function apply(next: TemplateCriteria) {
    if (busy.value || !canRead.value) return
    // 数字输入框给出的是数字，统一按文本整理。
    const filters = Object.fromEntries(
      filterKeys.map((key) => [key, String(next.filters[key]).trim()])
    ) as TemplateFilters
    const versionNumber = Number(filters.versionNumber)
    if (
      filters.versionNumber &&
      (!Number.isInteger(versionNumber) || versionNumber < 1 || versionNumber > 100000)
    ) {
      error.value = translate('templates.detail.invalidCatalogVersion')
      return
    }
    criteria.value = { query: next.query.trim(), filters }
    resetPage()
  }
  /** 列表里的某个模板有了新状态：原位替换，不重读。 */
  function replace(template: Template) {
    items.value = items.value.map((item) => (item.id === template.id ? template : item))
  }
  /** 模板已删除：立刻从当前列表移出。 */
  function remove(id: string) {
    items.value = items.value.filter((item) => item.id !== id)
  }

  /** 换到另一个范围（或重新核对当前范围）：先读该范围的权限，再读列表。 */
  async function changeScope(next = scope.value) {
    if (hooks.locked()) return
    scope.value = next
    authorizationEpoch++
    checking.value = false
    authorizationError.value = ''
    accessLost.value = false
    scopeFailed.value = false
    const request = ++scopeRequest,
      workspace = workspaceId.value
    // 范围切换同时隔离列表、版本和预览，迟到的旧团队响应不能恢复敏感内容。
    listRequest++
    hooks.discard(false)
    clearPage()
    teamActions.value = []
    criteria.value = { query: '', filters: emptyTemplateFilters() }
    notice.value = ''
    error.value = ''
    busy.value = true
    try {
      if (workspace) {
        const granted = await readTeamActions(workspace)
        if (request !== scopeRequest) return
        teamActions.value = granted
      }
    } catch (failure) {
      if (request === scopeRequest) {
        // 明确被拒绝按没有权限呈现，其余失败可以重试。
        scopeFailed.value = !isForbidden(failure)
        error.value =
          failure instanceof Error
            ? failure.message
            : translate('templates.detail.teamAccessFailed')
      }
    } finally {
      if (request === scopeRequest) {
        busy.value = false
        await load()
      }
    }
  }
  /** 刷新列表；范围本身还没有核对成功时，从核对范围重新开始。 */
  async function refresh() {
    if (busy.value) return
    if (accessLost.value || scopeFailed.value) await changeScope()
    else await load()
  }
  /**
   * 重新进入页面时核对团队权限。版本区的草稿和待核对操作留在原处：
   * 核对期间只隐藏内容，明确被拒绝才收起，临时失败等用户重试。
   */
  async function recheck() {
    const workspace = workspaceId.value
    if (!workspace) {
      await refresh()
      return
    }
    const epoch = ++authorizationEpoch
    const current = () =>
      active && visible && epoch === authorizationEpoch && workspaceId.value === workspace
    checking.value = true
    authorizationError.value = ''
    try {
      const granted = await readTeamActions(workspace)
      if (!current()) return
      teamActions.value = granted
      scopeFailed.value = false
      if (granted.includes('template.read')) await refresh()
      else lose()
    } catch (failure) {
      if (!current()) return
      if (isForbidden(failure)) lose()
      else
        authorizationError.value =
          (failure instanceof Error && failure.message) ||
          translate('templates.detail.teamVerifyFailed')
    } finally {
      if (current()) checking.value = false
    }
  }

  // 缓存和操作锁都可能推迟范围切换，恢复时只读取最新目标的权限和目录。
  function syncWorkspaceScope() {
    const target = hooks.targetScope()
    if (!visible || !target || target === scope.value || hooks.locked()) return false
    void changeScope(target)
    return true
  }
  watch([hooks.targetScope, hooks.locked], syncWorkspaceScope)
  let firstActivation = true
  onMounted(() => {
    if (!syncWorkspaceScope()) void load()
  })
  onActivated(() => {
    visible = true
    if (firstActivation) firstActivation = false
    else if (!syncWorkspaceScope()) void recheck()
  })
  onDeactivated(() => {
    visible = false
    authorizationEpoch++
  })
  watch(
    // 分别比较授权字段：普通的会话刷新会替换 me 对象，不能因此销毁草稿或待核对的请求。
    [
      () => session.me?.user.id,
      () => session.me?.session.authorizationRevision,
      () => session.me?.personalActions.join('|'),
    ],
    () => {
      lose()
      if (session.me?.user.id === ownerId) void changeScope()
    },
    { flush: 'sync' }
  )
  onBeforeUnmount(() => {
    active = false
    authorizationEpoch++
    listRequest++
    scopeRequest++
  })

  return reactive({
    scope,
    workspaceId,
    guest,
    actions,
    canRead,
    canCreate,
    canManageTemplate,
    scopeFailed,
    checking,
    authorizationError,
    items,
    total,
    limit,
    page: computed(() => pageHistory.value.length + 1),
    hasNext: computed(() => !!nextCursor.value),
    busy,
    error,
    notice,
    criteria,
    /** 列表带着查询词或筛选条件。 */
    filtered: computed(
      () => !!criteria.value.query || Object.values(criteria.value.filters).some(Boolean)
    ),
    load,
    resetPage,
    nextPage,
    previousPage,
    resize,
    apply,
    replace,
    remove,
    changeScope,
    refresh,
    recheck,
    lose,
  })
}
export type TemplateCatalogModel = ReturnType<typeof useTemplateCatalog>
