<template>
  <section
    class="conversation-workspace editing flex h-dvh w-full flex-col min-h-0 overflow-hidden bg-[var(--surface-canvas)]"
    aria-labelledby="editor-title"
  >
    <!-- 统一 48px 工作室顶栏：编辑器就绪后接管保存与放映控制，读取中或只读账号由兜底顶栏无缝占位 -->
    <div id="studio-topbar-host" class="shrink-0 min-w-0">
      <EditorHeader
        v-if="!editorHeaderReady"
        :model="fallbackHeading"
        :readonly-mode="true"
        :panel-open="agentPanelOpen"
        :stage-view="snapshot ? stageView : undefined"
        :slide-count="snapshot?.documentModel.slideOrder.length"
        :knowledge-count="snapshot?.sourcePolicy.policy.knowledgeBaseIds.length"
        :show-export-action="!!snapshot && canExport"
        @back="returnToLibrary"
        @toggle-panel="toggleAgentPanel"
        @export="openExport"
        @quality-check="openQualityCheck"
        @change-stage="setStageView($event)"
      />
    </div>

    <Alert v-if="error && !(editorOpen && !snapshot)" tone="error" class="mx-4 my-2 shrink-0">
      {{ error }}
    </Alert>
    <p
      v-if="notice"
      role="status"
      class="mx-4 my-1 shrink-0 text-xs font-medium text-[var(--status-success-fg)]"
    >
      {{ notice }}
    </p>

    <div v-if="!canRead" class="grid flex-1 place-items-center p-8 text-center" role="status">
      <div class="max-w-sm space-y-3 rounded-2xl border border-border bg-card p-6">
        <p class="text-sm text-muted-foreground">
          {{ translate('当前账号没有文稿会话读取权限。') }}
        </p>
        <Button variant="outline" size="sm" @click="returnToLibrary">
          {{ translate('返回工作台') }}
        </Button>
      </div>
    </div>

    <div
      v-else-if="editorOpen && !snapshot"
      class="conversation-columns editor-open side-panel-collapsed flex flex-1 min-h-0 flex-col"
    >
      <div class="editor-stage flex flex-1 min-h-0 flex-col">
        <EditorStartup
          :message="error"
          :failed="!!error"
          @close="closeWorkspace"
          @retry="retryWorkspace"
        />
      </div>
    </div>

    <div
      v-else-if="loading && !snapshot"
      class="grid flex-1 place-items-center p-8 text-center"
      role="status"
    >
      <div class="space-y-3">
        <div class="mx-auto h-1 w-10 rounded-full bg-[var(--status-brand-border)] animate-pulse" />
        <p class="text-sm text-muted-foreground">{{ translate('正在恢复文稿与会话…') }}</p>
      </div>
    </div>

    <div v-else-if="!snapshot" class="grid flex-1 place-items-center p-8 text-center">
      <div class="max-w-sm space-y-3 rounded-2xl border border-border bg-card p-6">
        <p class="text-sm text-foreground">{{ translate('文稿没有读取成功') }}</p>
        <p v-if="error" class="text-xs text-muted-foreground">{{ error }}</p>
        <div class="flex items-center justify-center gap-2">
          <Button variant="outline" size="sm" @click="retryWorkspace">
            {{ translate('重新读取') }}
          </Button>
          <Button variant="ghost" size="sm" @click="returnToLibrary">
            {{ translate('返回工作台') }}
          </Button>
        </div>
      </div>
    </div>

    <!-- 主工作区：左缩略图导航 + 中间多态编辑舞台 + 右侧独立 AI 创作助手 -->
    <div
      v-else
      :class="
        cn(
          'conversation-columns editor-open flex flex-1 min-h-0 flex-col',
          !agentPanelOpen && 'side-panel-collapsed'
        )
      "
    >
      <SplitterGroup direction="horizontal" class="flex-1 min-h-0 w-full">
        <!-- 左侧导航 + 中间主编辑舞台 -->
        <SplitterPanel :order="1" :min-size="45" class="editor-stage flex flex-col min-w-0 min-h-0">
          <!-- 舞台 1：幻灯片画布（可编辑账号保持单实例挂载，切换大纲/溯源不丢失画布状态） -->
          <div
            v-if="canEditDocument && editorOpen"
            v-show="stageView === 'canvas'"
            class="flex flex-1 min-w-0 min-h-0 flex-col"
          >
            <EditorWorkspace
              ref="editorWorkspace"
              :deck-id="deckId"
              :trigger="editorTrigger"
              :initial-snapshot="editorInitialSnapshot"
              :read-workspace="sync.readForEditor"
              :server-revision="snapshot.documentModel.contentRevision"
              :can-export="canExport"
              :deck-version-id="snapshot.deck.currentVersionId"
              :can-quality="canRunQuality"
              :panel-open="agentPanelOpen"
              :stage-view="stageView"
              :knowledge-count="snapshot.sourcePolicy.policy.knowledgeBaseIds.length"
              :template-disabled-reason="templateDisabledReason"
              @close="closeWorkspace"
              @changed="refreshAfterEdit"
              @unsettled="editorUnsettled = $event"
              @toggle-panel="toggleAgentPanel"
              @export="openExport"
              @quality-check="openQualityCheck"
              @change-stage="setStageView($event)"
              @change-template="openTemplatePicker"
              @header-ready="editorHeaderReady = $event"
              @image-tools="openImageTools"
            />
          </div>

          <!-- 只读账号或尚未开启画布时的幻灯片三栏审阅视图 -->
          <section
            v-else
            v-show="stageView === 'canvas'"
            class="flex flex-1 min-w-0 min-h-0 overflow-hidden bg-[var(--editor-stage)]"
            :aria-label="translate('页面概览')"
          >
            <aside
              class="flex w-[192px] shrink-0 flex-col min-h-0 border-r border-border bg-[var(--surface-panel)]"
            >
              <div
                class="flex h-10 shrink-0 items-center justify-between border-b border-border px-3"
              >
                <span class="text-xs font-semibold text-foreground">{{
                  translate('页面概览')
                }}</span>
                <span class="text-[11px] text-muted-foreground tabular-nums">
                  {{ snapshot.documentModel.slideOrder.length }}
                </span>
              </div>
              <div class="flex-1 min-h-0 overflow-y-auto p-2 space-y-1">
                <p
                  v-if="!snapshot.documentModel.slideOrder.length"
                  class="px-2 py-4 text-xs text-muted-foreground"
                >
                  {{ translate('正文尚无页面。') }}
                </p>
                <button
                  v-for="(id, idx) in snapshot.documentModel.slideOrder"
                  :key="id"
                  type="button"
                  :aria-pressed="readonlySlideIndex === idx"
                  :class="
                    cn(
                      'w-full rounded-lg border px-2.5 py-2 text-left text-xs transition-colors cursor-pointer',
                      readonlySlideIndex === idx
                        ? 'border-[var(--status-brand-border)] bg-[var(--status-brand-bg)] text-[var(--status-brand-fg)] font-semibold'
                        : 'border-border/80 bg-card text-foreground hover:bg-secondary'
                    )
                  "
                  @click="readonlySlideIndex = idx"
                >
                  {{ translate('summary.slide', { page: idx + 1 }) }}
                </button>
              </div>
            </aside>

            <div class="flex flex-1 min-w-0 min-h-0 flex-col">
              <div
                class="flex h-10 shrink-0 items-center justify-between border-b border-border bg-card px-4"
              >
                <span class="text-xs font-medium text-muted-foreground">
                  {{ translate('只读视图') }} ·
                  {{
                    translate('summary.pages', { count: snapshot.documentModel.slideOrder.length })
                  }}
                </span>
                <Button v-if="canEditDocument" size="xs" @click="openEditor($event)">
                  {{ translate('在线编辑') }}
                </Button>
              </div>
              <div class="grid flex-1 min-h-0 grid-rows-[minmax(0,1fr)] place-items-center p-8">
                <ReadonlySlide
                  v-if="readonlyCurrentSlideId && stageView === 'canvas' && active"
                  :key="readonlyCurrentSlideId"
                  :model="snapshot.documentModel"
                  :slide-id="readonlyCurrentSlideId"
                  :label="translate('summary.slide', { page: readonlySlideIndex + 1 })"
                />
                <p v-else-if="!readonlyCurrentSlideId" class="text-sm text-muted-foreground">
                  {{ translate('正文尚无页面。') }}
                </p>
              </div>
            </div>
          </section>

          <!-- 舞台 2：大纲与简报 -->
          <StudioBlueprintStage
            v-show="stageView === 'blueprint'"
            :deck-id="deckId"
            :snapshot="snapshot"
            :can-edit-document="canEditDocument"
            :sending-locked="sending || !!pending"
            :loading="loading"
            @refresh="refresh"
            @change-template="openTemplatePicker"
            @open-canvas="setStageView('canvas')"
            @select-slide="handleSelectSlide"
          />

          <!-- 舞台 3：溯源与引用 -->
          <StudioSourcesStage
            v-show="stageView === 'sources'"
            :deck-id="deckId"
            :snapshot="snapshot"
            :shown="stageView === 'sources'"
            :task-workspace-id="taskWorkspaceId"
            :loading="loading"
            :knowledge-picker-open="knowledgePickerOpen"
            :image-target="imageTarget"
            @refresh="refresh"
            @open-canvas="setStageView('canvas')"
            @select-slide="handleSelectSlide"
          />
        </SplitterPanel>

        <SplitterResizeHandle
          v-show="agentPanelOpen"
          class="relative w-px bg-border hover:bg-primary/60 active:bg-primary transition-colors cursor-col-resize shrink-0"
          :aria-label="translate('调整画布与协作区宽度')"
          @dragging="(dragging) => dragging && (sideManuallyResized = true)"
        >
          <span class="absolute inset-y-0 -inset-x-1.5 z-10 cursor-col-resize" aria-hidden="true" />
        </SplitterResizeHandle>

        <!-- 右侧独立 AI 创作助手（380px 默认宽度，支持拖拽调宽与折叠，不被对象属性面板抢占） -->
        <SplitterPanel
          v-show="agentPanelOpen"
          id="studio-side-panel"
          :data-state="agentPanelOpen ? 'open' : 'closed'"
          ref="copilotPanel"
          :order="2"
          size-unit="px"
          :default-size="defaultSideWidth"
          :min-size="320"
          :max-size="520"
          collapsible
          :collapsed-size="0"
          :style="
            !sideManuallyResized && agentPanelOpen
              ? {
                  flexGrow: 0,
                  flexShrink: 0,
                  flexBasis: `${defaultSideWidth}px`,
                  width: `${defaultSideWidth}px`,
                }
              : undefined
          "
          class="studio-side-surface @container/side flex flex-col min-h-0 bg-card border-l border-border/60"
        >
          <section
            class="conversation-panel flex flex-col flex-1 min-h-0 overflow-hidden bg-background"
            :aria-label="translate('对话记录')"
          >
            <!-- 右侧助手专属 40px 栏头：与左侧缩略图栏、中间功能区严格水平对齐 -->
            <header
              class="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-border bg-card px-3"
            >
              <div class="flex min-w-0 items-center gap-2">
                <span
                  class="inline-flex size-6 shrink-0 items-center justify-center rounded-md bg-[var(--status-brand-bg)] text-[var(--status-brand-fg)]"
                >
                  <Sparkles class="size-3.5" aria-hidden="true" />
                </span>
                <h2 class="m-0 truncate text-xs font-semibold text-foreground">
                  {{ translate('AI 创作助手') }}
                </h2>
              </div>

              <div class="flex shrink-0 items-center gap-1">
                <Button
                  variant="ghost"
                  size="icon-xs"
                  :disabled="loading"
                  :aria-label="translate('刷新会话')"
                  :title="translate('同步最新会话')"
                  @click="refresh"
                >
                  <RefreshCw class="size-3.5" aria-hidden="true" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  :aria-label="translate('收起侧面板')"
                  :title="translate('收起面板以扩大画布')"
                  @click="closeAgentPanel"
                >
                  <PanelRightClose class="size-3.5" aria-hidden="true" />
                </Button>
              </div>
            </header>

            <!-- 后台流式页面草稿与自动转换状态（激活时置顶展示） -->
            <div
              v-if="
                task?.capability === 'agent.execute' &&
                taskWorkspaceId !== undefined &&
                (task.progress.pageProgress || task.waitReason === 'frontend_conversion')
              "
              class="shrink-0 border-b border-border bg-secondary/50"
            >
              <PageDraftPanel
                :key="task.id"
                :deck-id="deckId"
                :task="task"
                :workspace-id="taskWorkspaceId ?? undefined"
              />
            </div>

            <ConversationStream
              ref="stream"
              :shown="agentPanelOpen"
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
                {{
                  translate(
                    '上次消息受理结果待确认。原消息和目标已保留，核对完成后才能发送新指令。'
                  )
                }}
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
                {{
                  translate('提案应用结果尚未确认，已保留原操作身份；核对完成后才能应用其他提案。')
                }}
              </Alert>
              <Alert v-if="editorUnsettled" tone="warning" live-role="status">
                {{ translate('画布尚有未确认编辑，请先保存正文，再确认应用提案。') }}
              </Alert>
            </ConversationStream>

            <ConversationComposer
              v-model:draft="draft"
              v-model:page-id="pageId"
              :current-page="currentPage"
              :page-number="pageId ? snapshot.documentModel.slideOrder.indexOf(pageId) + 1 : 0"
              :unsettled="editorUnsettled"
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
          </section>
        </SplitterPanel>
      </SplitterGroup>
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
import { translate } from './messages'

