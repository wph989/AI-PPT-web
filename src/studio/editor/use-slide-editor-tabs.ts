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
  WorkspaceSnapshot,
} from '@aippt/protocol/types'
import { isTaskFinished } from '@/modules/authoring/task-state'
import { api, ApiError } from '@/modules/shared/api'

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
  const savingBrief = ref(false)
  const savingOutline = ref(false)
  const defaultBrief: Brief = {
    topic: '',
    audience: '企业决策者与核心业务团队',
    goal: '清晰传达核心战略指标与行动路径',
    language: 'zh-CN',
    pageCount: 10,
    tone: '专业精炼',
    constraints: [],
  }
  const briefDraft = reactive<Brief>({ ...defaultBrief })
  const outlinePages = ref<OutlinePage[]>([])
  let briefBasis = JSON.stringify(briefDraft)
  let outlineBasis = JSON.stringify(outlinePages.value)
  let briefRevision = 0
  let outlineRevision = 0

  const citations = ref<Citation[]>([])
  const latestCheck = ref<QualityCheck | null>(null)
  const findings = ref<Finding[]>([])
  const runningCheck = ref(false)

  const versions = ref<DeckVersion[]>([])
  const savingVersion = ref(false)
  const restoringId = ref<string | null>(null)

  function setBrief(content: Brief, revision: number) {
    Object.assign(briefDraft, structuredClone(content))
    briefBasis = JSON.stringify(briefDraft)
    briefRevision = revision
  }

  function setOutline(pages: OutlinePage[], revision: number) {
    outlinePages.value = structuredClone(pages)
    outlineBasis = JSON.stringify(outlinePages.value)
    outlineRevision = revision
  }

  function updatePlanFromWorkspace(snap: WorkspaceSnapshot, reset: boolean) {
    // 打开文稿和恢复历史版本时重建计划基准，普通任务回读保留用户尚未提交的输入。
    if (
      reset ||
      ((snap.brief?.revision ?? 0) >= briefRevision && JSON.stringify(briefDraft) === briefBasis)
    )
      setBrief(
        snap.brief?.content ?? { ...defaultBrief, topic: snap.deck.title },
        snap.brief?.revision ?? 0
      )
    if (
      reset ||
      ((snap.outline?.revision ?? 0) >= outlineRevision &&
        JSON.stringify(outlinePages.value) === outlineBasis)
    )
      setOutline(snap.outline?.content.pages ?? [], snap.outline?.revision ?? 0)
  }

  async function savePlan(kind: 'brief' | 'outline') {
    const brief = kind === 'brief'
    const saving = brief ? savingBrief : savingOutline
    if (saving.value || restoringId.value) return
    saving.value = true
    options.drawerError.value = ''
    try {
      const deckId = (await options.ensureCloudDeck()) ?? options.getDeckId()
      if (!deckId || deckId !== options.getDeckId()) return
      const path = `/decks/${deckId}/${kind}`
      const revision = brief ? briefRevision : outlineRevision
      const submitted = JSON.stringify(brief ? briefDraft : outlinePages.value)
      const scope = options.scopeParam()
      // If-Match 必须来自用户开始编辑的快照，临时获取最新 ETag 会让旧草稿覆盖远端修改。
      const accepted = await api.request<Accepted>(path, {
        method: 'PUT',
        etag: `"${revision}"`,
        schema: 'Accepted',
        ...scope,
        body: brief ? JSON.parse(submitted) : { pages: JSON.parse(submitted) },
      })
      await requireSuccess(accepted.data.taskId, 25000)
      const saved = brief
        ? await api.request<BriefRevision>(path, { schema: 'BriefRevision', ...scope })
        : await api.request<OutlineRevision>(path, { schema: 'OutlineRevision', ...scope })
      if (deckId !== options.getDeckId() || scope.workspaceId !== options.scopeParam().workspaceId)
        return
      // 保存期间可以继续输入。只有本次写入的修订能成为这些新输入的基准。
      if ('pages' in saved.data.content) {
        if (outlineRevision !== revision) return
        if (JSON.stringify(outlinePages.value) === submitted)
          setOutline(saved.data.content.pages, saved.data.revision)
        else if (saved.data.revision === revision + 1) {
          outlineBasis = submitted
          outlineRevision = saved.data.revision
        }
        options.flashBanner(options.isEn.value ? 'Outline saved' : '大纲已保存')
      } else {
        if (briefRevision !== revision) return
        if (JSON.stringify(briefDraft) === submitted)
          setBrief(saved.data.content, saved.data.revision)
        else if (saved.data.revision === revision + 1) {
          briefBasis = submitted
          briefRevision = saved.data.revision
        }
        options.flashBanner(options.isEn.value ? 'Brief saved' : '创作简报已保存')
      }
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 412)
        options.drawerError.value = options.isEn.value
          ? 'The plan changed elsewhere. Copy your edits and reopen the deck to compare.'
          : '云端计划已更新，本次修改仍保留在输入框。请复制修改内容，重新打开文稿后核对。'
      else
        options.drawerError.value = failure instanceof Error ? failure.message : '保存创作计划失败'
    } finally {
      saving.value = false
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
      savingBrief.value ||
      savingOutline.value ||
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
    updatePlanFromWorkspace,
    saveBrief: () => savePlan('brief'),
    addOutlinePage,
    saveOutline: () => savePlan('outline'),
    loadReviewData,
    runQualityCheck,
    loadVersions,
    currentSnapshot,
    saveCloudVersion,
    restoreVersion,
  }
}
