<template>
  <section
    :class="['design-page', 'conversation-workspace', { editing: editorOpen }]"
    :aria-labelledby="editorOpen ? 'editor-title' : 'conversation-title'"
  >
    <header v-show="!editorOpen" class="design-heading conversation-heading">
      <div>
        <h1 id="conversation-title" :title="snapshot?.deck.title">{{ deckTitle }}</h1>
        <p class="muted">与 AI 梳理内容，在编辑器中打磨每一页。</p>
      </div>
      <div class="row-actions">
        <!-- 原生按钮：编辑器收起后要把焦点还给它。 -->
        <button
          v-if="snapshot && canEditDocument"
          ref="editorTrigger"
          class="primary"
          :disabled="editorOpen"
          @click="openEditor"
        >
          在线编辑
        </button>
        <ElButton
          v-if="snapshot && !canEditDocument && canRunQuality"
          :disabled="!snapshot.deck.currentVersionId || editorUnsettled || loading"
          :title="qualityHeaderTitle"
          @click="openQualityCheck($event.currentTarget as HTMLElement)"
        >
          内容检查
        </ElButton>
        <ElButton
          v-if="snapshot && canExport"
          @click="openExport($event.currentTarget as HTMLElement)"
        >
          导出 PPTX
        </ElButton>
        <ElButton @click="returnToLibrary">返回文稿列表</ElButton>
      </div>
    </header>
    <p v-if="error && !(editorOpen && !snapshot)" class="error" role="alert">{{ error }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <p v-if="!canRead" role="status">当前账号没有文稿会话读取权限。</p>
    <div v-else-if="editorOpen && !snapshot" class="conversation-columns editor-open">
      <EditorStartup
        :message="error || '正在读取文稿…'"
        :failed="!!error"
        @close="closeWorkspace"
        @retry="retryWorkspace"
      />
    </div>
    <p v-else-if="loading && !snapshot" role="status">正在恢复文稿与会话…</p>
    <div
      v-else-if="snapshot"
      :class="[
        'conversation-columns',
        { 'editor-open': editorOpen, 'side-panel-collapsed': editorOpen && !sidePanelOpen },
      ]"
    >
      <!-- 收起仅隐藏辅助面板，保留消息草稿、上传状态和原生对象工具的挂载目标。 -->
      <SurfaceCard
        as="section"
        v-show="!editorOpen || sidePanelOpen"
        class="conversation-panel"
        aria-label="对话记录"
      >
        <ConversationSideTabs
          v-if="editorOpen"
          v-model="sideTab"
          @expand="requestLeave"
          @collapse="closeSidePanel"
        />
        <ConversationStream
          ref="stream"
          :shown="assistantShown"
          :editing="editorOpen"
          :messages="messages"
          :loading="loading"
          :messages-loading="messagesLoading"
          :messages-loaded="messagesLoaded"
          :outgoing="outgoing"
          :awaiting-task="awaitingTask"
          :sending="sending"
          :pending="!!pending"
          :task="task"
          :interrupted="streamInterrupted"
          @refresh="refresh"
        >
          <ConversationDecisions
            v-if="decisions.length || decisionError"
            :decisions="decisions"
            :error="decisionError"
            :disabled="sending || !!pending || !canWrite || loading"
            @answer="answerDecision"
          />
          <p v-if="pending" class="design-notice" role="status">
            上次消息受理结果待确认。原消息和目标已保留，核对完成后才能发送新指令。
          </p>
          <ConversationProposals
            v-if="proposals.length"
            :proposals="proposals"
            :loading="proposalLoading"
            :can-apply="canApply"
            :busy-id="proposalBusy"
            :pending-message-id="pendingProposal?.messageId ?? null"
            :previews="proposalPreviews"
            @refresh="loadProposals"
            @apply="applyProposal"
            @dismiss="dismissProposal"
            @preview="(id, preview) => (proposalPreviews[id] = preview)"
          />
          <p v-if="pendingProposal" class="design-notice" role="status">
            提案应用结果尚未确认，已保留原操作身份；核对完成后才能应用其他提案。
          </p>
          <p v-if="editorOpen && editorUnsettled" class="design-notice" role="status">
            画布尚有未确认编辑，请先保存正文，再确认应用提案。
          </p>
        </ConversationStream>
        <ConversationComposer
          v-show="assistantShown"
          v-model:draft="draft"
          v-model:attachments="attachments"
          :compact="editorOpen"
          :pending="!!pending"
          :sending="sending"
          :loading="loading"
          :can-write="canWrite"
          :can-edit-document="canEditDocument"
          :task-running="!!task && !isTaskFinished(task)"
          :awaiting-task="awaitingTask"
          :knowledge-count="snapshot.sourcePolicy.policy.knowledgeBaseIds.length"
          :template-selection="templateSelection"
          @send="send()"
          @retry="retry"
          @open-knowledge="knowledgePickerOpen = true"
          @clear-template="templateSelection = null"
        />
        <section
          v-show="editorOpen && sideTab === '对象'"
          class="editor-side-content"
          id="side-panel-对象"
          role="tabpanel"
          aria-labelledby="side-tab-对象"
          aria-label="对象属性"
        >
          <div id="editor-object-tools"></div>
          <p v-if="snapshot.writeControl.mode !== 'editable'" role="status">
            生成期间对象属性只读。
          </p>
        </section>
        <section
          v-show="editorOpen && sideTab === '资料'"
          class="editor-side-content"
          id="side-panel-资料"
          role="tabpanel"
          aria-labelledby="side-tab-资料"
          aria-label="简报、大纲与来源设置"
        >
          <div class="row-actions">
            <ElButton :disabled="loading" @click="refresh">刷新会话</ElButton>
          </div>
          <div id="editor-document-tools"></div>
        </section>
      </SurfaceCard>
      <SurfaceCard
        as="aside"
        v-if="editorOpen"
        class="embedded-editor-panel"
        aria-label="在线编辑器"
      >
        <EditorWorkspace
          ref="editorWorkspace"
          :deck-id="deckId"
          :trigger="editorTrigger"
          :initial-snapshot="editorInitialSnapshot"
          :server-revision="snapshot.documentModel.contentRevision"
          :can-export="canExport"
          :deck-version-id="snapshot.deck.currentVersionId"
          :can-quality="canRunQuality"
          :panel-open="sidePanelOpen"
          :active-panel="sideTab"
          @close="closeWorkspace"
          @changed="refreshAfterEdit"
          @unsettled="editorUnsettled = $event"
          @panel="showSidePanel"
          @export="openExport"
          @quality-check="openQualityCheck"
          @image-tools="openImageTools"
        />
      </SurfaceCard>
      <!-- 编辑状态下文稿资料挪进右侧“资料”页签；同一个实例，草稿和读取状态不重置。 -->
      <Teleport to="#editor-document-tools" :disabled="!editorOpen" defer>
        <ConversationDocumentSummary
          v-model:tab="contextTab"
          :deck-id="deckId"
          :snapshot="snapshot"
          :editor-open="editorOpen"
          :sources-shown="!editorOpen || sideTab === '资料'"
          :task="task"
          :task-workspace-id="taskWorkspaceId"
          :can-edit-document="canEditDocument"
          :sending-locked="sending || !!pending"
          :loading="loading"
          :knowledge-picker-open="knowledgePickerOpen"
          :image-target="imageTarget"
          @refresh="refresh"
          @change-template="openTemplatePicker"
        />
      </Teleport>
    </div>
    <div v-else class="row-actions">
      <!-- 没有编辑入口的账号读取失败时停在会话页，重试入口不能只放在编辑器启动画面里。 -->
      <ElButton @click="retryWorkspace">重新读取</ElButton>
    </div>
    <ConversationKnowledgePicker
      v-model="knowledgePickerOpen"
      :deck-id="deckId"
      @changed="refresh"
    />
    <TemplateChangePicker
      v-if="templatePickerOpen"
      :trigger="templatePickerTrigger"
      @close="templatePickerOpen = false"
      @selected="selectTemplate"
    />
    <ExportHistory
      v-if="exportOpen && snapshot && canExport"
      :deck="snapshot.deck"
      :trigger="exportTrigger"
      @save-version="goSaveVersion"
      @close="exportOpen = false"
    />
    <QualityCheckDialog
      v-if="qualityCheckOpen && snapshot && snapshot.deck.currentVersionId"
      :deck-id="deckId"
      :deck-version-id="snapshot.deck.currentVersionId"
      :trigger="qualityCheckTrigger"
      :model="snapshot.documentModel"
      :can-locate="canLocate"
      @locate="locateFinding"
      @close="qualityCheckOpen = false"
    />
  </section>