import {
  computed,
  defineAsyncComponent,
  onActivated,
  onBeforeUnmount,
  onDeactivated,
  onMounted,
  reactive,
  ref,
  watch,
} from 'vue'
import { PanelRightClose, RefreshCw, Sparkles } from '@lucide/vue'
import { SplitterGroup, SplitterPanel, SplitterResizeHandle } from 'reka-ui'
import { useSlidesStore } from '@/store'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import { cn } from '@/lib/utils'
import EditorHeader from '../editor/EditorHeader.vue'
import EditorStartup from '../editor/EditorStartup.vue'
import { loadEditorWorkspace } from '../editor/load-editor-workspace'
import { useSession } from '../identity/session'
import ConversationComposer from './ConversationComposer.vue'
import ConversationDecisions from './ConversationDecisions.vue'
import ConversationKnowledgePicker from './ConversationKnowledgePicker.vue'
import ConversationProposals from './ConversationProposals.vue'
import ConversationStream from './ConversationStream.vue'
import ReadonlySlide from './ReadonlySlide.vue'
import StudioBlueprintStage from './StudioBlueprintStage.vue'
import StudioSourcesStage from './StudioSourcesStage.vue'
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
const PageDraftPanel = defineAsyncComponent(() => import('./PageDraftPanel.vue'))
const ExportHistory = defineAsyncComponent(() => import('../exports/ExportHistory.vue'))
const QualityCheckDialog = defineAsyncComponent(() => import('./QualityCheckDialog.vue'))
const TemplateChangePicker = defineAsyncComponent(
  () => import('../templates/TemplateChangePicker.vue')
)

