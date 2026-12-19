import { translate } from './messages'
import { computed, nextTick, ref, shallowRef, watch, type Ref } from 'vue'
import type { Finding, WorkspaceSnapshot } from '@aippt/protocol/types'
import type { StudioStageView } from '../editor/EditorHeader.vue'
import { waitUntil } from '../shared/wait-until'
import { findingLocation, firstFindingTarget } from './finding-location'

/** 编辑器对外提供的操作；异步模块加载完成前取不到。 */
export interface EditorHandle {
  requestClose?: () => Promise<unknown>
  requestLogout?: () => Promise<boolean>
  locate(pageId: string, objectIds: string[]): Promise<unknown>
  focusSaveVersion(): Promise<unknown>
  openObjectInspector?: () => void
}

interface EditorPanelOptions {
  canRead(): boolean
  /** 能否编辑正文：决定进入文稿时是否挂载画布编辑器。 */
  canEdit(): boolean
  snapshot: Ref<WorkspaceSnapshot | null>
  notice: Ref<string>
  /** 已挂载的编辑器；尚在加载时返回 undefined。 */
  editor(): EditorHandle | undefined
  /** 离开文稿工作区。 */
  onClose(): void
}

/**
 * 统一三栏工作室联动：
 * 左侧导航缩略图 + 中间多态编辑区（画布 / 大纲与简报 / 溯源与引用） + 右侧独立 AI 创作助手。
 */
export function useEditorPanel(options: EditorPanelOptions) {
  const { snapshot, notice } = options
  const editorOpen = ref(options.canRead() && options.canEdit()),
    editorTrigger = ref<HTMLElement | null>(null),
    editorUnsettled = ref(false)
  /** 只交接本次进入时已授权的快照，编辑器启动不必重复请求。 */
  const editorInitialSnapshot = shallowRef<WorkspaceSnapshot>()
  const stageView = ref<StudioStageView>('canvas')
  const stageManuallySelected = ref(false)
  const agentPanelOpen = ref(true)
  const canLocate = computed(() => options.canRead() && options.canEdit() && !editorUnsettled.value)

  function setStageView(view: StudioStageView, manual = true) {
    stageView.value = view
    if (manual) stageManuallySelected.value = true
    void nextTick(() => window.dispatchEvent(new Event('resize')))
  }

  function openAgentPanel() {
    agentPanelOpen.value = true
    void nextTick(() => window.dispatchEvent(new Event('resize')))
  }

  async function closeAgentPanel() {
    agentPanelOpen.value = false
    await nextTick()
    document.getElementById('editor-assistant-trigger')?.focus()
    window.dispatchEvent(new Event('resize'))
  }

  function toggleAgentPanel() {
    if (agentPanelOpen.value) void closeAgentPanel()
    else openAgentPanel()
  }

  watch(
    () => snapshot.value?.documentModel.slideOrder.length,
    (count, prev) => {
      if (count === undefined || stageManuallySelected.value) return
      if (count === 0 && prev === undefined) {
        stageView.value = 'blueprint'
      } else if (count > 0 && stageView.value === 'blueprint') {
        stageView.value = 'canvas'
        void nextTick(() => window.dispatchEvent(new Event('resize')))
      }
    },
    { immediate: true }
  )

  watch(
    editorOpen,
    async (opened) => {
      if (!opened) {
        editorUnsettled.value = false
        editorInitialSnapshot.value = undefined
        await nextTick()
        editorTrigger.value?.focus()
      }
    },
    { immediate: true }
  )

  function openEditor(event?: Event) {
    if (!options.canEdit()) return
    if (event) editorTrigger.value = event.currentTarget as HTMLElement
    editorOpen.value = true
    setStageView('canvas', true)
  }

  async function requestLeave() {
    if (editorOpen.value && (await options.editor()?.requestClose?.()) === false) return false
    editorOpen.value = false
    await nextTick()
    return true
  }

  async function requestLogout() {
    return !editorOpen.value || (await options.editor()?.requestLogout?.()) !== false
  }

  function closeWorkspace() {
    editorOpen.value = false
    options.onClose()
  }

  async function returnToLibrary() {
    if (!(await requestLeave())) return
    closeWorkspace()
  }

  async function waitForEditor(action: 'locate' | 'focusSaveVersion') {
    // 异步组件加载期间引用指向占位组件，须等到实际操作已暴露。
    const closed = () => !editorOpen.value || !options.canRead() || !options.canEdit()
    await waitUntil(() => closed() || typeof options.editor()?.[action] === 'function', 5000)
    if (closed()) return
    const editor = options.editor()
    if (typeof editor?.[action] === 'function') return editor
    notice.value = translate('编辑器尚未就绪，请稍后重试。')
  }

  async function focusSaveVersion() {
    editorOpen.value = true
    await nextTick()
    const editor = await waitForEditor('focusSaveVersion')
    await editor?.focusSaveVersion()
  }

  async function selectSlide(slideId: string) {
    setStageView('canvas', true)
    if (!options.canEdit()) return
    editorOpen.value = true
    await nextTick()
    const editor = await waitForEditor('locate')
    if (editor && stageView.value === 'canvas' && !(await editor.locate(slideId, []))) {
      notice.value = translate('未找到该页，请刷新文稿后重试。')
    }
  }

  async function locateFinding(finding: Finding) {
    const current = snapshot.value
    if (
      !current ||
      !canLocate.value ||
      !findingLocation(finding, current.documentModel, current.deck.currentVersionId ?? undefined)
        .available
    )
      return
    editorOpen.value = true
    setStageView('canvas', true)
    await nextTick()
    const editor = await waitForEditor('locate')
    if (!editor || snapshot.value !== current || !canLocate.value) return
    const { pageId, objectIds } = firstFindingTarget(finding, current.documentModel)
    const found = await editor.locate(pageId, objectIds)
    notice.value = found
      ? translate('已定位首个检查位置，可通过右下角返回检查结果。')
      : translate('目标已变化，请刷新正文后重新检查。')
  }

  return {
    editorOpen,
    editorTrigger,
    editorUnsettled,
    editorInitialSnapshot,
    stageView,
    agentPanelOpen,
    canLocate,
    setStageView,
    openAgentPanel,
    closeAgentPanel,
    toggleAgentPanel,
    openEditor,
    requestLeave,
    requestLogout,
    closeWorkspace,
    returnToLibrary,
    focusSaveVersion,
    selectSlide,
    locateFinding,
  }
}