</template>
<script setup lang="ts">
import {
  computed,
  defineAsyncComponent,
  onActivated,
  onBeforeUnmount,
  onDeactivated,
  onMounted,
  ref,
  watch,
} from 'vue'
import { ElButton } from 'element-plus'
import EditorStartup from '../editor/EditorStartup.vue'
import { loadEditorWorkspace } from '../editor/load-editor-workspace'
import { useSession } from '../identity/session'
import SurfaceCard from '../ui/SurfaceCard.vue'
import ConversationComposer from './ConversationComposer.vue'
import ConversationDecisions from './ConversationDecisions.vue'
import ConversationDocumentSummary from './ConversationDocumentSummary.vue'
import ConversationKnowledgePicker from './ConversationKnowledgePicker.vue'
import ConversationProposals from './ConversationProposals.vue'
import ConversationSideTabs from './ConversationSideTabs.vue'
import ConversationStream from './ConversationStream.vue'
import { conversationRecovery } from './conversation-recovery'
import { useImageTools } from './image-tools'
import { isTaskFinished } from './task-state'
import { useConversationTask } from './use-conversation-task'
import { useEditorPanel } from './use-editor-panel'
import { useMessageSending } from './use-message-sending'
import { useProposalApplication } from './use-proposal-application'
import { useWorkspaceSync } from './use-workspace-sync'