const props = defineProps<{ deckId: string; saveVersionRequest?: number }>(),
  emit = defineEmits<{ close: [] }>()
const session = useSession()
const can = (...actions: string[]) =>
  actions.every((action) => session.me?.personalActions.includes(action))
const canRead = computed(() => can('deck.read', 'authoring.read'))
const canEditDocument = computed(() => can('deck.read', 'deck.edit'))
const canWrite = computed(() => canRead.value && can('authoring.write', 'ai.use', 'task.read'))
const canExport = computed(() => can('deck.read', 'export.read'))
const canRunQuality = computed(() => can('deck.read', 'quality.run', 'quality.read'))
const canReadTasks = () => can('task.read')

const active = ref(true)
const isActive = () => active.value
const error = ref(''),
  notice = ref('')
const editorHeaderReady = ref(false)
const readonlySlideIndex = ref(0)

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
  editorUnsettled: () => editorUnsettled.value,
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
const { draft, pageId, attachments, templateSelection, pending, outgoing, sending } = sender
const { send, retry, answerDecision } = sender

const editorWorkspace = ref<InstanceType<typeof EditorWorkspace>>()
const editor = useEditorPanel({
  canRead: () => canRead.value,
  canEdit: () => canEditDocument.value,
  snapshot,
  notice,
  editor: () => editorWorkspace.value,
  onClose: () => emit('close'),
})
const {
  editorOpen,
  editorTrigger,
  editorUnsettled,
  editorInitialSnapshot,
  stageView,
  agentPanelOpen,
  canLocate,
  setStageView,
  closeAgentPanel,
  toggleAgentPanel,
  openEditor,
  requestLeave,
  requestLogout,
  closeWorkspace,
  returnToLibrary,
  selectSlide,
  locateFinding,
} = editor

