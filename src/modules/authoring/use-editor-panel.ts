import { translate } from './messages'
import { computed, nextTick, ref, shallowRef, watch, type Ref } from 'vue'
import type { Finding, WorkspaceSnapshot } from '@aippt/protocol/types'
import { waitUntil } from '../shared/wait-until'
import { findingLocation, firstFindingTarget } from './finding-location'

export const sideTabs = ['AI助手', '资料', '对象'] as const
export type SideTab = (typeof sideTabs)[number]

/** 编辑器对外提供的操作；异步模块加载完成前取不到。 */
export interface EditorHandle {
  requestClose?: () => Promise<unknown>
  requestLogout?: () => Promise<boolean>
  locate(pageId: string, objectIds: string[]): Promise<unknown>
  focusSaveVersion(): Promise<unknown>
}

interface EditorPanelOptions {
  canRead(): boolean
  /** 能否编辑正文：决定进入文稿时是否直接打开编辑器。 */
  canEdit(): boolean
  snapshot: Ref<WorkspaceSnapshot | null>
  notice: Ref<string>
  /** 已挂载的编辑器；尚在加载时返回undefined。 */
  editor(): EditorHandle | undefined
  /** 编辑器展开或收起：通知外层切换全屏编辑布局。 */
  onEditing(opened: boolean): void
  /** 离开文稿工作区。 */
  onClose(): void
}

/** 会话与编辑器的联动：编辑器开合、右侧辅助面板、离开前的保存确认，以及把检查结果定位到画布。 */
export function useEditorPanel(options: EditorPanelOptions) {
  const { snapshot, notice } = options
  const editorOpen = ref(options.canRead() && options.canEdit()),
    editorTrigger = ref<HTMLElement | null>(null),
    editorUnsettled = ref(false)
  /** 只交接本次进入时已授权的快照，编辑器启动不必重复请求。 */
  const editorInitialSnapshot = shallowRef<WorkspaceSnapshot>()
  const sideTab = ref<SideTab>('AI助手'),
    sidePanelOpen = ref(true)
  const canLocate = computed(() => options.canRead() && options.canEdit() && !editorUnsettled.value)

  function showSidePanel(tab: SideTab) {
    sideTab.value = tab
    sidePanelOpen.value = true
    // 面板切换后重算原生画布尺寸，避免仍按收起前的宽度缩放。
    void nextTick(() => window.dispatchEvent(new Event('resize')))
  }
  async function closeSidePanel() {
    sidePanelOpen.value = false
    await nextTick()
    document.getElementById('editor-assistant-trigger')?.focus()
    window.dispatchEvent(new Event('resize'))
  }
  watch(
    editorOpen,
    async (opened) => {
      if (!opened) {
        editorUnsettled.value = false
        editorInitialSnapshot.value = undefined
      }
      options.onEditing(opened)
      if (!opened) {
        // 入口在全屏编辑期间被隐藏且禁用，须等布局恢复后再归还键盘焦点。
        await nextTick()
        editorTrigger.value?.focus()
      }
    },
    { immediate: true }
  )
  function openEditor(event?: Event) {
    if (!options.canEdit()) return
    if (event) editorTrigger.value = event.currentTarget as HTMLElement
    sideTab.value = 'AI助手'
    sidePanelOpen.value = true
    editorOpen.value = true
  }
  async function requestLeave() {
    // 壳层导航和浏览器后退都必须先安全落盘，再卸载原生画布与全局快捷键。
    // 异步模块等待时还没有编辑状态，关闭资格只由已经挂载的画布确认。
    if (editorOpen.value && (await options.editor()?.requestClose?.()) === false) return false
    editorOpen.value = false
    await nextTick()
    return true
  }
  async function requestLogout() {
    // 保存失败时继续保留当前画布，不能先卸载再尝试登出。
    return !editorOpen.value || (await options.editor()?.requestLogout?.()) !== false
  }
  function closeWorkspace() {
    // 先卸载原生画布再离开缓存工作区，避免隐藏编辑器继续保留快捷键和状态轮询。
    editorOpen.value = false
    options.onClose()
  }
  async function returnToLibrary() {
    if (!(await requestLeave())) return
    closeWorkspace()
  }
  // 异步编辑模块首次加载时还取不到编辑器：就绪、撤权或关闭时结束等待，最多等 5 秒。
  const waitForEditor = () =>
    waitUntil(() => !!options.editor() || !options.canRead() || !editorOpen.value, 5000)
  /** 打开编辑器并把焦点交给“保存历史版本”。 */
  async function focusSaveVersion() {
    editorOpen.value = true
    await nextTick()
    await waitForEditor()
    await options.editor()?.focusSaveVersion()
  }
  /** 把一条检查结果定位到画布上的首个位置。 */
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
    sideTab.value = finding.target.scope === 'object' ? '对象' : '资料'
    await nextTick()
    await waitForEditor()
    if (snapshot.value !== current || !canLocate.value) return
    const { pageId, objectIds } = firstFindingTarget(finding, current.documentModel)
    const found = await options.editor()?.locate(pageId, objectIds)
    notice.value = found
      ? translate('已定位首个检查位置，可通过右下角返回检查结果。')
      : translate('目标已变化，请刷新正文后重新检查。')
  }
  return {
    editorOpen,
    editorTrigger,
    editorUnsettled,
    editorInitialSnapshot,
    sideTab,
    sidePanelOpen,
    canLocate,
    showSidePanel,
    closeSidePanel,
    openEditor,
    requestLeave,
    requestLogout,
    closeWorkspace,
    returnToLibrary,
    focusSaveVersion,
    locateFinding,
  }
}
