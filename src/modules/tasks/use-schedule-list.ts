import { translate } from './messages'
import { reactive, ref, watch } from 'vue'
import type { Schedule, ScheduleList } from '@aippt/protocol/types'
import { api, isAccessDenied } from '../shared/api'
import { useCursorList } from '../shared/cursor-list'

/**
 * 定时任务列表：按名称搜索、分页读取。翻页、换每页条数和刷新都沿用上一次搜索的关键字，
 * 不受搜索框里未提交的输入影响。首次读取由页面的刷新发起。须在组件 setup 中调用。
 */
export function useScheduleList(canRead: () => boolean) {
  /** 列表正带着的搜索关键字。 */
  const query = ref('')

  const list = useCursorList<Schedule>({
    canRead,
    get failureText() {
      return translate('task.scheduleForm.listReadFailed')
    },
    // 刷新或翻页读不到时留着眼前这一页；权限被收回时不留。
    keepOnFailure: (failure) => !isAccessDenied(failure),
    async read(cursor, limit) {
      const params = new URLSearchParams({ limit: String(limit) })
      if (query.value) params.set('query', query.value)
      if (cursor) params.set('cursor', cursor)
      return (await api.request<ScheduleList>(`/schedules?${params}`, { schema: 'ScheduleList' }))
        .data
    },
  })

  /** 按新的关键字从第一页读取。 */
  function search(text: string) {
    query.value = text.trim()
    list.resetPage()
  }
  function resize(limit: number) {
    list.limit.value = limit
    list.resetPage()
  }
  watch(canRead, list.restart, { flush: 'sync' })

  return reactive({
    query,
    items: list.items,
    busy: list.busy,
    error: list.error,
    limit: list.limit,
    nextCursor: list.nextCursor,
    pageIndex: list.pageIndex,
    total: list.total,
    search,
    resize,
    refresh: list.load,
    first: list.first,
    previous: list.previous,
    next: list.next,
  })
}
