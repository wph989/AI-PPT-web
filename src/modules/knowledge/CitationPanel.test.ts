// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import type { Citation, CitationList, Me } from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
import { useSession } from '../identity/session'
import CitationPanel from './CitationPanel.vue'

const wrappers: VueWrapper[] = []
beforeEach(() => {
  setActivePinia(createPinia())
  useSession().me = { user: { id: 'owner' }, personalActions: ['deck.read', 'source.read'] } as Me
})
afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount())
  vi.restoreAllMocks()
})
function result(status: Citation['status'] = 'valid', nextCursor: string | null = null) {
  return {
    data: {
      items: [
        {
          id: status,
          deckId: 'deck-a',
          target: { scope: 'page', pageIds: ['page-a'] },
          claim: '收入105万元',
          sourceVersionId: null,
          location: '第1页',
          excerpt: '私有摘录',
          status,
          sourceChunkId: null,
          generation: null,
          excerptSha256: null,
          excerptRetained: false,
          deletionRevision: 0,
          retentionPolicyVersion: 1,
          sourceMetadata: { title: '经营报告', originUrl: null, publishedAt: null },
        },
      ],
      nextCursor,
      totalCount: null,
      snapshotAt: '2026-11-07T10:00:00Z',
    } satisfies CitationList,
    etag: null,
  }
}
async function panel(workspaceId?: string) {
  const wrapper = mount(CitationPanel, { props: { deckId: 'deck-a', revision: 1, workspaceId } })
  wrappers.push(wrapper)
  await wrapper.get('button[aria-expanded]').trigger('click')
  await flushPromises()
  return wrapper
}
function deferred() {
  let resolve!: (value: ReturnType<typeof result>) => void
  const promise = new Promise<ReturnType<typeof result>>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

it('采用服务端当前状态；失败清除旧有效结论，重试空结果不伪装成功引用', async () => {
  const request = vi.spyOn(api, 'request').mockResolvedValue(result())
  const wrapper = await panel()
  expect(wrapper.text()).toContain('当前引用有效')
  expect(wrapper.text()).not.toContain('私有摘录')
  request.mockRejectedValueOnce(new ApiError(503, 'UNAVAILABLE', '暂时无法读取引用', null))
  await wrapper
    .findAll('button')
    .find((button) => button.text().includes('刷新引用状态'))!
    .trigger('click')
  await flushPromises()
  expect(wrapper.text()).toContain('暂时无法读取引用')
  expect(wrapper.text()).not.toContain('经营报告')
  request.mockResolvedValueOnce({ ...result(), data: { ...result().data, items: [] } })
  await wrapper
    .findAll('button')
    .find((button) => button.text().includes('刷新引用状态'))!
    .trigger('click')
  await flushPromises()
  expect(wrapper.text()).toContain('当前正文没有来源引用。')
})

it('正文修订隔离旧游标与迟到响应，并重新读取当前needs_review', async () => {
  const pending = deferred()
  const request = vi.spyOn(api, 'request').mockImplementationOnce(() => pending.promise)
  request.mockResolvedValue(result('needs_review'))
  const wrapper = await panel()
  await wrapper.setProps({ revision: 2 })
  await flushPromises()
  expect(wrapper.text()).toContain('待复核：正文或证据已变化')
  pending.resolve(result())
  await flushPromises()
  expect(wrapper.text()).not.toContain('当前引用有效')
  expect(request).toHaveBeenCalledTimes(2)
})

it('主体失权立即清除引用，原在途响应不能恢复私有资料标题', async () => {
  const pending = deferred()
  vi.spyOn(api, 'request').mockImplementationOnce(() => pending.promise)
  const wrapper = await panel()
  useSession().me!.personalActions = []
  await flushPromises()
  pending.resolve(result())
  await flushPromises()
  expect(wrapper.text()).toContain('当前账号没有文稿引用读取权限。')
  expect(wrapper.text()).not.toContain('经营报告')
})

it('沿原游标加载更多；来源移除/策略变化有文字说明，切文稿后从首页读取', async () => {
  const request = vi
    .spyOn(api, 'request')
    .mockResolvedValueOnce(result('source_removed', 'page-2'))
    .mockResolvedValueOnce(result('policy_changed'))
    .mockResolvedValueOnce({
      data: { id: 'team-b', actions: ['deck.read', 'source.read'] },
      etag: null,
    })
    .mockResolvedValueOnce(result('needs_review'))
  const wrapper = await panel()
  await wrapper
    .findAll('button')
    .find((button) => button.text().includes('加载更多引用'))!
    .trigger('click')
  await flushPromises()
  expect(request.mock.calls[1][0]).toContain('cursor=page-2')
  expect(wrapper.text()).toContain('来源已移除')
  expect(wrapper.text()).toContain('来源权限或使用策略已变化')
  await wrapper.setProps({ deckId: 'deck-b', workspaceId: 'team-b' })
  await flushPromises()
  expect(request.mock.calls.at(-1)).toEqual([
    '/decks/deck-b/citations?limit=20',
    { schema: 'CitationList', workspaceId: 'team-b' },
  ])
  expect(wrapper.text()).not.toContain('来源已移除')
  expect(wrapper.text()).toContain('待复核：正文或证据已变化')
})

it('仅撤销source.read即清除已显示引用和游标，迟到分页不能恢复；重新授权从首页读取', async () => {
  const request = vi.spyOn(api, 'request').mockResolvedValue(result('valid', 'page-2'))
  const wrapper = await panel()
  expect(wrapper.text()).toContain('经营报告')
  const pending = deferred()
  request.mockImplementationOnce(() => pending.promise)
  await wrapper
    .findAll('button')
    .find((button) => button.text().includes('加载更多引用'))!
    .trigger('click')
  useSession().me!.personalActions = ['deck.read']
  await flushPromises()
  expect(wrapper.text()).toContain('当前账号没有文稿引用读取权限。')
  expect(wrapper.text()).not.toContain('经营报告')
  expect(wrapper.text()).not.toContain('当前引用有效')
  pending.resolve(result())
  await flushPromises()
  expect(wrapper.text()).not.toContain('经营报告')
  useSession().me!.personalActions = ['deck.read', 'source.read']
  await flushPromises()
  expect(wrapper.text()).toContain('经营报告')
  expect(request.mock.calls.at(-1)![0]).toBe('/decks/deck-a/citations?limit=20')
})

it('团队不在列表首页且个人没有来源授权时，依据当前团队读取；授权刷新清屏并拒绝旧响应', async () => {
  useSession().me!.personalActions = []
  const team = { data: { id: 'team-a', actions: ['deck.read', 'source.read'] }, etag: null }
  let revoked = false
  const request = vi.spyOn(api, 'request').mockImplementation((path) =>
    Promise.resolve(
      path === '/workspaces/team-a'
        ? {
            ...team,
            data: { ...team.data, actions: revoked ? ['deck.read'] : team.data.actions },
          }
        : result()
    )
  )
  const wrapper = await panel('team-a')
  expect(wrapper.text()).toContain('经营报告')
  expect(request.mock.calls[0]).toEqual([
    '/workspaces/team-a',
    { schema: 'Workspace', workspaceId: 'team-a' },
  ])
  const pending = deferred()
  request
    .mockImplementationOnce(() => Promise.resolve(team))
    .mockImplementationOnce(() => pending.promise)
  await wrapper
    .findAll('button')
    .find((button) => button.text().includes('刷新引用状态'))!
    .trigger('click')
  await flushPromises()
  revoked = true
  // 会话重新读取时即使个人动作相同，也必须重新核对团队授权。
  useSession().me = { ...useSession().me! }
  await flushPromises()
  expect(wrapper.text()).toContain('当前账号没有文稿引用读取权限。')
  pending.resolve(result())
  await flushPromises()
  expect(wrapper.text()).not.toContain('经营报告')
  expect(wrapper.text()).not.toContain('当前引用有效')
})

it('个人source.read不能替代团队来源授权', async () => {
  const request = vi
    .spyOn(api, 'request')
    .mockResolvedValue({ data: { id: 'team-a', actions: ['deck.read'] }, etag: null })
  const wrapper = await panel('team-a')
  expect(wrapper.text()).toContain('当前账号没有文稿引用读取权限。')
  expect(request).toHaveBeenCalledTimes(1)
})