const slides = useSlidesStore()
const currentPage = computed(() => {
  if (canEditDocument.value && editorOpen.value) {
    const id = slides.currentSlide?.id
    return id && snapshot.value?.documentModel.slideOrder.includes(id) ? id : undefined
  }
  return snapshot.value?.documentModel.slideOrder[readonlySlideIndex.value]
})

const readonlyCurrentSlideId = computed(
  () => snapshot.value?.documentModel.slideOrder[readonlySlideIndex.value]
)
watch(
  () => snapshot.value?.documentModel.slideOrder.length ?? 0,
  (count) => {
    readonlySlideIndex.value = Math.min(readonlySlideIndex.value, Math.max(0, count - 1))
  }
)

function handleSelectSlide(slideId: string) {
  if (canEditDocument.value) {
    void selectSlide(slideId)
    return
  }
  const idx = snapshot.value?.documentModel.slideOrder.indexOf(slideId) ?? -1
  if (idx >= 0) readonlySlideIndex.value = idx
  setStageView('canvas')
}

const viewportWidth = ref(typeof window === 'undefined' ? 1440 : window.innerWidth)
const defaultSideWidth = computed(() => Math.max(368, Math.min(viewportWidth.value * 0.25, 416)))
const sideManuallyResized = ref(false)
function syncViewportWidth() {
  viewportWidth.value = window.innerWidth
}
const copilotPanel = ref<InstanceType<typeof SplitterPanel> | null>(null)
watch(agentPanelOpen, (open) => {
  if (open) copilotPanel.value?.expand()
  else copilotPanel.value?.collapse()
})
watch([defaultSideWidth, agentPanelOpen], ([width, open]) => {
  if (open && !sideManuallyResized.value) copilotPanel.value?.resize(width)
})

