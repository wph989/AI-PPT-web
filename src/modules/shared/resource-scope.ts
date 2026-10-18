import type { WorkspaceList } from '@aippt/protocol/types'
import { api, ApiError } from './api'

/** 清单未携带资源范围时，只在本人及API授权团队内查找；每次读取仍由服务端授权。 */
export function createScopedReader(valid: () => boolean, preferredWorkspaceId?: string) {
  let workspaces: WorkspaceList['items'] | undefined
  const check = () => {
    if (!valid()) throw new Error('资源读取资格已变化。')
  }
  return async function read<T>(
    path: string,
    schema: string,
    action: string,
    matches: (data: T) => boolean = () => true
  ) {
    const attempted = new Set<string | undefined>()
    let failure: unknown
    const request = async (workspaceId?: string) => {
      check()
      attempted.add(workspaceId)
      try {
        const result = await api.request<T>(path, { schema, workspaceId })
        check()
        if (!matches(result.data))
          throw new ApiError(404, 'RESOURCE_NOT_FOUND', '当前范围没有匹配的资源。', null)
        return { ...result, workspaceId: workspaceId ?? null }
      } catch (error) {
        check()
        // 某个范围无权限不代表其他范围也无权限；网络、会话和协议错误不能通过换范围掩盖。
        if (!(error instanceof ApiError) || ![403, 404].includes(error.status)) throw error
        failure ??= error
        return null
      }
    }
    for (const workspaceId of [preferredWorkspaceId, undefined]) {
      if (attempted.has(workspaceId)) continue
      const result = await request(workspaceId)
      if (result) return result
    }
    if (!workspaces) {
      const items: WorkspaceList['items'] = []
      let cursor: string | null = null
      do {
        check()
        const query = new URLSearchParams({ limit: '100' })
        if (cursor) query.set('cursor', cursor)
        const page = (
          await api.request<WorkspaceList>(`/workspaces?${query}`, {
            schema: 'WorkspaceList',
          })
        ).data
        check()
        items.push(...page.items)
        cursor = page.nextCursor
      } while (cursor)
      workspaces = items
    }
    for (const workspace of workspaces) {
      if (attempted.has(workspace.id) || !workspace.actions.includes(action)) continue
      const result = await request(workspace.id)
      if (result) return result
    }
    throw failure
  }
}
