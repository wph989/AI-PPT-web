import { translate } from './messages'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { Deck, DeckList } from '@aippt/protocol/types'
import { api } from '../shared/api'
import { useSession } from '../identity/session'
import { pendingPurgeSnapshots } from './deck-lifecycle-recovery'
import { readLocation as readPageLocation } from '../shared/page-location'

/** 文稿状态的名称；也是状态筛选的可选值和顺序。 */
export const deckStatusLabels: Record<Deck['status'], string> = {
  get draft() {
    return translate('decks.draft')
  },
  get generating() {
    return translate('decks.generating')
  },
  get archived() {
    return translate('decks.archived')
  },
  get trashed() {
    return translate('decks.trashed')
  },
  get needs_attention() {
    return translate('decks.needsAttention')
  },
  get completed() {
    return translate('decks.completed')
  },
}
const isDeckStatus = (value: string): value is Deck['status'] =>
  Object.prototype.hasOwnProperty.call(deckStatusLabels, value)

/** 离开文稿库时由外层记进浏览记录、返回后要回到的位置。 */
export interface LibraryReturn {
  scrollTop?: unknown
  focusDeckId?: unknown
  focusDownloads?: unknown
}

/**
 * 文稿库列表：读取、筛选和游标翻页。
 * 当前页的游标和来路写进地址与浏览记录，浏览器前进后退、从编辑器或下载记录返回时回到原来那一页。
 */