defineExpose({ requestLeave, requestLogout, openEditor })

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
    pageId: pageId.value,
    attachments: attachments.value,
    pendingProposal: pendingProposal.value,
    templateSelection: templateSelection.value,
  })
}

const deckTitle = computed(
  () =>
    snapshot.value?.deck.title ??
    (!canRead.value
      ? translate('文稿会话')
      : error.value && !loading.value
        ? translate('文稿没有读取成功')
        : translate('读取文稿…'))
)
watch(
  () => snapshot.value?.deck.title,
  (title) => {
    if (title) document.title = translate('{value1} - 页序', { value1: title })
  }
)

const qualityHeaderTitle = computed(() =>
  !snapshot.value?.deck.currentVersionId
    ? translate('请先在编辑器中保存历史版本')
    : editorUnsettled.value
      ? translate('正文尚有未确认编辑，请先完成保存')
      : ''
)

const fallbackHeading = reactive({
  title: deckTitle,
  status: computed(() =>
    !canRead.value
      ? translate('文稿会话')
      : loading.value && !snapshot.value
        ? translate('读取文稿…')
        : translate('只读视图')
  ),
  pending: false,
  versionPending: false,
  backReason: '',
  saveReason: translate('只读视图'),
  versionReason: translate('只读视图'),
  playReason: translate('只读视图'),
  exportReason: computed(() => (!canExport.value ? translate('只读视图') : '')),
  quality: computed(() => {
    if (!snapshot.value || !canRunQuality.value) return null
    return { reason: qualityHeaderTitle.value }
  }),
})

const templateDisabledReason = computed(() => {
  if (!canEditDocument.value) return translate('只读视图')
  if (sending.value || pending.value) return translate('正在发送…')
  if (snapshot.value?.writeControl.mode !== 'editable') return translate('生成期间只读')
  return ''
})

const contextTab = ref('sources')
const { imageTarget, openImageTools } = useImageTools(contextTab, () => setStageView('sources'))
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
  if (!agentPanelOpen.value) toggleAgentPanel()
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
function openQualityCheck(trigger: HTMLElement) {
  if (!canRunQuality.value || !snapshot.value?.deck.currentVersionId || editorUnsettled.value)
    return
  qualityCheckTrigger.value = trigger
  qualityCheckOpen.value = true
}

watch(canRead, (allowed) => {
  if (allowed) {
    if (active.value) {
      editorOpen.value = canEditDocument.value
      void refresh()
      if (acceptedTaskId.value) void taskFlow.poll()
    }
    return
  }
  sync.reset()
  editorInitialSnapshot.value = undefined
  editorOpen.value = false
  editorHeaderReady.value = false
  taskFlow.stop()
})

onMounted(() => {
  syncViewportWidth()
  window.addEventListener('resize', syncViewportWidth)
  try {
    const saved = recovery.read()
    pending.value = saved.pending
    pageId.value = saved.pending?.body.target.pageIds?.[0] ?? saved.pageId
    draft.value = saved.draft
    templateSelection.value = saved.templateSelection
    attachments.value = saved.attachments
    acceptedTaskId.value = saved.taskId
    if (saved.taskWorkspaceId !== undefined) taskWorkspaceId.value = saved.taskWorkspaceId
    pendingProposal.value = saved.pendingProposal
  } catch {
    notice.value = translate(
      '本地恢复记录已损坏，上次未确认的消息和草稿可能没有恢复；再次发送前请先查看对话记录。'
    )
  }
  void refresh()
})

onActivated(() => {
  active.value = true
  syncViewportWidth()
  window.addEventListener('resize', syncViewportWidth)
  if (canRead.value && canEditDocument.value) editorOpen.value = true
  sync.resume()
  if (acceptedTaskId.value) void taskFlow.poll()
})

function stop() {
  window.removeEventListener('resize', syncViewportWidth)
  editorOpen.value = false
  editorHeaderReady.value = false
  active.value = false
  sync.invalidate()
  taskFlow.stop()
}
onDeactivated(stop)
onBeforeUnmount(stop)
</script>
