import { createPinia, setActivePinia } from 'pinia'
import { afterEach, expect, it, vi } from 'vitest'
import { api } from '../shared/api'
import { useSession } from './session'

afterEach(() => vi.restoreAllMocks())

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
