import { ref, type Ref } from 'vue'

interface CursorPage<T> {
  items: T[]
  nextCursor: string | null
  /** 符合条件的总数；接口不提供时不填。 */
  totalCount?: number | null
}
interface CursorListOptions<T> {
  /** 没有读取资格时清空列表，不发请求。 */
  canRead(): boolean
  /** 读取一页；cursor为null表示第一页。筛选条件由调用方自己带上。 */
  read(cursor: string | null, limit: number): Promise<CursorPage<T>>
  /** 失败原因读不出来时的说明。 */
  failureText: string
  /**
   * 刷新或翻页失败时，是否留着眼前这一页（页码随之留在这一页）。返回 true 表示保留，
   * 调用方须说明眼前是上一次读到的内容。不提供时失败即清空；条件变化后的第一次读取失败总是清空。
   */
  keepOnFailure?(failure: unknown): boolean
}

/**
 * 游标分页列表的读取状态。游标只能逐页前进，回到某一页用进入时记下的游标重读。
 * 读取途中条件又变化时，在途结果作废，读完按最新条件再读一次，页码和内容不会对不上。
 */
export function useCursorList<T>(options: CursorListOptions<T>) {
  const items = ref([]) as Ref<T[]>,
    busy = ref(false),
    error = ref(''),
    limit = ref(10),
    nextCursor = ref<string | null>(null),
    pageIndex = ref(0),
    total = ref<number | null>(null)
  let cursors: (string | null)[] = [null],
    queued = false,
    /** 眼前内容所在的页；条件变化后眼前内容不再对应任何一页，为 null。 */
    shownPage: number | null = null
  function empty() {
    items.value = []
    nextCursor.value = null
    total.value = null
    shownPage = null
  }
  /** 重读当前页。 */
  async function load() {
    if (busy.value) {
      queued = true
      return
    }
    error.value = ''
    if (!options.canRead()) {
      empty()
      return
    }
    busy.value = true
    try {
      const page = await options.read(cursors[pageIndex.value] ?? null, limit.value)
      if (queued) return
      items.value = page.items
      nextCursor.value = page.nextCursor
      total.value = page.totalCount ?? null
      shownPage = pageIndex.value
      // 这一页已经没有内容（例如删掉了它的最后一条）：回到第一页。
      if (!page.items.length && pageIndex.value > 0) {
        pageIndex.value = 0
        cursors = [null]
        queued = true
      }
    } catch (failure) {
      if (queued) return
      error.value = failure instanceof Error ? failure.message : options.failureText
      if (shownPage !== null && options.keepOnFailure?.(failure)) pageIndex.value = shownPage
      else empty()
    } finally {
      busy.value = false
      if (queued) {
        queued = false
        void load()
      }
    }
  }
  /** 条件或范围变化后从第一页重读。 */
  function resetPage() {
    pageIndex.value = 0
    cursors = [null]
    shownPage = null
    void load()
  }
  /** 读取资格变化后调用：立即清空已读内容，不等在途读取结束，再按当前资格从第一页重读。 */
  function restart() {
    empty()
    resetPage()
  }
  function first() {
    if (pageIndex.value > 0) {
      pageIndex.value = 0
      void load()
    }
  }
  function previous() {
    if (pageIndex.value > 0) {
      pageIndex.value--
      void load()
    }
  }
  function next() {
    if (nextCursor.value) {
      cursors[pageIndex.value + 1] = nextCursor.value
      pageIndex.value++
      void load()
    }
  }
  return {
    items,
    busy,
    error,
    limit,
    nextCursor,
    pageIndex,
    total,
    load,
    resetPage,
    restart,
    first,
    previous,
    next,
  }
}

interface AppendListOptions<T> {
  /** 没有读取资格时清空列表，不发请求。 */
  canRead(): boolean
  /** 读取一页；cursor为null表示第一页。筛选条件由调用方自己带上。 */
  read(cursor: string | null): Promise<CursorPage<T>>
  /** 条目的唯一标识。两次读取之间列表有变动时，同一条可能出现在相邻两页，追加和并入时按它去重。 */
  key(item: T): string
  /** 失败原因读不出来时的说明。 */
  failureText: string
  /** 这次失败之后已有条目是否不能再留着（例如权限被收回）；失败原因照常保留。不提供时一律保留。 */
  dropOnFailure?(failure: unknown): boolean
  /** 读取失败时的额外处理。 */
  onFailure?(failure: unknown): void
}

