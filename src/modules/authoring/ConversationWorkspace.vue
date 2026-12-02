<template>
  <section
    :class="
      cn(
        'conversation-workspace flex flex-col min-h-0',
        editorOpen
          ? 'editing fixed inset-0 z-20 bg-secondary'
          : 'mx-auto w-full max-w-[1680px] px-[var(--workspace-gutter)] py-5 h-[calc(100dvh-54px)] gap-4'
      )
    "
    :aria-labelledby="editorOpen ? 'editor-title' : 'conversation-title'"
  >
    <header
      v-show="!editorOpen"
      class="conversation-heading flex shrink-0 items-center justify-between gap-4"
    >
      <div class="min-w-0 flex-1">
        <h1
          id="conversation-title"
          :title="snapshot?.deck.title"
          class="text-xl font-semibold tracking-tight text-foreground line-clamp-2"
        >
          {{ deckTitle }}
        </h1>
        <p class="mt-0.5 text-xs text-muted-foreground">与 AI 梳理内容，在画布工作室打磨每一页。</p>
      </div>
      <div class="flex shrink-0 items-center gap-2">
        <Button
          v-if="snapshot && canEditDocument"
          ref="editorButton"
          :disabled="editorOpen"
          @click="openEditor"
        >
          在线编辑
        </Button>
        <Button
          v-if="snapshot && !canEditDocument && canRunQuality"
          variant="outline"
          :disabled="!snapshot.deck.currentVersionId || editorUnsettled || loading"
          :title="qualityHeaderTitle"
          @click="openQualityCheck($event.currentTarget as HTMLElement)"
        >
          内容检查
        </Button>
        <Button
          v-if="snapshot && canExport"
          variant="outline"
          @click="openExport($event.currentTarget as HTMLElement)"
        >
          导出 PPTX
        </Button>
        <Button variant="outline" @click="returnToLibrary">返回工作台</Button>
      </div>
    </header>

    <Alert
      v-if="error && !(editorOpen && !snapshot)"
      tone="error"
      :class="editorOpen && 'mx-6 my-2'"
    >
      {{ error }}
    </Alert>
    <p
      v-if="notice"
      role="status"
      class="text-sm text-emerald-700"
      :class="editorOpen && 'mx-6 my-1'"
    >
      {{ notice }}
    </p>

    <p v-if="!canRead" role="status" class="text-sm text-muted-foreground">
      当前账号没有文稿会话读取权限。
    </p>

    <div
      v-else-if="editorOpen && !snapshot"
      class="conversation-columns editor-open side-panel-collapsed flex-1 flex flex-col min-h-0"
    >
      <div class="editor-stage flex-1 flex flex-col min-h-0">
        <EditorStartup
          :message="error || '正在读取文稿…'"
          :failed="!!error"
          @close="closeWorkspace"
          @retry="retryWorkspace"
        />
      </div>
    </div>

    <p v-else-if="loading && !snapshot" role="status" class="text-sm text-muted-foreground">
      正在恢复文稿与会话…
    </p>

    <div
      v-else-if="snapshot"
      :class="
        cn(
          'conversation-columns flex-1 min-h-0',
          editorOpen
            ? 'editor-open flex flex-col'
            : 'grid grid-cols-1 lg:grid-cols-[minmax(0,1.25fr)_minmax(360px,1fr)] gap-6 items-stretch',
          editorOpen && !sidePanelOpen && 'side-panel-collapsed'
        )
      "
    >
      <div v-if="editorOpen" id="editor-top-host" class="editor-top-host shrink-0 min-w-0" />

      <SplitterGroup v-if="editorOpen" direction="horizontal" class="flex-1 min-h-0 w-full">
        <SplitterPanel :order="1" :min-size="45" class="editor-stage flex flex-col min-w-0 min-h-0">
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
        </SplitterPanel>

        <SplitterResizeHandle
          v-show="sidePanelOpen"
          class="relative w-px bg-border hover:bg-indigo-400 active:bg-indigo-500 transition-colors cursor-col-resize shrink-0"
          aria-label="调整画布与协作区宽度"
          @dragging="(dragging) => dragging && (sideManuallyResized = true)"
        >
          <span class="absolute inset-y-0 -inset-x-1.5 z-10 cursor-col-resize" aria-hidden="true" />
        </SplitterResizeHandle>

        <SplitterPanel
          v-show="sidePanelOpen"
          ref="copilotPanel"
          :order="2"
          size-unit="px"
          :default-size="defaultSideWidth"
          :min-size="320"
          :max-size="540"
          collapsible
          :collapsed-size="0"
          :style="
            !sideManuallyResized && sidePanelOpen
              ? {
                  flexGrow: 0,
                  flexShrink: 0,
                  flexBasis: `${defaultSideWidth}px`,
                  width: `${defaultSideWidth}px`,
                }
              : undefined
          "
          class="flex flex-col min-h-0 bg-card"
        >
          <section
            class="conversation-panel flex flex-col flex-1 min-h-0 overflow-hidden bg-card"
            aria-label="对话记录"
          >
            <ConversationSideTabs
              v-model="sideTab"
              @expand="requestLeave"
              @collapse="closeSidePanel"
            />
            <div v-show="assistantShown" id="studio-brief-host" class="shrink-0" />
            <ConversationStream
              ref="stream"
              :shown="assistantShown"
              :editing="true"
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
              <Alert v-if="pending" tone="info" live-role="status">
                上次消息受理结果待确认。原消息和目标已保留，核对完成后才能发送新指令。
              </Alert>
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
              <Alert v-if="pendingProposal" tone="info" live-role="status">
                提案应用结果尚未确认，已保留原操作身份；核对完成后才能应用其他提案。
              </Alert>
              <Alert v-if="editorUnsettled" tone="warning" live-role="status">
                画布尚有未确认编辑，请先保存正文，再确认应用提案。
              </Alert>
            </ConversationStream>
            <ConversationComposer
              v-show="assistantShown"
              v-model:draft="draft"
              v-model:attachments="attachments"
              :compact="true"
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
              v-show="sideTab === '对象'"
              class="editor-side-content flex-1 min-h-0 overflow-y-auto bg-card"
              id="side-panel-对象"
              role="tabpanel"
              aria-labelledby="side-tab-对象"
              aria-label="对象属性"
            >
              <div id="editor-object-tools" class="[&>.toolbar]:w-full [&>.toolbar]:border-l-0" />
              <p
                v-if="snapshot.writeControl.mode !== 'editable'"
                role="status"
                class="p-4 text-xs text-muted-foreground"
              >
                生成期间对象属性只读。
              </p>
            </section>
            <section
              v-show="sideTab === '资料'"
              class="editor-side-content flex-1 min-h-0 overflow-y-auto p-4 bg-card"
              id="side-panel-资料"
              role="tabpanel"
              aria-labelledby="side-tab-资料"
              aria-label="简报、大纲与来源设置"
            >
              <div id="editor-document-tools" />
            </section>
          </section>
        </SplitterPanel>
      </SplitterGroup>

      <template v-else>
        <Card
          as="section"
          class="conversation-panel flex flex-col min-h-0 overflow-hidden"
          aria-label="对话记录"
        >
          <ConversationStream
            ref="stream"
            :shown="assistantShown"
            :editing="false"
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
            <Alert v-if="pending" tone="info" live-role="status">
              上次消息受理结果待确认。原消息和目标已保留，核对完成后才能发送新指令。
            </Alert>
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
            <Alert v-if="pendingProposal" tone="info" live-role="status">
              提案应用结果尚未确认，已保留原操作身份；核对完成后才能应用其他提案。
            </Alert>
          </ConversationStream>
          <ConversationComposer
            v-model:draft="draft"
            v-model:attachments="attachments"
            :compact="false"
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
        </Card>
      </template>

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

    <div v-else class="flex items-center gap-2">
      <!-- 没有编辑入口的账号读取失败时停在会话页，重试入口不能只放在编辑器启动画面里。 -->
      <Button variant="outline" @click="retryWorkspace">重新读取</Button>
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
  type ComponentPublicInstance,
} from 'vue'
import { SplitterGroup, SplitterPanel, SplitterResizeHandle } from 'reka-ui'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import { cn } from '@/lib/utils'
import EditorStartup from '../editor/EditorStartup.vue'
import { loadEditorWorkspace } from '../editor/load-editor-workspace'
import { useSession } from '../identity/session'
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
const editorButton = ref<ComponentPublicInstance | null>(null)
watch(
  editorButton,
  (button) => {
    editorTrigger.value = (button?.$el as HTMLElement | null) ?? null
  },
  { immediate: true }
)

