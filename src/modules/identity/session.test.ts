import { createPinia, setActivePinia } from 'pinia'
import { afterEach, expect, it, vi } from 'vitest'
import { api, ApiError } from '../shared/api'
import { useSession } from './session'

afterEach(() => vi.restoreAllMocks())

const selectedId = '00000000-0000-4000-8000-000000000005'
const account = {
  data: { user: { id: 'A' }, csrfToken: 'A', session: { authorizationRevision: 1 } },
  etag: null,
}
const first = { data: { items: [{ id: 'first' }], nextCursor: 'more' }, etag: null }

it('团队详情暂时不可用时按游标核对，保留选中的团队和剩余分页', async () => {
  setActivePinia(createPinia())
  const session = useSession()
  session.setWorkspaceScope(selectedId)
  const request = vi
    .spyOn(api, 'request')
    .mockResolvedValueOnce(account)
    .mockResolvedValueOnce(structuredClone(first))
    .mockRejectedValueOnce(new ApiError(503, 'UNAVAILABLE', '稍后重试', null))
    .mockResolvedValueOnce({
      data: { items: [{ id: selectedId }], nextCursor: 'last' },
      etag: null,
    })
  await session.restore()
  expect(request).toHaveBeenLastCalledWith('/workspaces?cursor=more', { schema: 'WorkspaceList' })
  expect(session.activeScope).toBe(selectedId)
  expect(session.workspaces.map((team) => team.id)).toEqual(['first', selectedId])
  expect(session.workspaceCursor).toBe('last')
})

it('恢复团队期间另选首批团队，迟到的拒绝响应不能重置当前选择', async () => {
  setActivePinia(createPinia())
  const session = useSession()
  session.setWorkspaceScope(selectedId)
  const pending = Promise.withResolvers<never>()
  const request = vi
    .spyOn(api, 'request')
    .mockResolvedValueOnce(account)
    .mockResolvedValueOnce(structuredClone(first))
    .mockReturnValueOnce(pending.promise)
  const restoring = session.restore()
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(3))
  session.setWorkspaceScope('first')
  pending.reject(new ApiError(403, 'FORBIDDEN', '已撤权', null))
  await restoring
  expect(session.activeScope).toBe('first')
  expect(session.me?.user.id).toBe('A')
})

it.each([
  { change: '更换账号', id: 'B', revision: 1 },
  { change: '同账号授权修订变化', id: 'A', revision: 2 },
])('$change 后作废旧分页并加载新团队', async ({ id, revision }) => {
  setActivePinia(createPinia())
  const session = useSession()
  const account = (id: string, authorizationRevision = 1) => ({
    data: { user: { id }, csrfToken: id, session: { authorizationRevision } },
    etag: null,
  })
  const teams = (id: string, nextCursor: string | null) => ({
    data: { items: [{ id }], nextCursor },
    etag: null,
  })
  const request = vi.spyOn(api, 'request')
  request.mockResolvedValueOnce(account('A')).mockResolvedValueOnce(teams('team-A', 'next-A'))
  await session.restore()
  request.mockResolvedValueOnce(account('A'))
  await session.verify()
  expect(request).toHaveBeenCalledTimes(3)
  expect(session.workspaceCursor).toBe('next-A')

  const oldPage = Promise.withResolvers<ReturnType<typeof teams>>()
  const newPage = Promise.withResolvers<ReturnType<typeof teams>>()
  request.mockReturnValueOnce(oldPage.promise)
  const more = session.moreWorkspaces()
  request.mockResolvedValueOnce(account(id, revision)).mockReturnValueOnce(newPage.promise)
  const verify = session.verify()
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(6))
  expect(session.me?.user.id).toBe(id)
  expect(session.me?.session.authorizationRevision).toBe(revision)
  expect(session.workspaces).toEqual([])
  expect(session.workspaceCursor).toBeNull()
  newPage.resolve(teams('team-B', 'next-B'))
  await verify
  oldPage.resolve(teams('late-A', null))
  await more
  expect(session.workspaces.map((team) => team.id)).toEqual(['team-B'])
  expect(session.workspaceCursor).toBe('next-B')
})