/**
 * “加载更多”式的游标列表：下一页接在已有条目后面，条件或范围变化后从头重读。
 * 读取失败保留已有条目——多数只是网络抖动，清空会让用户丢掉正在看的内容；
 * 重读会作废在途的追加和刷新，迟到的结果不会混进新列表。
 */
export function useAppendList<T>(options: AppendListOptions<T>) {
  const items = ref([]) as Ref<T[]>,
    busy = ref(false),
    error = ref(''),
    nextCursor = ref<string | null>(null)
  let generation = 0,
    /** 在途且要显示读取状态的请求数：追加和刷新可以同时进行，都结束才算空闲。 */
    inFlight = 0,
    refreshTurn = 0,
    /** 已经追加过后续页：此后的刷新只并入第一页，不把后面的内容收回去。 */
    appended = false
  function begin() {
    inFlight++
    busy.value = true
  }
  function end() {
    inFlight--
    busy.value = inFlight > 0
  }
  function empty() {
    items.value = []
    nextCursor.value = null
    appended = false
  }
  /** 作废在途读取并清空；失去读取资格或切换范围时调用。 */
  function clear() {
    generation++
    inFlight = 0
    empty()
    error.value = ''
    busy.value = false
  }
  function failed(failure: unknown) {
    error.value = failure instanceof Error ? failure.message : options.failureText
    if (options.dropOnFailure?.(failure)) empty()
    options.onFailure?.(failure)
  }
  async function read(append: boolean) {
    if (!options.canRead()) {
      clear()
      return
    }
    // 重读作废此前在途的一切；追加不作废别的请求，与刷新之间靠标识去重合并。
    if (!append) {
      generation++
      inFlight = 0
    }
    const current = generation
    begin()
    error.value = ''
    try {
      const page = await options.read(append ? nextCursor.value : null)
      if (current !== generation) return
      if (append) {
        const known = new Set(items.value.map(options.key))
        items.value = [
          ...items.value,
          ...page.items.filter((item) => !known.has(options.key(item))),
        ]
        appended = true
      } else {
        items.value = page.items
        appended = false
      }
      nextCursor.value = page.nextCursor
    } catch (failure) {
      if (current !== generation) return
      failed(failure)
    } finally {
      if (current === generation) end()
    }
  }
  /** 从第一页重读，替换全部条目。 */
  const reload = () => read(false)
  /** 读取下一页并追加；没有下一页或正在读取时不动。 */
  const more = () => (nextCursor.value && !busy.value ? read(true) : Promise.resolve())
  /**
   * 跟进变化：重读第一页并入现有条目。第一页以新读到的为准，“加载更多”读到的后续页和游标原样留着，
   * 不把用户已经展开的内容收回去。较晚的刷新淘汰较早的一次。
   * quiet 为 true 时不显示读取状态，失败原因等读到结果才更新，供后台定时跟进使用。
   */
  async function refresh(quiet = false) {
    if (!options.canRead()) {
      clear()
      return
    }
    const current = generation,
      turn = ++refreshTurn,
      latest = () => current === generation && turn === refreshTurn
    if (!quiet) {
      begin()
      error.value = ''
    }
    try {
      const page = await options.read(null)
      if (!latest()) return
      if (appended && page.nextCursor) {
        const head = new Set(page.items.map(options.key))
        items.value = [...page.items, ...items.value.filter((item) => !head.has(options.key(item)))]
      } else {
        // 第一页就是全部，或者还没有追加过：直接以它为准。
        items.value = page.items
        nextCursor.value = page.nextCursor
        appended = false
      }
      error.value = ''
    } catch (failure) {
      if (latest()) failed(failure)
    } finally {
      if (!quiet && current === generation) end()
    }
  }
  return { items, busy, error, nextCursor, reload, more, refresh, clear }
}
