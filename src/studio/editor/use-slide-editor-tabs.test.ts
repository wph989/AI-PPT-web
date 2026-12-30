import { computed, ref } from 'vue'
import { afterEach, expect, it, vi } from 'vitest'
import type { Task } from '@aippt/protocol/types'
import { api, ApiError } from '@/modules/shared/api'
import { browserExportFixture } from '../../../tests/browser-export-fixture'
import { draftFixture } from '../../../tests/page-draft-fixture'
import { useSlideEditorTabs } from './use-slide-editor-tabs'

afterEach(() => vi.restoreAllMocks())

function setup(state: Task['state'] = 'succeeded') {
  const { workspace, version } = browserExportFixture()
  const { task } = draftFixture()
  const { id } = workspace.deck
  const options = {
    getDeckId: () => id,
    canRestore: () => true,
    ensureCloudDeck: () => Promise.resolve(id),
    flushCloudCanvasEdits: vi.fn(() => Promise.resolve()),
    waitTaskSettled: vi.fn(() => Promise.resolve({ ...task, state })),
    scopeParam: () => ({}),
    isEn: computed(() => false),
    contentRevision: ref(version.contentRevision),
    currentVersionId: ref<string | null>(version.id),
    drawerError: ref(''),
    flashBanner: vi.fn(),
    onVersionRestored: vi.fn(() => Promise.resolve()),
  }
  const tabs = useSlideEditorTabs(options)
  const request = vi.spyOn(api, 'request')
  workspace.brief = { deckId: id, revision: 5, planVersion: 1, content: version.snapshot.brief }
  workspace.outline = { deckId: id, revision: 8, planVersion: 1, content: version.snapshot.outline }
  tabs.updatePlanFromWorkspace(workspace, true)
  return { options, tabs, request, version, workspace, id }
}

it('回读保留已编辑的计划，保存仍使用编辑时的版本，冲突后保留两份输入', async () => {
  const { options, tabs, request, workspace, id } = setup()
  tabs.briefDraft.topic = '本地简报'
  tabs.outlinePages.value[0]!.title = '本地大纲'
  workspace.brief!.revision++
  workspace.outline!.revision++
  tabs.updatePlanFromWorkspace(workspace, false)
  request.mockRejectedValue(new ApiError(412, 'PRECONDITION_FAILED', '修订已变化', null))
  await tabs.saveBrief()
  await tabs.saveOutline()
  expect(request).toHaveBeenCalledTimes(2)
  expect(request).toHaveBeenCalledWith(
    `/decks/${id}/brief`,
    expect.objectContaining({ method: 'PUT', etag: '"5"' })
  )
  expect(request).toHaveBeenCalledWith(
    `/decks/${id}/outline`,
    expect.objectContaining({ method: 'PUT', etag: '"8"' })
  )
  expect(tabs.briefDraft.topic).toBe('本地简报')
  expect(tabs.outlinePages.value[0]!.title).toBe('本地大纲')
  expect(options.drawerError.value).toContain('云端计划已更新')
  expect(options.flashBanner).not.toHaveBeenCalled()
})

it('保存期间继续编辑时，二次提交使用上次成功写入的修订', async () => {
  const { tabs, request, workspace, options, id } = setup()
  tabs.briefDraft.topic = '首次提交'
  options.waitTaskSettled.mockImplementationOnce(() => {
    tabs.briefDraft.topic = '继续编辑'
    const { task } = draftFixture()
    return Promise.resolve({ ...task, state: 'succeeded' as const })
  })
  const brief = workspace.brief!
  const saved = { ...brief, revision: 6, content: { ...brief.content, topic: '首次提交' } }
  request
    .mockResolvedValueOnce({ data: { taskId: 'save' }, etag: null })
    .mockResolvedValueOnce({ data: saved, etag: '"6"' })
    .mockRejectedValueOnce(new ApiError(412, 'PRECONDITION_FAILED', '修订已变化', null))
  await tabs.saveBrief()
  expect(tabs.briefDraft.topic).toBe('继续编辑')
  await tabs.saveBrief()
  expect(request).toHaveBeenLastCalledWith(
    `/decks/${id}/brief`,
    expect.objectContaining({
      method: 'PUT',
      etag: '"6"',
      body: expect.objectContaining({ topic: '继续编辑' }),
    })
  )
})

it('质检等待编辑确认，旧快照不能代替最新正文', async () => {
  const { options, tabs, request, version, id } = setup()
  const revision = version.contentRevision + 1
  options.flushCloudCanvasEdits.mockImplementationOnce(() => {
    options.contentRevision.value = revision
    return Promise.resolve()
  })
  request
    .mockResolvedValueOnce({ data: version, etag: null })
    .mockResolvedValueOnce({
      data: {
        ...version,
        id: 'new',
        contentRevision: revision,
        snapshot: { model: { contentRevision: revision } },
      },
      etag: null,
    })
    .mockResolvedValueOnce({ data: { taskId: 'check' }, etag: null })
    .mockResolvedValue({ data: { items: [] }, etag: null })
  await tabs.runQualityCheck()
  expect(request).toHaveBeenNthCalledWith(
    2,
    '/decks/' + id + '/versions',
    expect.objectContaining({ body: { expectedContentRevision: revision, reason: 'manual' } })
  )
  expect(request).toHaveBeenNthCalledWith(
    3,
    '/decks/' + id + '/quality-checks',
    expect.objectContaining({ body: expect.objectContaining({ deckVersionId: 'new' }) })
  )
  expect(options.flashBanner).toHaveBeenCalledTimes(1)
})

it('正文修订一致时复用当前版本', async () => {
  const { tabs, request, version, id } = setup()
  request.mockResolvedValueOnce({ data: version, etag: null })
  expect(await tabs.currentSnapshot(id)).toEqual(version)
  expect(request).toHaveBeenCalledTimes(1)
})

it.each(['failed', 'cancelled', 'skipped', 'running'] as const)(
  '恢复任务 %s 时保留当前编辑且不报告成功',
  async (state) => {
    const { options, tabs, request, version } = setup(state)
    request
      .mockResolvedValueOnce({ data: {}, etag: 'revision' })
      .mockResolvedValueOnce({ data: { taskId: 'restore' }, etag: null })
    await tabs.restoreVersion(version)
    expect(options.flushCloudCanvasEdits.mock.invocationCallOrder[0]).toBeLessThan(
      request.mock.invocationCallOrder[0]!
    )
    expect(options.onVersionRestored).not.toHaveBeenCalled()
    expect(options.flashBanner).not.toHaveBeenCalled()
    expect(options.drawerError.value).toContain(state === 'running' ? '超时' : '未成功')
    expect(tabs.restoringId.value).toBeNull()
  }
)

it('当前修改未保存时不提交恢复请求', async () => {
  const { options, tabs, request, version } = setup()
  options.flushCloudCanvasEdits.mockRejectedValueOnce(new Error('保存失败'))
  await tabs.restoreVersion(version)
  expect(request).not.toHaveBeenCalled()
  expect(options.drawerError.value).toBe('保存失败')
})
