import { translate } from './messages'
import { computed, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import type { Task, TaskList } from '@aippt/protocol/types'
import { api, isAccessDenied } from '../shared/api'
import { useCursorList } from '../shared/cursor-list'

export interface TaskFilters {
  query: string
  state: string
  capability: string
  queueId: string
  /** 起止日期（yyyy-mm-dd），包含当天，按 UTC+08:00 计算。 */
  from: string
  to: string
}
export const noTaskFilters = (): TaskFilters => ({
  query: '',
  state: '',
  capability: '',
  queueId: '',
  from: '',
  to: '',
})

/**
 * 任务列表：按条件分页读取。翻页、换每页条数和刷新都沿用上一次查询时的条件，不受表单里未提交的输入影响。
 * 须在组件 setup 中调用。
 */
export function useTaskList(canRead: () => boolean) {
  const applied = shallowRef(noTaskFilters())
  /** 筛选条件本身不成立时的说明；改正后再查询即消失。 */
  const filterError = ref('')

  const list = useCursorList<Task>({
    canRead,
    get failureText() {
      return translate('task.message.listReadFailed')
    },
    // 刷新或翻页读不到时留着眼前这一页；权限被收回时不留。
    keepOnFailure: (failure) => !isAccessDenied(failure),
    async read(cursor, limit) {
      const { query, state, capability, queueId, from, to } = applied.value
      const params = new URLSearchParams({ limit: String(limit) })
      if (query) params.set('query', query)
      if (state) params.set('state', state)
      if (capability) params.set('capability', capability)
      if (queueId) params.set('queueId', queueId)
      if (from) params.set('from', new Date(`${from}T00:00:00+08:00`).toISOString())
      if (to) params.set('to', new Date(`${to}T23:59:59.999+08:00`).toISOString())
      if (cursor) params.set('cursor', cursor)
      return (await api.request<TaskList>(`/tasks?${params}`, { schema: 'TaskList' })).data
    },
  })

  /** 按新的条件从第一页查询。 */
  function search(filters: TaskFilters) {
    filterError.value = ''
    if (filters.from && filters.to && filters.from > filters.to) {
      filterError.value = translate('task.message.dateRangeInvalid')
      return
    }
    applied.value = { ...filters, query: filters.query.trim(), queueId: filters.queueId.trim() }
    list.resetPage()
  }
  function resize(limit: number) {
    list.limit.value = limit
    list.resetPage()
  }
  /** 某项任务有了新快照：原位替换这一行，不重读整页。 */
  function replace(task: Task) {
    list.items.value = list.items.value.map((item) => (item.id === task.id ? task : item))
  }
  watch(canRead, list.restart, { flush: 'sync' })
  onMounted(list.load)

  return reactive({
    filterError,
    /** 列表正带着筛选条件。 */
    filtered: computed(() => Object.values(applied.value).some(Boolean)),
    items: list.items,
    busy: list.busy,
    error: list.error,
    limit: list.limit,
    nextCursor: list.nextCursor,
    pageIndex: list.pageIndex,
    total: list.total,
    search,
    resize,
    replace,
    refresh: list.load,
    first: list.first,
    previous: list.previous,
    next: list.next,
  })
}
export type TaskListModel = ReturnType<typeof useTaskList>