const EditorWorkspace = defineAsyncComponent({
  loader: loadEditorWorkspace,
  loadingComponent: EditorStartup,
  errorComponent: EditorStartup,
  delay: 0,
})
const ExportHistory = defineAsyncComponent(() => import('../exports/ExportHistory.vue'))
const QualityCheckDialog = defineAsyncComponent(() => import('./QualityCheckDialog.vue'))
const TemplateChangePicker = defineAsyncComponent(
  () => import('../templates/TemplateChangePicker.vue')
)

// 文稿工作区的页面编排：权限、读取状态、对话与编辑器之间的切换，以及各弹层的开合。
// 读取、任务跟进、发送、提案应用和编辑器联动各在自己的组合函数里；这里把它们接起来，并统一保存会话现场。
const props = defineProps<{ deckId: string; saveVersionRequest?: number }>(),
  emit = defineEmits<{ close: []; editing: [boolean] }>()
const session = useSession()
const can = (...actions: string[]) =>
  actions.every((action) => session.me?.personalActions.includes(action))
const canRead = computed(() => can('deck.read', 'authoring.read'))
const canEditDocument = computed(() => can('deck.read', 'deck.edit'))
const canWrite = computed(() => canRead.value && can('authoring.write', 'ai.use', 'task.read'))
const canExport = computed(() => can('deck.read', 'export.read'))
const canRunQuality = computed(() => can('deck.read', 'quality.run', 'quality.read'))
const canReadTasks = () => can('task.read')

// 工作区被缓存停用或卸载后，迟到的读取结果和失败说明都不再写回。
let active = true
const isActive = () => active
const error = ref(''),
  notice = ref('')

const sync = useWorkspaceSync({
  deckId: props.deckId,
  active: isActive,
  canRead: () => canRead.value,
  canReadTasks,
  error,
  boundTaskId: () => taskFlow.acceptedTaskId.value,
  bindTask: (id) => taskFlow.bind(id),
  onFirstSnapshot(workspace) {
    if (editorOpen.value) editorInitialSnapshot.value = workspace
  },
  onIncomplete: () => taskFlow.forget(),
  onRevoked() {
    editorInitialSnapshot.value = undefined
    taskFlow.suspend()
  },
})
const {
  snapshot,
  messages,
  proposals,
  loading,
  messagesLoading,
  messagesLoaded,
  proposalLoading,
  refresh,
  refreshAfterEdit,
  retryWorkspace,
  loadProposals,
} = sync

const taskFlow = useConversationTask({
  deckId: props.deckId,
  active: isActive,
  canRead: () => canRead.value,
  canReadTasks,
  generation: sync.generation,
  completedAt: sync.completedAt,
  refreshQuietly: sync.refreshQuietly,
  readFailure: sync.readFailure,
  notice,
  persist,
})
const { acceptedTaskId, taskWorkspaceId, task, decisions, decisionError, streamInterrupted } =
  taskFlow
const awaitingTask = computed(() => !!acceptedTaskId.value && !task.value)

