import { reactive, ref, type ComputedRef, type Ref } from 'vue'
import type {
  Accepted,
  Brief,
  BriefRevision,
  Citation,
  CitationList,
  Deck,
  DeckVersion,
  Finding,
  FindingList,
  OutlinePage,
  OutlineRevision,
  QualityCheck,
  QualityCheckList,
  Task,
  VersionList,
} from '@aippt/protocol/types'
import { isTaskFinished } from '@/modules/authoring/task-state'
import { api } from '@/modules/shared/api'

export interface UseSlideEditorTabsOptions {
  canRestore: () => boolean
  getDeckId: () => string | null
  ensureCloudDeck: () => Promise<string | null>
  flushCloudCanvasEdits: () => Promise<void>
  waitTaskSettled: (taskId: string, timeoutMs?: number) => Promise<Task>
  scopeParam: () => { workspaceId?: string }
  isEn: ComputedRef<boolean>
  contentRevision: Ref<number>
  currentVersionId: Ref<string | null>
  drawerError: Ref<string>
  flashBanner: (text: string) => void
  onVersionRestored: (deckId: string) => Promise<void>
}

export function useSlideEditorTabs(options: UseSlideEditorTabsOptions) {
  const briefEtag = ref<string | null>(null)
  const outlineEtag = ref<string | null>(null)
  const savingBrief = ref(false)
  const savingOutline = ref(false)
  const briefDraft = reactive<Brief>({
    topic: '',
    audience: '企业决策者与核心业务团队',
    goal: '清晰传达核心战略指标与行动路径',
    language: 'zh-CN',
    pageCount: 10,
    tone: '专业精炼',
    constraints: [],
  })
  const outlinePages = ref<OutlinePage[]>([])

  const citations = ref<Citation[]>([])
  const latestCheck = ref<QualityCheck | null>(null)
  const findings = ref<Finding[]>([])
  const runningCheck = ref(false)

  const versions = ref<DeckVersion[]>([])
  const savingVersion = ref(false)
  const restoringId = ref<string | null>(null)

  async function refreshBriefAndOutlineEtags() {
    const deckId = options.getDeckId()
    if (!deckId) return
    try {
      const [bRes, oRes] = await Promise.all([
        api.request<BriefRevision>(`/decks/${deckId}/brief`, {
          schema: 'BriefRevision',
          ...options.scopeParam(),
        }),
        api.request<OutlineRevision>(`/decks/${deckId}/outline`, {
          schema: 'OutlineRevision',
          ...options.scopeParam(),
        }),
      ])
      briefEtag.value = bRes.etag
      outlineEtag.value = oRes.etag
      Object.assign(briefDraft, bRes.data.content)
      outlinePages.value = structuredClone(oRes.data.content.pages)
    } catch {
      // 忽略初始未生成大纲时的空响应
    }
  }

  async function saveBrief() {
    const deckId = (await options.ensureCloudDeck()) ?? options.getDeckId()
    if (!deckId || savingBrief.value) return
    savingBrief.value = true
    options.drawerError.value = ''
    try {
      const fresh = await api.request<BriefRevision>(`/decks/${deckId}/brief`, {
        schema: 'BriefRevision',
        ...options.scopeParam(),
      })
      const accepted = await api.request<Accepted>(`/decks/${deckId}/brief`, {
        method: 'PUT',
        etag: fresh.etag ?? briefEtag.value ?? undefined,
        schema: 'Accepted',
        ...options.scopeParam(),
        body: { ...briefDraft },
      })
      await requireSuccess(accepted.data.taskId, 25000)
      await refreshBriefAndOutlineEtags()
      options.flashBanner(options.isEn.value ? 'Brief saved' : '创作简报已保存')
    } catch (failure) {
      options.drawerError.value = failure instanceof Error ? failure.message : '保存创作简报失败'
    } finally {
      savingBrief.value = false
    }
  }

  function addOutlinePage() {
    outlinePages.value.push({
      clientItemId: crypto.randomUUID(),
      title: options.isEn.value
        ? `Slide ${outlinePages.value.length + 1}`
        : `第 ${outlinePages.value.length + 1} 页核心论点`,
      purpose: options.isEn.value ? 'Key narrative point' : '阐述关键业务结论与支撑数据',
      points: [],
    })
  }

  async function saveOutline() {
    const deckId = (await options.ensureCloudDeck()) ?? options.getDeckId()
    if (!deckId || savingOutline.value) return
    savingOutline.value = true
    options.drawerError.value = ''
    try {
      const fresh = await api.request<OutlineRevision>(`/decks/${deckId}/outline`, {
        schema: 'OutlineRevision',
        ...options.scopeParam(),
      })
      const accepted = await api.request<Accepted>(`/decks/${deckId}/outline`, {
        method: 'PUT',
        etag: fresh.etag ?? outlineEtag.value ?? undefined,
        schema: 'Accepted',
        ...options.scopeParam(),
        body: { pages: outlinePages.value },
      })
      await requireSuccess(accepted.data.taskId, 25000)
      await refreshBriefAndOutlineEtags()
      options.flashBanner(options.isEn.value ? 'Outline saved' : '大纲已保存')
    } catch (failure) {
      options.drawerError.value = failure instanceof Error ? failure.message : '保存大纲失败'
    } finally {
      savingOutline.value = false
    }
  }

  async function loadReviewData() {
    const deckId = options.getDeckId()
    if (!deckId) return
    try {
      const [citRes, qcRes] = await Promise.all([
        api.request<CitationList>(`/decks/${deckId}/citations?limit=30`, {
          schema: 'CitationList',
          ...options.scopeParam(),
        }),
        api.request<QualityCheckList>(`/decks/${deckId}/quality-checks?limit=5`, {
          schema: 'QualityCheckList',
          ...options.scopeParam(),
        }),
      ])
      citations.value = citRes.data.items
      latestCheck.value = qcRes.data.items[0] ?? null
      if (latestCheck.value) {
        const fRes = await api.request<FindingList>(
          `/quality-checks/${latestCheck.value.id}/findings?limit=20`,
          { schema: 'FindingList', ...options.scopeParam() }
        )
        findings.value = fRes.data.items
      } else {
        findings.value = []
      }
    } catch {
      // 忽略只读或空记录
    }
  }

  // 当前版本指针可能仍指向上一次手动快照，质检和正式导出都必须核对正文修订。
  async function currentSnapshot(deckId: string, force = false) {
    await options.flushCloudCanvasEdits()
    const revision = options.contentRevision.value
    if (deckId !== options.getDeckId()) throw new Error('文稿已切换')
    const id = options.currentVersionId.value
    if (!force && id) {
      const { data } = await api.request<DeckVersion>(`/deck-versions/${id}`, {
        schema: 'DeckVersion',
        ...options.scopeParam(),
      })
      if (data.deckId !== deckId || data.id !== id) throw new Error('历史版本与当前文稿不一致')
      if (data.contentRevision === revision && data.snapshot.model.contentRevision === revision)
        return data
    }
    const { data } = await api.request<DeckVersion>(`/decks/${deckId}/versions`, {
      method: 'POST',
      idempotencyKey: crypto.randomUUID(),
      schema: 'DeckVersion',
      ...options.scopeParam(),
      body: { expectedContentRevision: revision, reason: 'manual' },
    })
    if (
      data.deckId !== deckId ||
      data.contentRevision !== revision ||
      data.snapshot.model.contentRevision !== revision
    )
      throw new Error('保存版本与当前正文不一致，请重新核对。')
    if (deckId === options.getDeckId()) options.currentVersionId.value = data.id
    return data
  }

  async function requireSuccess(taskId: string, timeout: number) {
    const task = await options.waitTaskSettled(taskId, timeout)
    if (!isTaskFinished(task))
      throw new Error(
        options.isEn.value
          ? 'Still processing. Check Tasks for progress.'
          : '等待超时，请在任务中心核对进度。'
      )
    if (task.state !== 'succeeded')
      throw new Error(
        task.error?.message ?? (options.isEn.value ? 'Task did not succeed.' : '任务未成功完成。')
      )
  }

  async function runQualityCheck() {
    const deckId = (await options.ensureCloudDeck()) ?? options.getDeckId()
    if (!deckId || runningCheck.value || restoringId.value) return
    runningCheck.value = true
    options.drawerError.value = ''
    try {
      const version = await currentSnapshot(deckId)
      const accepted = await api.request<Accepted>(`/decks/${deckId}/quality-checks`, {
        method: 'POST',
        idempotencyKey: crypto.randomUUID(),
        schema: 'Accepted',
        ...options.scopeParam(),
        body: {
          deckVersionId: version.id,
          target: { scope: 'deck' },
          checks: ['narrative', 'terminology', 'evidence', 'consistency'],
        },
      })
      await requireSuccess(accepted.data.taskId, 30000)
      await loadReviewData()
      options.flashBanner(options.isEn.value ? 'Quality inspection completed' : '全稿质检已完成')
    } catch (failure) {
      options.drawerError.value = failure instanceof Error ? failure.message : '发起质量检查失败'
    } finally {
      runningCheck.value = false
    }
  }

  async function loadVersions() {
    const deckId = options.getDeckId()
    if (!deckId) return
    try {
      const res = await api.request<VersionList>(`/decks/${deckId}/versions?limit=20`, {
        schema: 'VersionList',
        ...options.scopeParam(),
      })
      versions.value = res.data.items
    } catch (failure) {
      options.drawerError.value = failure instanceof Error ? failure.message : '读取版本列表失败'
    }
  }

  async function saveCloudVersion(isVersionsTabOpen: boolean) {
    const deckId = (await options.ensureCloudDeck()) ?? options.getDeckId()
    if (!deckId || savingVersion.value || restoringId.value) return
    savingVersion.value = true
    options.drawerError.value = ''
    try {
      await currentSnapshot(deckId, true)
      options.flashBanner(options.isEn.value ? 'Version snapshot saved' : '已生成历史快照版本')
      if (isVersionsTabOpen) await loadVersions()
    } catch (failure) {
      options.drawerError.value = failure instanceof Error ? failure.message : '保存快照版本失败'
    } finally {
      savingVersion.value = false
    }
  }

  async function restoreVersion(ver: DeckVersion) {
    const deckId = options.getDeckId()
    if (
      !deckId ||
      ver.deckId !== deckId ||
      restoringId.value ||
      savingVersion.value ||
      runningCheck.value ||
      !options.canRestore()
    )
      return
    restoringId.value = ver.id
    options.drawerError.value = ''
    try {
      await options.flushCloudCanvasEdits()
      if (options.getDeckId() !== deckId) return
      const fresh = await api.request<Deck>(`/decks/${deckId}`, {
        schema: 'Deck',
        ...options.scopeParam(),
      })
      if (options.getDeckId() !== deckId) return
      const accepted = await api.request<Accepted>(`/decks/${deckId}/version-restorations`, {
        method: 'POST',
        idempotencyKey: crypto.randomUUID(),
        etag: fresh.etag ?? undefined,
        schema: 'Accepted',
        ...options.scopeParam(),
        body: {
          sourceVersionId: ver.id,
          saveCurrentFirst: true,
        },
      })
      await requireSuccess(accepted.data.taskId, 20000)
      if (options.getDeckId() !== deckId) return
      await options.onVersionRestored(deckId)
      await loadVersions()
      options.flashBanner(
        options.isEn.value ? 'Restored version' : `已恢复至 v${ver.contentRevision}`
      )
    } catch (failure) {
      options.drawerError.value = failure instanceof Error ? failure.message : '恢复历史版本失败'
    } finally {
      restoringId.value = null
    }
  }

  return {
    savingBrief,
    savingOutline,
    briefDraft,
    outlinePages,
    citations,
    latestCheck,
    findings,
    runningCheck,
    versions,
    savingVersion,
    restoringId,
    refreshBriefAndOutlineEtags,
    saveBrief,
    addOutlinePage,
    saveOutline,
    loadReviewData,
    runQualityCheck,
    loadVersions,
    currentSnapshot,
    saveCloudVersion,
    restoreVersion,
  }
}