const viewportWidth = ref(typeof window === 'undefined' ? 1440 : window.innerWidth)
const defaultSideWidth = computed(() => Math.max(360, Math.min(viewportWidth.value * 0.24, 400)))
const sideManuallyResized = ref(false)
function syncViewportWidth() {
  viewportWidth.value = window.innerWidth
}
const copilotPanel = ref<InstanceType<typeof SplitterPanel> | null>(null)
watch(sidePanelOpen, (open) => {
  if (open) copilotPanel.value?.expand()
  else copilotPanel.value?.collapse()
})
watch([defaultSideWidth, sidePanelOpen, editorOpen], ([width, open, editing]) => {
  if (editing && open && !sideManuallyResized.value) copilotPanel.value?.resize(width)
})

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
  syncViewportWidth()
  window.addEventListener('resize', syncViewportWidth)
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
    notice.value =
      '本地恢复记录已损坏，上次未确认的消息和草稿可能没有恢复；再次发送前请先查看对话记录。'
  }
  void refresh()
})
onActivated(() => {
  active = true
  syncViewportWidth()
  window.addEventListener('resize', syncViewportWidth)
  if (canRead.value && canEditDocument.value) editorOpen.value = true
  emit('editing', editorOpen.value)
  sync.resume()
  if (acceptedTaskId.value) void taskFlow.poll()
})
function stop() {
  window.removeEventListener('resize', syncViewportWidth)
  editorOpen.value = false
  active = false
  sync.invalidate()
  taskFlow.stop()
}
onDeactivated(stop)
onBeforeUnmount(stop)
</script>
<style scoped>
.editor-side-content :deep([aria-disabled='true']) {
  opacity: 0.45;
  cursor: not-allowed;
}
</style>