export function useDeckList() {
  const session = useSession(),
    // 挂载时的账号。中途换了账号，已有列表和迟到的响应都不再属于当前用户。
    ownerId = session.me?.user.id
  const canRead = computed(
    () => session.me?.user.id === ownerId && !!session.me?.personalActions.includes('deck.read')
  )
  const items = ref<Deck[]>([]),
    pendingPurges = ref<Deck[]>([])
  const busy = ref(false),
    error = ref(''),
    draft = ref(''),
    query = ref(''),
    status = ref<Deck['status'] | ''>('')
  const limit = ref(10),
    total = ref<number | null>(null)
  const cursor = ref<string | null>(null),
    nextCursor = ref<string | null>(null),
    /** 来路：进入当前页之前各页的游标，上一页靠它退回。 */
    trail = ref<(string | null)[]>([])
  let active = true,
    loadEpoch = 0,
    displayedRequest = ''

  function listParams() {
    const params = new URLSearchParams({ limit: String(limit.value) })
    if (query.value) params.set('q', query.value)
    if (status.value) params.set('status', status.value)
    if (cursor.value) params.set('cursor', cursor.value)
    return params.toString()
  }
  function saveLocation(replace = false) {
    const hash = `#/library?${listParams()}`
    if (window.location.hash !== hash)
      window.history[replace ? 'replaceState' : 'pushState'](
        { library: { history: [...trail.value] } },
        '',
        hash
      )
  }
  function readLocation() {
    const params = new URLSearchParams(
      readPageLocation().view === 'library' ? window.location.hash.split('?')[1] : ''
    )
    query.value = (params.get('q') ?? '').slice(0, 200)
    draft.value = query.value
    const wanted = params.get('status') ?? ''
    status.value = isDeckStatus(wanted) ? wanted : ''
    const size = Number(params.get('limit'))
    limit.value = [10, 20, 50].includes(size) ? size : 10
    cursor.value = params.get('cursor')
    const saved: unknown = window.history.state?.library?.history
    trail.value =
      Array.isArray(saved) && saved.every((item) => item === null || typeof item === 'string')
        ? saved
        : []
  }

  function clearResults() {
    items.value = []
    pendingPurges.value = []
    nextCursor.value = null
    total.value = null
    displayedRequest = ''
  }

  /** 按当前条件和游标重读这一页。读取途中再次调用以后一次为准，在途的响应作废。 */
  async function load() {
    if (!canRead.value) return
    busy.value = true
    error.value = ''
    const epoch = ++loadEpoch
    let emptied = false
    try {
      // 同页刷新保留封面，换条件或翻页时立即移除旧结果及其批量操作。
      const params = listParams()
      if (displayedRequest !== params) clearResults()
      const { data } = await api.request<DeckList>(`/decks?${params}`, { schema: 'DeckList' })
      if (!active || epoch !== loadEpoch || !canRead.value) return
      // 删除已完成而原响应丢失时，服务器列表已无文稿，仍保留仅核对原请求的入口。
      const recovering =
        status.value === 'trashed' && ownerId ? pendingPurgeSnapshots(ownerId, data.items) : []
      displayedRequest = params
      items.value = data.items
      pendingPurges.value = recovering
      nextCursor.value = data.nextCursor
      total.value = data.totalCount
      emptied = !data.items.length && trail.value.length > 0
    } catch (failure) {
      if (active && epoch === loadEpoch && canRead.value) {
        // 留着的旧列表对应的可能是上一页或上一组条件，读取失败后不能继续充当当前结果。
        clearResults()
        error.value = failure instanceof Error ? failure.message : translate('decks.listReadFailed')
      }
    } finally {
      if (epoch === loadEpoch) busy.value = false
    }
    // 这一页已经没有内容（例如把最后一份移进了回收站）：退回上一页，不留下一条空页的浏览记录。
    if (emptied && active && epoch === loadEpoch) {
      cursor.value = trail.value.pop() ?? null
      saveLocation(true)
      await load()
    }
  }
  /** 回到第一页重读；条件、每页条数变化或需要看到最新排序时使用。 */
  async function refresh() {
    if (!canRead.value) return
    cursor.value = null
    trail.value = []
    saveLocation()
    await load()
  }
  // 搜索、换状态和清除筛选不等上一次读取结束：条件立即生效，旧条件的响应作废。
  function search() {
    query.value = draft.value.trim()
    void refresh()
  }
  function selectStatus(value: string) {
    status.value = isDeckStatus(value) ? value : ''
    void refresh()
  }
  function clearFilters() {
    draft.value = ''
    query.value = ''
    status.value = ''
    void refresh()
  }
  function next() {
    if (!nextCursor.value || busy.value) return
    trail.value.push(cursor.value)
    cursor.value = nextCursor.value
    saveLocation()
    void load()
  }
  function previous() {
    if (busy.value || !trail.value.length) return
    cursor.value = trail.value.pop() ?? null
    saveLocation()
    void load()
  }
  /**
   * 文稿改动后仍属于当前列表时就地更新，列表不跳走；
   * 带着搜索词或状态筛选时它可能已不在其中，重读当前页。
   */
  async function update(deck: Deck) {
    const index = items.value.findIndex((item) => item.id === deck.id)
    if (index >= 0 && !query.value && (!status.value || deck.status === status.value))
      items.value[index] = deck
    else await load()
  }

  // 浏览器前进后退：按地址里的条件和游标重读。
  function popstate() {
    const { view } = readPageLocation()
    if (view !== 'library' && view !== 'home') return
    readLocation()
    void load()
  }
  /** 首次读取。返回离开文稿库时记下的位置，读完后由页面恢复滚动和焦点；没有则为undefined。 */
  async function start(): Promise<LibraryReturn | undefined> {
    readLocation()
    window.addEventListener('popstate', popstate)
    const returning: LibraryReturn | undefined = window.history.state?.library
    await load()
    return active && canRead.value ? returning : undefined
  }
  onBeforeUnmount(() => {
    window.removeEventListener('popstate', popstate)
    active = false
  })
  watch(canRead, (allowed) => {
    if (allowed) {
      void refresh()
      return
    }
    // 撤权后即使列表请求迟到，也不能恢复私有标题、分页或可操作的文稿快照。
    ++loadEpoch
    busy.value = false
    clearResults()
    trail.value = []
    error.value = ''
  })

  return {
    ownerId,
    canRead,
    items,
    pendingPurges,
    busy,
    error,
    draft,
    query,
    status,
    limit,
    total,
    nextCursor,
    page: computed(() => trail.value.length + 1),
    start,
    load,
    refresh,
    first: refresh,
    search,
    selectStatus,
    clearFilters,
    next,
    previous,
    update,
  }
}
