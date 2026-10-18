import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, ApiError } from './api'
import { createScopedReader } from './resource-scope'

afterEach(() => vi.restoreAllMocks())
describe('资源访问范围核对', () => {
  it('遍历授权团队分页，跳过其他任务的同版本目标，并复用本次读取的团队清单', async () => {
    const calls: Array<[string, string | undefined]> = []
    vi.spyOn(api, 'request').mockImplementation((path, options) => {
      calls.push([path, options?.workspaceId])
      if (path.startsWith('/workspaces'))
        return Promise.resolve({
          data: path.includes('cursor=next')
            ? { items: [{ id: 'team-b', actions: ['ai.use'] }], nextCursor: null }
            : { items: [{ id: 'team-a', actions: ['ai.use'] }], nextCursor: 'next' },
          etag: null,
        })
      return Promise.resolve({
        data: { taskId: options?.workspaceId === 'team-b' ? 'wanted' : 'other' },
        etag: null,
      })
    })
    const read = createScopedReader(() => true)
    const result = await read<{ taskId: string }>(
      '/plans/1',
      'AgentPlanSummary',
      'ai.use',
      (plan) => plan.taskId === 'wanted'
    )
    expect(result.workspaceId).toBe('team-b')
    await read<{ taskId: string }>(
      '/plans/2',
      'AgentPlanSummary',
      'ai.use',
      (plan) => plan.taskId === 'wanted'
    )
    expect(calls.filter(([path]) => path.startsWith('/workspaces'))).toHaveLength(2)
    expect(calls).toContainEqual(['/plans/1', 'team-a'])
    expect(calls).toContainEqual(['/plans/2', 'team-b'])
  })
  it.each([
    new TypeError('断线'),
    new ApiError(401, 'UNAUTHORIZED', '会话过期', null),
    new ApiError(502, 'RESPONSE_INVALID', '回执无效', null),
  ])('网络、会话或协议错误不更换范围：%s', async (error) => {
    const request = vi.spyOn(api, 'request').mockRejectedValue(error)
    await expect(
      createScopedReader(() => true)('/asset', 'DownloadTicket', 'asset.download')
    ).rejects.toBe(error)
    expect(request).toHaveBeenCalledTimes(1)
  })
  it('异步读取期间失去资格后不再查找其他范围', async () => {
    let valid = true
    const request = vi.spyOn(api, 'request').mockImplementation(() => {
      valid = false
      return Promise.reject(new ApiError(404, 'NOT_FOUND', '不可访问', null))
    })
    await expect(
      createScopedReader(() => valid)('/asset', 'DownloadTicket', 'asset.download')
    ).rejects.toThrow('资格')
    expect(request).toHaveBeenCalledTimes(1)
  })
})