const stream = ref<InstanceType<typeof ConversationStream>>()
const sender = useMessageSending({
  deckId: props.deckId,
  ownerId: () => session.me?.user.id,
  active: isActive,
  canRead: () => canRead.value,
  canWrite: () => canWrite.value,
  canReadTasks,
  generation: sync.generation,
  snapshot,
  task: taskFlow,
  error,
  notice,
  failure: sync.failure,
  refresh,
  persist,
  onAccepted: () => stream.value?.scrollToLatest(),
})
const { draft, attachments, templateSelection, pending, outgoing, sending } = sender
const { send, retry, answerDecision } = sender

const editorWorkspace = ref<InstanceType<typeof EditorWorkspace>>()
const editor = useEditorPanel({
  canRead: () => canRead.value,
  canEdit: () => canEditDocument.value,
  snapshot,
  notice,
  editor: () => editorWorkspace.value,
  onEditing: (opened) => emit('editing', opened),
  onClose: () => emit('close'),
})
const {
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
  closeWorkspace,
  returnToLibrary,
  locateFinding,
} = editor
defineExpose({ requestLeave })

const canApply = computed(() => canRead.value && can('deck.edit') && !editorUnsettled.value)
const { pendingProposal, proposalPreviews, proposalBusy, applyProposal, dismissProposal } =
  useProposalApplication({
    deckId: () => props.deckId,
    canApply: () => canApply.value,
    persist,
    notice,
    error,
    failure: sync.failure,
    refresh,
    loadProposals,
  })

const recovery = conversationRecovery(session.me?.user.id, props.deckId)
function persist() {
  recovery.save({
    pending: pending.value,
    taskId: acceptedTaskId.value,
    taskWorkspaceId: taskWorkspaceId.value,
    draft: draft.value,
    attachments: attachments.value,
    pendingProposal: pendingProposal.value,
    templateSelection: templateSelection.value,
  })
}

const assistantShown = computed(() => !editorOpen.value || sideTab.value === 'AI助手')
// 读取失败后标题直接说明状态，不再一直停在“读取文稿…”。
const deckTitle = computed(
  () =>
    snapshot.value?.deck.title ??
    (!canRead.value ? '文稿会话' : error.value && !loading.value ? '文稿没有读取成功' : '读取文稿…')
)
watch(
  () => snapshot.value?.deck.title,
  (title) => {
    if (title) document.title = `${title} - 页序`
  }
)

const contextTab = ref('brief')
const { imageTarget, openImageTools } = useImageTools(contextTab, () => showSidePanel('资料'))
const knowledgePickerOpen = ref(false)
const templatePickerOpen = ref(false),
  templatePickerTrigger = ref<HTMLElement | null>(null)
function openTemplatePicker(trigger: HTMLElement) {
  templatePickerTrigger.value = trigger
  templatePickerOpen.value = true
}
function selectTemplate(versionId: string, workspaceId: string | undefined) {
  sender.chooseTemplate(versionId, workspaceId)
  templatePickerOpen.value = false
}

const exportOpen = ref(false),
  exportTrigger = ref<HTMLElement | null>(null)
function openExport(trigger: HTMLElement) {
  if (!canExport.value) return
  // 只交接已保存版本；画布未保存编辑继续留在原工作区，不作为本次导出输入。
  exportTrigger.value = trigger
  exportOpen.value = true
}
async function goSaveVersion() {
  if (!canEditDocument.value || !can('deck.save')) return
  exportOpen.value = false
  await editor.focusSaveVersion()
}
let handledSaveRequest = 0
watch(
  () => [props.saveVersionRequest, snapshot.value] as const,
  ([request, current]) => {
    if (!request || !current || request === handledSaveRequest) return
    handledSaveRequest = request
    void goSaveVersion()
  }
)

const qualityCheckOpen = ref(false),
  qualityCheckTrigger = ref<HTMLElement | null>(null)
const qualityHeaderTitle = computed(() =>
  !snapshot.value?.deck.currentVersionId
    ? '请先在编辑器中保存历史版本'
    : editorUnsettled.value
      ? '正文尚有未确认编辑，请先完成保存'
      : '检查当前已保存版本，不修改正文'
)
function openQualityCheck(trigger: HTMLElement) {
  if (!canRunQuality.value || !snapshot.value?.deck.currentVersionId || editorUnsettled.value)
    return
  qualityCheckTrigger.value = trigger
  qualityCheckOpen.value = true
}

watch(canRead, (allowed) => {
  if (allowed) {
    // 缓存中的隐藏工作区等到激活再读；当前工作区恢复权限后立即取得新授权快照。
    if (active) {
      editorOpen.value = canEditDocument.value
      void refresh()
      if (acceptedTaskId.value) void taskFlow.poll()
    }
    return
  }
  sync.reset()
  editorInitialSnapshot.value = undefined
  editorOpen.value = false
  taskFlow.stop()
})
onMounted(() => {
  try {
    const saved = recovery.read()
    pending.value = saved.pending
    draft.value = saved.draft
    templateSelection.value = saved.templateSelection
    attachments.value = saved.attachments
    acceptedTaskId.value = saved.taskId
    if (saved.taskWorkspaceId !== undefined) taskWorkspaceId.value = saved.taskWorkspaceId
    pendingProposal.value = saved.pendingProposal
  } catch {
    // 读取会撤下失败说明，这条提醒放在不受读取影响的提示位，发送下一条消息时才撤下。
    notice.value =
      '本地恢复记录已损坏，上次未确认的消息和草稿可能没有恢复；再次发送前请先查看对话记录。'
  }
  // 任务核对由紧随其后的激活钩子发起：恢复记录与跨窗口发现共用同一入口，不能先显示未经能力核对的任务。
  void refresh()
})
onActivated(() => {
  active = true
  // 从目录重新进入缓存文稿时仍以编辑为主入口，不继承上次临时展开的对话视图。
  if (canRead.value && canEditDocument.value) editorOpen.value = true
  // 浏览器历史可能只重置父级状态，子组件值未变化时也需恢复壳层焦点边界。
  emit('editing', editorOpen.value)
  sync.resume()
  if (acceptedTaskId.value) void taskFlow.poll()
})
function stop() {
  editorOpen.value = false
  active = false
  sync.invalidate()
  taskFlow.stop()
}
onDeactivated(stop)
onBeforeUnmount(stop)
</script>
<style scoped>
.conversation-workspace:not(.editing) {
  /* 对话和上下文独立滚动，长会话中输入框和文稿操作始终可达。 */
  height: calc(100dvh - 56px);
  display: flex;
  flex-direction: column;
  padding-top: 24px;
  padding-bottom: 24px;
}
.conversation-workspace.editing {
  /* 编辑使用专用的全屏布局，避免工作台侧栏和页面留白挤占原生画布。 */
  position: fixed;
  inset: 0;
  z-index: 20;
  display: flex;
  flex-direction: column;
  padding: 0;
  background: #f4f6fb;
}
.editing > p {
  margin: 8px 24px;
}
.conversation-heading {
  flex-shrink: 0;
  align-items: center;
}
.conversation-heading h1 {
  /* 长文稿名保留两行，完整名称由标题提示和可访问文本承载，避免挤走会话。 */
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
}
.conversation-heading > div:first-child {
  flex: 1;
}
.conversation-heading > .row-actions {
  flex-shrink: 0;
  justify-content: flex-end;
}
.conversation-columns {
  display: grid;
  grid-template-columns: minmax(0, 1.3fr) minmax(360px, 1fr);
  gap: 24px;
  align-items: stretch;
  flex: 1;
  min-height: 0;
}
.conversation-columns.editor-open {
  /* 宽屏给对话和资料更多阅读空间，同时为原生画布保留主体区域。 */
  grid-template-columns: minmax(0, 1fr) clamp(360px, 24vw, 400px);
  grid-template-rows: 64px auto minmax(0, 1fr) 28px;
  gap: 0;
}
.conversation-columns.editor-open.side-panel-collapsed {
  grid-template-columns: minmax(0, 1fr) 0;
}
.conversation-panel {
  display: flex;
  flex-direction: column;
  min-height: 0;
  padding: 0;
  margin: 0;
  overflow: hidden;
}
.editor-open .conversation-panel {
  grid-column: 2;
  grid-row: 3;
  border: 0;
  border-left: 1px solid #dbe3f1;
  border-radius: 0;
}
.embedded-editor-panel {
  /* 编辑器的标题、功能区、画布和状态栏直接参与外层网格，这一层不生成盒子。 */
  display: contents;
}
.editor-side-content {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 16px;
}
.editor-side-content:has(#editor-object-tools) {
  padding: 0;
}
.editor-side-content :deep(.toolbar) {
  width: 100%;
  min-height: 100%;
  border-left: 0;
}
.editor-side-content :deep([aria-disabled='true']) {
  /* 原生工具迁出画布容器后仍需明确呈现云端保存门禁。 */
  opacity: 0.45;
  cursor: not-allowed;
}
</style>
