<template>
  <div class="flex h-dvh w-full flex-col overflow-hidden bg-background">
    <EditorHeader
      v-show="!expandedChat"
      :key="store.state.deckId ?? 'local'"
      :is-en="isEn"
      :active-title="activeTitle"
      :content-revision="contentRevision"
      :ready="!!pptistDoc"
      :syncing-canvas="syncingCanvas"
      :importing-cloud="importingCloud"
      :replacing-canvas="replacingCanvas"
      :exporting="exporting"
      :export-permission="exportPermission"
      :local-import-error="localImportError"
      :status-banner="statusBanner"
      :active-agent-task="activeAgentTask"
      :generating="generating"
      :copilot-open="copilotOpen"
      :right-mode="rightMode"
      @back="handleBackHome"
      @rename="commitTitle"
      @open-conversation="openConversationTab"
      @save-imported="saveImportedPptxToCloud"
      @export-pptx="triggerPptxExport"
      @toggle-mode="toggleRightMode"
    />

    <div
      v-if="actionError"
      class="flex items-center justify-between gap-3 bg-card px-4 py-2 text-sm text-destructive"
      :inert="screening || undefined"
    >
      <span role="alert" class="break-all">{{ actionError }}</span>
      <Button size="xs" variant="ghost" @click="actionError = ''">{{
        isEn ? 'Dismiss' : '关闭'
      }}</Button>
    </div>

    <div class="relative flex min-h-0 flex-1 overflow-hidden">
      <!-- 保持画布挂载和可测量，收起时仍能在原文稿中完成候选页转换。 -->
      <div
        class="min-w-0 flex-1 overflow-hidden"
        :class="expandedChat ? 'invisible absolute inset-0' : 'relative'"
        :inert="expandedChat || undefined"
      >
        <div
          v-if="loadingWorkspace"
          class="stage-dot-grid flex h-full flex-col items-center justify-center gap-2.5 text-[13px] text-muted-foreground"
        >
          <RefreshCw class="size-5 animate-spin text-blue-600 dark:text-blue-400" />
          <span>{{ isEn ? 'Loading presentation canvas…' : '正在加载 16:9 演示画布…' }}</span>
        </div>
        <div
          v-else-if="loadError"
          class="flex h-full flex-col items-center justify-center gap-3 px-6"
        >
          <h2 class="text-base font-semibold">
            {{ isEn ? 'Could not open presentation' : '文稿加载失败' }}
          </h2>
          <p role="alert" class="max-w-xl break-all text-sm text-muted-foreground">
            {{ loadError }}
          </p>
          <Button size="sm" @click="hydrateEditor()">{{ isEn ? 'Retry' : '重新加载' }}</Button>
        </div>
        <PptistWorkbench
          v-else-if="pptistDoc"
          ref="workbenchRef"
          :key="canvasEpoch"
          :document="pptistDoc"
          :initial-slide-id="initialSlideId"
          :disabled="expandedChat || importingCloud || replacingCanvas || isCanvasReadOnly"
          :local="!!store.state.localDeck"
          toolbar-target="#studio-pptist-inspector"
          @save="
            store.state.localDeck ? persistLocalEdits() : saveCloudVersion(drawerTab === 'versions')
          "
          @dirty="markCanvasDirty()"
          @changed="handleCanvasChanged()"
          @unsupported="flashBanner($event)"
        />
      </div>

      <aside
        v-show="copilotOpen && !!pptistDoc"
        class="flex min-w-0 shrink-0 flex-col bg-card"
        :class="expandedChat ? 'w-full' : 'w-[clamp(400px,32vw,560px)] border-l border-border'"
        :aria-label="isEn ? 'Editing side panel' : '编辑侧栏'"
        :inert="screening || undefined"
      >
        <div v-if="!expandedChat" class="border-b border-border px-3 pt-3 pb-2 space-y-2">
          <div class="flex items-center justify-between gap-2">
            <div class="mr-auto px-1 text-[12.5px] font-semibold text-foreground">
              {{
                rightMode === 'ai'
                  ? isEn
                    ? 'AI Studio'
                    : 'AI 协作台'
                  : isEn
                    ? 'Design'
                    : '版式与元素'
              }}
            </div>
            <button
              v-if="canFind"
              type="button"
              class="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              aria-keyshortcuts="Control+Shift+F"
              :aria-label="isEn ? 'Find in chat' : '在对话中查找'"
              :title="isEn ? 'Find in chat (Ctrl+Shift+F)' : '在对话中查找（Ctrl+Shift+F）'"
              @click="conversation?.find()"
            >
              <Search class="size-4" aria-hidden="true" />
            </button>
            <button
              v-if="store.state.deckId && rightMode === 'ai' && drawerTab === 'copilot'"
              type="button"
              class="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground"
              @click="expandConversation"
            >
              <Maximize2 class="size-3.5" />{{ isEn ? 'Expand chat' : '展开对话' }}
            </button>
            <button
              type="button"
              :aria-label="isEn ? 'Close AI Studio' : '收起协作面板'"
              class="inline-flex size-6.5 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              @click="copilotOpen = false"
            >
              <X class="size-3.5" />
            </button>
          </div>

          <div
            v-if="rightMode === 'ai'"
            class="grid grid-cols-4 gap-1 rounded-lg bg-secondary/70 p-1"
          >
            <button
              v-for="tab in studioTabs"
              :key="tab.key"
              type="button"
              :class="[
                'h-8 cursor-pointer rounded-md text-[13px] font-medium transition-colors',
                drawerTab === tab.key
                  ? 'bg-card text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground',
              ]"
              :aria-pressed="drawerTab === tab.key"
              @click="switchDrawerTab(tab.key)"
            >
              {{ tab.label }}
            </button>
          </div>

          <div
            v-if="
              activeAgentTask &&
              !isTaskFinished(activeAgentTask) &&
              (rightMode !== 'ai' || drawerTab !== 'copilot')
            "
            role="group"
            :aria-label="
              generating
                ? isEn
                  ? 'Presentation generation status'
                  : 'PPT 生成任务状态'
                : isEn
                  ? 'Assistant status'
                  : '助手任务状态'
            "
            class="flex items-center gap-2 rounded-lg bg-secondary/55 px-2.5 py-2"
          >
            <RefreshCw
              class="size-3.5 shrink-0 text-blue-700 motion-safe:animate-spin dark:text-blue-300"
              aria-hidden="true"
            />
            <div class="min-w-0 flex-1">
              <p class="truncate text-xs font-medium text-foreground">
                {{ authoringTaskStatus(activeAgentTask, isEn) }}
              </p>
              <p
                v-if="activeAgentTask.progress.pageProgress?.plannedPages"
                class="mt-0.5 text-[11px] text-muted-foreground"
              >
                {{
                  isEn
                    ? `${activeAgentTask.progress.pageProgress.adoptedPages}/${activeAgentTask.progress.pageProgress.plannedPages} slides added`
                    : `已写入 ${activeAgentTask.progress.pageProgress.adoptedPages}/${activeAgentTask.progress.pageProgress.plannedPages} 页`
                }}
              </p>
              <progress
                v-else-if="
                  activeAgentTask.progress.totalUnits && activeAgentTask.progress.totalUnits > 1
                "
                class="mt-1 block h-1 w-full accent-blue-700"
                :max="activeAgentTask.progress.totalUnits"
                :value="
                  Math.min(
                    activeAgentTask.progress.completedUnits,
                    activeAgentTask.progress.totalUnits
                  )
                "
                :aria-label="isEn ? 'Task progress' : '任务阶段进度'"
              ></progress>
            </div>
            <button
              type="button"
              class="min-h-7 shrink-0 cursor-pointer rounded-md px-2 text-xs font-medium text-muted-foreground hover:bg-card hover:text-foreground"
              @click="openConversationTab()"
            >
              {{ isEn ? 'Open chat' : '查看对话' }}
            </button>
            <button
              v-if="activeAgentTask.allowedActions.includes('pause')"
              type="button"
              :disabled="controlling"
              class="min-h-7 shrink-0 cursor-pointer rounded-md px-2 text-xs text-muted-foreground hover:bg-card hover:text-foreground disabled:cursor-wait"
              @click="controlTask('pause')"
            >
              {{ isEn ? 'Pause' : '暂停' }}
            </button>
            <button
              v-if="activeAgentTask.allowedActions.includes('resume')"
              type="button"
              :disabled="controlling"
              class="min-h-7 shrink-0 cursor-pointer rounded-md px-2 text-xs text-muted-foreground hover:bg-card hover:text-foreground disabled:cursor-wait"
              @click="controlTask('resume')"
            >
              {{ isEn ? 'Continue' : '继续' }}
            </button>
            <button
              v-if="activeAgentTask.allowedActions.includes('cancel')"
              type="button"
              :disabled="controlling"
              :title="
                !generating
                  ? undefined
                  : isEn
                    ? 'Slides already added to the canvas will be kept.'
                    : '停止后已写入画布的页面会保留。'
              "
              class="min-h-7 shrink-0 cursor-pointer rounded-md px-2 text-xs text-muted-foreground hover:bg-card hover:text-foreground disabled:cursor-wait"
              @click="controlTask('cancel')"
            >
              {{ generating ? (isEn ? 'Stop generation' : '停止生成') : isEn ? 'Stop' : '停止' }}
            </button>
          </div>
        </div>

        <div
          id="studio-pptist-inspector"
          v-show="rightMode === 'design'"
          class="cloud-pptist flex min-h-0 flex-1 flex-col overflow-hidden"
        />

        <div v-show="rightMode === 'ai'" class="flex min-h-0 flex-1 flex-col">
          <Alert
            v-if="drawerError && drawerTab !== 'copilot'"
            tone="error"
            class="mx-3 mt-2.5 mb-0"
            >{{ drawerError }}</Alert
          >
          <Alert v-else-if="conversationError" tone="error" class="mx-3 mt-2.5 mb-0">{{
            conversationError
          }}</Alert>

          <div
            v-if="store.state.localDeck"
            class="mx-3 mt-2.5 rounded-xl border border-blue-600/25 bg-blue-50/60 px-3 py-2 text-[11.5px] text-blue-900 dark:bg-blue-950/30 dark:text-blue-200"
          >
            {{
              session.me
                ? isEn
                  ? 'Local PPTX ready — sending any AI instruction automatically syncs slides to your cloud deck.'
                  : '首次发消息时，这份本地文稿会保存到云端。'
                : isEn
                  ? 'Sign in to enable AI slide editing & grounding on this imported PPTX.'
                  : '登录后就能和助手讨论这份文稿。'
            }}
          </div>

          <ChatFrame
            ref="chatFrame"
            v-show="drawerTab === 'copilot'"
            :embedded="!expandedChat"
            :deck-title="activeTitle"
            :can-find="canFind"
            @find="conversation?.find()"
            :project="store.state.chatId ? store.state.projectId : null"
            @memory="conversation?.memory()"
            @new-chat="store.openChat(null, $event)"
            @changed="store.state.projectId = $event.projectId"
          >
            <template #actions>
              <Button size="sm" variant="outline" class="shrink-0 rounded-full" @click="showCanvas">
                <Presentation class="size-4" />{{ isEn ? 'Open canvas' : '打开画布' }}
              </Button>
            </template>
            <AgentConversation
              ref="conversation"
              :expanded="expandedChat"
              v-show="drawerTab === 'copilot'"
              v-model:draft="chatDraft"
              v-model:options="agentOptions"
              v-model:files="chatFiles"
              :target="store.state.deckId ? { deckId: store.state.deckId } : {}"
              v-model:scope="targetScope"
              v-model:full-access="fullAccess"
              :visible="conversationVisible"
              :messages="displayedMessages"
              :location="canFind && !loadingWorkspace ? store.searchLocation.value : undefined"
              @located="store.state.chatSearch = null"
              :earlier="earlier"
              :decisions="pendingDecisions"
              :task="activeAgentTask"
              :replies="replyTasks"
              :awaiting-snapshot="awaitingReply"
              :interrupted="interruptedTasks"
              :offline="chatOffline"
              :stopped-reply="lastStoppedReply"
              :follow-up="followUp"
              :sending="sending"
              :outgoing="outgoing || pendingMessage?.body.text || ''"
              :pending="!!pendingMessage"
              :failed-draft="failedDrafts[0]"
              :controlling="controllingTasks"
              :disabled="loadingWorkspace || importingCloud || replacingCanvas"
              :page="slidesStore.slideIndex + 1"
              :slide-id="slidesStore.slides[slidesStore.slideIndex]?.id"
              @send="sendCopilotMessage"
              @branch="
                (question, text) => sendCopilotMessage(undefined, { retry: { ...question, text } })
              "
              @send-next="sendCopilotMessage(undefined, { afterMessageId: $event })"
              @resume="sendCopilotMessage(undefined, { continuation: $event })"
              @retry="retryMessage"
              @restore-draft="restoreFailedDraft"
              @control="controlTrackedTask"
            >
              <div id="conversation-draft-preview" />
              <template #artifact="{ message }">
                <EditProposals
                  v-if="message.proposal"
                  :prop="message.proposal"
                  v-bind="proposalActions"
                />
                <PresentationPreview
                  v-if="expandedChat && message.id === presentationReplyId"
                  :key="message.id"
                  :slides="slidesStore.slides"
                  :title="activeTitle"
                  :is-en="isEn"
                  @open="openPreviewSlide"
                />
              </template>
              <EditProposals
                v-for="item in earlierProposals"
                :key="item.id"
                :prop="item"
                v-bind="proposalActions"
              />
              <div
                v-if="drawerError && drawerTab === 'copilot'"
                role="alert"
                class="my-2 flex items-center gap-3 rounded-xl bg-secondary/70 px-3 py-2.5 text-sm leading-6"
              >
                <span class="min-w-0 flex-1 [overflow-wrap:anywhere]">{{ drawerError }}</span>
                <Button
                  v-if="failedQuestion && !sending && !pendingMessage"
                  size="xs"
                  variant="outline"
                  class="shrink-0"
                  @click="resumeFailedTurn"
                  >{{ isEn ? 'Try again' : '重试' }}</Button
                >
                <Button
                  size="xs"
                  variant="ghost"
                  :aria-label="isEn ? 'Dismiss' : '关闭提示'"
                  @click="drawerError = ''"
                  ><X class="size-4"
                /></Button>
              </div>
            </AgentConversation>
          </ChatFrame>
          <SlideEditorSideTabs
            v-if="drawerTab !== 'copilot'"
            :key="drawerTab"
            :tab="drawerTab"
            :is-en="isEn"
            :importing-cloud="importingCloud || replacingCanvas"
            :saving-brief="savingBrief"
            :brief-draft="briefDraft"
            :outline-pages="outlinePages"
            :saving-outline="savingOutline"
            :latest-check="latestCheck"
            :running-check="runningCheck"
            :findings="findings"
            :citations="citations"
            :versions="versions"
            :saving-version="savingVersion"
            :restoring-id="restoringId"
            @save-brief="saveBrief()"
            @update-brief="Object.assign(briefDraft, $event)"
            @add-outline-page="addOutlinePage()"
            @remove-outline-page="outlinePages.splice($event, 1)"
            @update-outline-page="
              outlinePages[$event.index] && Object.assign(outlinePages[$event.index]!, $event.patch)
            "
            @save-outline="saveOutline()"
            @run-quality-check="runQualityCheck()"
            @refresh-review="loadReviewData()"
            @save-version="saveCloudVersion(drawerTab === 'versions')"
            @restore-version="restoreVersion($event)"
          />
        </div>
      </aside>
      <!-- 隐藏的抽屉没有布局宽度。把同一预览移动到屏幕外，切换标签仍能完成原生页转换。 -->
      <div
        id="background-draft-preview"
        class="pointer-events-none fixed top-0 -left-[2000px] w-[440px]"
        aria-hidden="true"
        inert
      />
      <Teleport
        v-if="activeAgentTask && handoffReady && store.state.deckId"
        :to="conversationVisible ? '#conversation-draft-preview' : '#background-draft-preview'"
        defer
      >
        <PageDraftHandoff
          :deck-id="store.state.deckId"
          :task="activeAgentTask"
          :workspace-id="activeWorkspaceId ?? undefined"
          @adopted="onDraftAdopted()"
          @error="drawerError = $event"
        />
      </Teleport>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { AgentAnswer } from '@/modules/authoring/decision-input'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { Maximize2, Presentation, RefreshCw, Search, X } from '@lucide/vue'
import type { Deck, Message, Task, WorkspaceSnapshot } from '@aippt/protocol/types'
import { originalFiles } from '@/modules/conversations/options'
import { createMessage, useMessageSending } from '@/modules/authoring/use-message-sending'
import { useConversationNotices } from '@/modules/conversations/use-conversation-notices'
import {
  conversationRecovery,
  type ConversationRecovery,
} from '@/modules/authoring/conversation-recovery'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import useExport from '@/hooks/useExport'
import { useProposalApplication } from '@/modules/authoring/use-proposal-application'
import { readEditorRecovery } from '@/modules/editor/editor-recovery'
import { createEditorRecovery } from '@/modules/editor/save-queue'
import { CloudCanvasSession } from './cloud-canvas-session'
import { exportCreateActions } from '@/modules/exports/export-state'
import { publishBrowserExport } from '@/modules/exports/use-browser-export'
import { useConversationTask } from '@/modules/authoring/use-conversation-task'
import {
  readWorkspaceSnapshot,
  useConversationHistory,
} from '@/modules/authoring/use-workspace-sync'
import { isTaskFinished } from '@/modules/authoring/task-state'
import { authoringTaskStatus } from '@/modules/authoring/authoring-wait'
import { isGenerationTask } from '@/modules/authoring/agent-task-completion'
import { loadDocumentResources } from '@/modules/editor/document-resources'
import { toPptistDocument, type PptistDocument } from '@/modules/editor/pptist-adapter'
import { saveLocalCanvas } from '@/modules/exports/local-canvas'
import { blankLocalPptistDocument } from '@/modules/exports/local-document'
import { useLocale } from '@/modules/i18n'
import { useSession } from '@/modules/identity/session'
import { api, isAccessDenied } from '@/modules/shared/api'
import { pollWhile } from '@/modules/shared/wait-until'
import { useWorkspaceScope } from '@/modules/shell/workspace-scope'
import PptistWorkbench from '@/PptistWorkbench.vue'
import { useSlidesStore, useScreenStore } from '@/store'
import EditProposals from './EditProposals.vue'
import AgentConversation from '../conversations/AgentConversation.vue'
import ChatFrame from '../conversations/ChatFrame.vue'
import { usePresentationPreview } from './use-presentation-preview'
import PresentationPreview from './PresentationPreview.vue'
import { useEditorComposer } from './use-editor-composer'
import EditorHeader from './EditorHeader.vue'
import { useStudioStore } from '../state/studio-store'
import { extractLocalOutlinePages, promoteLocalDeckToCloud } from './cloud-deck-promotion'
import PageDraftHandoff from './PageDraftHandoff.vue'
import SlideEditorSideTabs from './SlideEditorSideTabs.vue'
import { useSlideEditorTabs } from './use-slide-editor-tabs'

type DrawerTab = 'copilot' | 'outline' | 'review' | 'versions'

const store = useStudioStore()
const session = useSession()
const { activeScope } = useWorkspaceScope()
const { locale } = useLocale()
const isEn = computed(() => locale.value === 'en-US')
const slidesStore = useSlidesStore()
const screenStore = useScreenStore()
const screening = computed(() => screenStore.screening)
const { exporting: localExporting, exportPPTX } = useExport()
const publishing = ref(false)
const exporting = computed(() => publishing.value || localExporting.value)
const exportPermission = computed(() => {
  if (store.state.localDeck) return ''
  const personal = session.me?.personalActions ?? []
  return exportCreateActions.every((action) => personal.includes(action))
    ? ''
    : isEn.value
      ? 'Missing presentation export or upload permission'
      : '需要文稿导出和文件上传权限'
})
const loadError = ref('')
const actionError = ref('')

const workbenchRef = ref<InstanceType<typeof PptistWorkbench> | null>(null)
const workspaceSnap = shallowRef<WorkspaceSnapshot | null>(null)
const loadingWorkspace = ref(false)
const importingCloud = ref(false)
const syncingCanvas = ref(false)
const localImportError = ref('')

const activeWorkspaceId = computed(() =>
  activeScope.value === 'personal' ? null : activeScope.value
)
function scopeParam() {
  return activeWorkspaceId.value ? { workspaceId: activeWorkspaceId.value } : {}
}

const canvasEpoch = ref(0)
const initialSlideId = ref<string>()
const cloudTitle = ref('')
const contentRevision = ref(1)
const currentVersionId = ref<string | null>(null)

const statusBanner = ref('')
const drawerError = ref('')
const workspaceSyncError = ref('')

const pptistDoc = shallowRef<PptistDocument | null>(null)
const copilotOpen = ref(true)
const rightMode = ref<'ai' | 'design'>('ai')
const drawerTab = ref<DrawerTab>('copilot')
const conversation = ref<InstanceType<typeof AgentConversation>>()
const chatFrame = ref<InstanceType<typeof ChatFrame>>()
const preferChat = ref(!!store.state.chatId && !!store.state.deckId)

let canvasSession: CloudCanvasSession | undefined
let editorEpoch = 0
let workspaceRead = 0
let releaseCloudResources: (() => void) | undefined

const {
  displayedMessages,
  earlier,
  earlierProposals,
  error: historyError,
  stream: applyConversationStream,
  accept: acceptMessage,
  refresh: refreshConversation,
  reset: resetHistory,
} = useConversationHistory(editorContext)
const { presentationTaskId, presentationReplyId, restorePreview, hasPresentation } =
  usePresentationPreview(displayedMessages, scopeParam)
const conversationError = computed(() => historyError.value || workspaceSyncError.value)

const {
  task: activeAgentTask,
  decisions: pendingDecisions,
  replies: replyTasks,
  awaitingSnapshot: awaitingReply,
  interrupted: interruptedTasks,
  offline: chatOffline,
  lastStoppedReply,
  followUp,
  controlling: controllingTasks,
  control: controlTrackedTask,
  reset: resetTasks,
  accept: acceptTask,
  discover: discoverTasks,
} = useConversationTask({
  stream: applyConversationStream,
  deckId: () => (unmounted ? null : store.state.deckId),
  ownerId: () => session.me?.user.id,
  workspaceId: () => activeWorkspaceId.value ?? undefined,
  hasGenerationLock: (taskId) =>
    workspaceSnap.value?.writeControl.mode === 'generating' &&
    workspaceSnap.value.writeControl.generationTaskId === taskId,
  refresh: async (deckId, parts) => {
    const results = await Promise.all([
      parts.messages ? refreshConversation(deckId, 'messages') : true,
      parts.proposals ? refreshConversation(deckId, 'proposals') : true,
      parts.workspace && !replacingCanvas.value ? syncWorkspace(deckId) : !parts.workspace,
    ])
    return results.every(Boolean)
  },
  error: (message) => {
    drawerError.value = message
  },
  completed: (task) => {
    void chatFrame.value?.refresh()
    if (task.error) assistantFailure.value = task
    if (hasPresentation(task)) {
      presentationTaskId.value = task.id
      flashBanner(isEn.value ? 'Presentation ready' : 'PPT 已生成，已写入画布')
    }
    if (task.state === 'cancelled' && isGenerationTask(task))
      flashBanner(isEn.value ? 'Stopped' : '已停止，已写入的页面会保留')
  },
})
const generating = computed(
  () => !!activeAgentTask.value && isGenerationTask(activeAgentTask.value)
)
const controlling = computed(
  () => !!activeAgentTask.value && controllingTasks.value.has(activeAgentTask.value.id)
)
const controlTask = (action: Parameters<typeof controlTrackedTask>[0]) => controlTrackedTask(action)
const handoffReady = computed(() => {
  const task = activeAgentTask.value
  return (
    !!task &&
    !isTaskFinished(task) &&
    (generating.value || task.progress.phase === 'slide_edit') &&
    (task.waitReason === 'frontend_conversion' ||
      !!task.progress.pageProgress?.awaitingConversionPages)
  )
})
const { chatDraft, agentOptions, chatFiles, restoreComposer, resetComposer, bindComposer } =
  useEditorComposer(
    () => session.me?.user.id,
    () => activeWorkspaceId.value ?? undefined,
    () => store.state.deckId,
    drawerError
  )
const targetScope = ref<'deck' | 'page'>('deck')
const fullAccess = ref(false)
const {
  pending: pendingMessage,
  assistantFailure,
  restoreFailure,
  outgoing,
  sending,
  failedDrafts,
  storeFailedDraft,
  restoreFailedDraft,
  retry: retryMessage,
  deliver: deliverMessage,
  reset: resetSending,
} = useMessageSending({
  context: editorContext,
  deckId: () => store.state.deckId,
  draft: chatDraft,
  decisions: pendingDecisions,
  error: drawerError,
  accepted(deckId, receipt, command) {
    // 核对回执可能跨刷新，必须用原命令判断附件属于哪一问。
    if (!command.answer && !command.retryQuestion && !command.continueFrom) chatFiles.value = []
    acceptMessage(deckId, receipt.messageId, command.body.text)
    notices.publish()
    acceptTask(receipt.taskId)
    if (command.afterMessageId) return
    void nextTick(() => {
      if (deckId === store.state.deckId) conversation.value?.readFrom(receipt.messageId)
    })
  },
  staleDecision(message) {
    if (!activeAgentTask.value) return false
    flashBanner(message)
    acceptTask(activeAgentTask.value.id)
    return true
  },
  conversationChanged: () => notices.reconcile(),
  lastTurn: () => displayedMessages.value.findLast((m) => m.role !== 'system' && m.text.trim()),
})
const notices = useConversationNotices(
  () =>
    session.me && store.state.deckId
      ? [session.me.user.id, activeWorkspaceId.value, 'deck', store.state.deckId].join('/')
      : undefined,
  () => loadingWorkspace.value || sending.value || !!pendingMessage.value || !!earlier.value?.busy,
  async () => {
    const deckId = store.state.deckId
    if (!deckId) return
    const { valid } = editorContext(deckId)
    // 初次同步只读取消息。任务状态决定是否需要重新读画布，不打断本窗口尚未保存的编辑。
    if (!(await refreshConversation(deckId, 'messages')) || !valid()) return
    const question = displayedMessages.value.findLast((row) => row.role === 'user')
    if (question?.taskId) discoverTasks([question.taskId])
  }
)
const conversationVisible = computed(
  () =>
    copilotOpen.value &&
    rightMode.value === 'ai' &&
    drawerTab.value === 'copilot' &&
    !!pptistDoc.value
)
let unmounted = false
const canFind = computed(
  () => conversationVisible.value && !screening.value && !!displayedMessages.value.length
)
const expandedChat = computed(
  () => preferChat.value && conversationVisible.value && !screening.value
)
function openPreviewSlide(index: number) {
  slidesStore.updateSlideIndex(index)
  showCanvas()
}
watch(
  expandedChat,
  (show) => {
    if (show) conversation.value?.focus()
  },
  { flush: 'post' }
)

async function expandConversation() {
  // 全宽模式可直接从历史切换对话，切换前先将画布上的手改保存到云端。
  if (!store.state.deckId || replacingCanvas.value || importingCloud.value) return
  try {
    if (canvasSession?.unsaved) await flushCloudCanvasEdits()
    preferChat.value = true
  } catch {
    // 保存失败由画布显示错误，保留当前视图供用户处理。
  }
}
function showCanvas() {
  preferChat.value = false
  conversation.value?.focus()
}
const failedQuestion = computed(() => {
  const task = assistantFailure.value
  if (!task || task.error?.message !== drawerError.value || pendingDecisions.value.length) return
  const request = displayedMessages.value.find(
    (message) => message.taskId === task.id && message.role === 'user' && !message.decision
  )
  if (!request) return
  if (
    request.attachments?.length &&
    (!originalFiles(request).length ||
      (agentOptions.value.toolIds && !agentOptions.value.toolIds.includes('attachments')))
  )
    return
  if (!/^(?:继续|确认[，, ]*(?:(?:继续|开始)生成)?)[。！!]?$/u.test(request.text.trim()))
    return request
  return {
    ...request,
    text: isEn.value
      ? 'Please resume the unfinished request above.'
      : '请根据前面的需求，重新处理尚未完成的任务。',
  }
})

function resumeFailedTurn() {
  if (!failedQuestion.value) return
  void sendCopilotMessage(undefined, { retry: failedQuestion.value })
  conversation.value?.focus()
}

const {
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
  saveBrief,
  addOutlinePage,
  saveOutline,
  loadReviewData,
  runQualityCheck,
  loadVersions,
  saveCloudVersion,
  currentSnapshot,
  restoreVersion,
} = useSlideEditorTabs({
  getDeckId: () => (unmounted ? null : store.state.deckId),
  canRestore: () =>
    !proposalBusyId.value && !publishing.value && !sending.value && !!pptistDoc.value,
  ensureCloudDeck: () => ensureCloudDeck(),
  flushCloudCanvasEdits: () => flushCloudCanvasEdits(),
  waitTaskSettled: (id, ms) => waitTaskSettled(id, ms),
  scopeParam,
  isEn,
  contentRevision,
  currentVersionId,
  drawerError,
  flashBanner,
  onVersionRestored: (deckId) => reloadAfterWrite(deckId, 'restore'),
})

const {
  pendingProposal,
  reconcileProposal,
  proposalBusy: proposalBusyId,
  applyProposal: onApply,
  dismissProposal: onDismiss,
} = useProposalApplication({
  deckId: () => (unmounted ? '' : (store.state.deckId ?? '')),
  canApply: () =>
    !unmounted &&
    !!store.state.deckId &&
    !!workspaceSnap.value &&
    !!pptistDoc.value &&
    !restoringId.value &&
    !sending.value &&
    !publishing.value,
  scopeParam,
  beforeApply: flushCloudCanvasEdits,
  persist() {
    if (!store.state.deckId || !session.me || unmounted) return
    const recovery = conversationRecovery(session.me.user.id, store.state.deckId)
    recovery.save({ ...recovery.read(), pendingProposal: pendingProposal.value })
  },
  notice: statusBanner,
  error: drawerError,
  failure: (failure) => {
    drawerError.value = failure instanceof Error ? failure.message : '处理 AI 提案失败'
  },
  refresh: () => reloadAfterWrite(store.state.deckId!, 'proposal'),
  loadProposals: async () => {
    if (unmounted || !store.state.deckId || loadError.value) return
    await refreshConversation(store.state.deckId, 'proposals')
  },
})

const replacingCanvas = computed(() => !!proposalBusyId.value || !!restoringId.value)
const studioTabs = computed(() => [
  { key: 'copilot' as DrawerTab, label: isEn.value ? 'Chat' : '对话' },
  { key: 'outline' as DrawerTab, label: isEn.value ? 'Plan' : '创作计划' },
  { key: 'review' as DrawerTab, label: isEn.value ? 'Review' : '溯源质检' },
  { key: 'versions' as DrawerTab, label: isEn.value ? 'Versions' : '历史版本' },
])

const activeTitle = computed(
  () =>
    store.state.localDeck?.title ||
    cloudTitle.value ||
    (isEn.value ? 'Untitled Presentation' : '未命名演示文稿')
)

const isCanvasReadOnly = computed(
  () => !!workspaceSnap.value && workspaceSnap.value?.writeControl.mode !== 'editable'
)

const proposalActions = computed(() => ({
  isEn: isEn.value,
  workspaceId: activeWorkspaceId.value ?? undefined,
  generating: workspaceSnap.value?.writeControl.mode === 'generating',
  locked: replacingCanvas.value || sending.value || publishing.value,
  readonly: isCanvasReadOnly.value,
  pendingId: pendingProposal.value?.messageId,
  busyId: proposalBusyId.value,
  onDismiss,
  onApply,
}))

function toggleRightMode(mode: 'ai' | 'design') {
  if (copilotOpen.value && rightMode.value === mode) {
    copilotOpen.value = false
  } else {
    rightMode.value = mode
    copilotOpen.value = true
  }
}

function openConversationTab() {
  rightMode.value = 'ai'
  drawerTab.value = 'copilot'
  copilotOpen.value = true
}

function flashBanner(text: string) {
  statusBanner.value = text
  window.setTimeout(() => {
    if (statusBanner.value === text) statusBanner.value = ''
  }, 3600)
}

async function waitTaskSettled(taskId: string, timeoutMs = 25000): Promise<Task> {
  const readTask = async () =>
    (await api.request<Task>(`/tasks/${taskId}`, { schema: 'Task', ...scopeParam() })).data
  const initial = await readTask()
  return pollWhile(initial, readTask, (t) => !isTaskFinished(t), timeoutMs)
}

async function handleBackHome(destination: 'home' | 'chat' = 'home') {
  if (replacingCanvas.value || importingCloud.value) return
  if (!store.state.localDeck && store.state.deckId && canvasSession?.unsaved) {
    try {
      await flushCloudCanvasEdits()
    } catch {
      return
    }
  }
  store.navigate(destination)
}

async function triggerPptxExport() {
  if (exporting.value || importingCloud.value || !pptistDoc.value || replacingCanvas.value) return
  if (store.state.localDeck) {
    slidesStore.setTitle(activeTitle.value)
    void exportPPTX(slidesStore.slides, false, true)
    return
  }
  const deckId = store.state.deckId
  const ownerId = session.me?.user.id
  const workspaceId = activeWorkspaceId.value
  if (!deckId || !ownerId || exportPermission.value) return
  const valid = () =>
    !unmounted &&
    store.state.deckId === deckId &&
    activeWorkspaceId.value === workspaceId &&
    session.me?.user.id === ownerId &&
    !exportPermission.value
  publishing.value = true
  actionError.value = ''
  try {
    const result = await publishBrowserExport({
      ownerId,
      deckId,
      ...scopeParam(),
      title: activeTitle.value,
      valid,
      snapshot: () => currentSnapshot(deckId),
      status: (message) => {
        if (valid()) statusBanner.value = message
      },
    })
    if (valid())
      flashBanner(
        result.resumed
          ? isEn.value
            ? 'Previous export published'
            : '已完成上次导出，如需最新修改请再次导出'
          : isEn.value
            ? 'PPTX published'
            : 'PPTX 已发布到交付中心'
      )
  } catch (failure) {
    if (valid()) {
      statusBanner.value = ''
      actionError.value = failure instanceof Error ? failure.message : '导出失败，请重试。'
    }
  } finally {
    publishing.value = false
  }
}

async function commitTitle(next: string) {
  if (store.state.localDeck) {
    store.state.localDeck.title = next
    slidesStore.setTitle(next)
    persistLocalEdits()
    return
  }
  const deckId = store.state.deckId
  if (!deckId) return
  try {
    const fresh = await api.request<Deck>(`/decks/${deckId}`, {
      schema: 'Deck',
      ...scopeParam(),
    })
    const updated = await api.request<Deck>(`/decks/${deckId}`, {
      method: 'PATCH',
      etag: fresh.etag ?? undefined,
      schema: 'Deck',
      ...scopeParam(),
      body: { title: next },
    })
    cloudTitle.value = updated.data.title
    flashBanner(isEn.value ? 'Title saved' : '标题已更新')
  } catch (failure) {
    drawerError.value = failure instanceof Error ? failure.message : '更新标题失败'
  }
}

function persistLocalEdits() {
  if (!store.state.localDeck || !workbenchRef.value) return
  const snap = workbenchRef.value.capture()
  if (!saveLocalCanvas(snap, store.state.localDeck.title, session.me?.user.id))
    actionError.value = isEn.value
      ? 'Browser storage unavailable. Export before refreshing.'
      : '浏览器暂存空间不足或不可用，刷新前请先导出文件。'
}

// 拖动结束后的 changed 有防抖延迟，立即点保存时也要包含最后一次变更。
function markCanvasDirty() {
  if (store.state.localDeck || !store.state.deckId || loadingWorkspace.value) return
  canvasSession?.markDirty()
}

function handleCanvasChanged() {
  if (store.state.localDeck) persistLocalEdits()
  else if (!loadingWorkspace.value) canvasSession?.schedule()
}

async function flushCloudCanvasEdits() {
  if (!canvasSession || !workspaceSnap.value || !pptistDoc.value || loadError.value)
    throw new Error('云端文稿尚未加载完成。')
  await canvasSession.flush()
}

/**
 * 确保当前文稿已处于云端模式：若为导入的本地 PPTX 或本地空白画布，自动完成云端文稿转换并无缝切换。
 */
async function ensureCloudDeck(): Promise<string | null> {
  if (!store.state.localDeck && store.state.deckId) return store.state.deckId
  const local = store.state.localDeck
  if (!local) return null
  if (!session.me) {
    store.openLogin(
      isEn.value
        ? 'Sign in to enable AI editing on this presentation — your slides and prompt are preserved.'
        : '登录后即可对当前演示文稿使用 AI 编辑与扩写，您的幻灯片和输入指令将完整保留。'
    )
    return null
  }
  if (importingCloud.value) return null

  const { ownerId, scope, valid } = editorContext('', local)
  const selectedIndex = slidesStore.slideIndex
  localImportError.value = ''
  drawerError.value = ''
  importingCloud.value = true
  try {
    const capturedView = workbenchRef.value ? workbenchRef.value.capture() : local.document
    const { deckId: newDeckId, skippedTypes } = await promoteLocalDeckToCloud({
      capturedView,
      title: local.title,
      ...(local.file ? { file: local.file } : {}),
      workspaceId: scope,
      isEn: isEn.value,
      onStatus: (msg) => {
        if (valid()) statusBanner.value = msg
      },
    })
    const skippedNotice = skippedTypes.length
      ? `（已保留可编辑图层，跳过 ${skippedTypes.join('/')} 内嵌媒体）`
      : ''

    // 回读成功再清除本地画布，避免下载失败后丢掉尚可编辑的原稿。
    if (!valid() || !ownerId) return null
    statusBanner.value = ''
    if (!(await hydrateCloudWorkspace(newDeckId, local)) || !canvasSession)
      throw new Error('新文稿尚未加载，请重试。')
    if (!valid()) return null
    initialSlideId.value = pptistDoc.value?.slides[selectedIndex]?.id
    store.openCloudDeck(newDeckId)
    flashBanner(
      isEn.value
        ? 'Synced to cloud deck — AI editing unlocked'
        : `已同步为云端文稿，可直接使用 AI 精修${skippedNotice}`
    )
    return newDeckId
  } catch (failure) {
    if (!valid()) return null
    statusBanner.value = ''
    const msg = failure instanceof Error ? failure.message : '同步云端文稿失败'
    localImportError.value = msg
    drawerError.value = msg
    return null
  } finally {
    if (!unmounted && (valid() || store.state.deckId === workspaceSnap.value?.deck.id))
      importingCloud.value = false
  }
}

async function saveImportedPptxToCloud() {
  await ensureCloudDeck()
}

function seedLocalBriefAndOutline(doc: PptistDocument, title: string) {
  briefDraft.topic = title
  briefDraft.pageCount = Math.max(1, doc.slides.length)
  outlinePages.value = extractLocalOutlinePages(doc, isEn.value)
}

function editorContext(deckId: string, promoting?: NonNullable<typeof store.state.localDeck>) {
  const cycle = editorEpoch
  const ownerId = session.me?.user.id
  const scope = activeWorkspaceId.value
  const valid = () =>
    cycle === editorEpoch &&
    scope === activeWorkspaceId.value &&
    session.me?.user.id === ownerId &&
    !unmounted &&
    (promoting ? store.state.localDeck === promoting : store.state.deckId === deckId)
  return { ownerId, scope, valid }
}

async function hydrateCloudWorkspace(
  deckId: string,
  promoting?: NonNullable<typeof store.state.localDeck>,
  request = ++workspaceRead,
  resetPlan = false
) {
  const context = editorContext(deckId, promoting)
  const { ownerId, scope } = context
  const valid = () => context.valid() && request === workspaceRead
  const snap = await readWorkspaceSnapshot(deckId, scope).catch((failure: unknown) => {
    // 图片和字体也可能返回 404，只有工作区接口能确认文稿不可访问。
    if (valid() && !promoting && isAccessDenied(failure)) {
      canvasSession?.dispose()
      canvasSession = undefined
      releaseCloudResources?.()
      releaseCloudResources = undefined
      workspaceSnap.value = null
      pptistDoc.value = null
      resetHistory()
      resetTasks()
      loadError.value = failure.message
    }
    throw failure
  })
  if (!valid()) return false
  if (
    !ownerId ||
    snap.deck.ownerId !== ownerId ||
    snap.deck.id !== deckId ||
    snap.documentModel.deckId !== deckId
  )
    throw new Error('文稿或账号与请求不一致，请重新打开。')
  // 写锁由服务端决定，资源加载或尚未保存的编辑不应推迟锁定状态。
  const first = !canvasSession
  workspaceSnap.value = snap
  cloudTitle.value = snap.deck.title
  currentVersionId.value = snap.deck.currentVersionId
  const clean = () => !canvasSession?.unsaved
  if (clean() && (first || snap.documentModel.contentRevision > contentRevision.value)) {
    const recovered = first ? await readEditorRecovery(ownerId, deckId) : null
    if (!valid() || !clean()) return false
    const draft =
      recovered?.edits.length || recovered?.saveRequest
        ? recovered
        : createEditorRecovery(ownerId, snap.documentModel)
    const model = draft.projected
    const resources = await loadDocumentResources(model, valid, {
      workspaceId: scope ?? undefined,
      images: 'data-url',
    })
    let adopted = false
    try {
      // 下载期间用户仍可编辑。画布、差异基准和资源必须一起切换。
      if (
        !valid() ||
        !clean() ||
        (canvasSession && snap.documentModel.contentRevision < contentRevision.value)
      )
        return false
      const nextDoc = toPptistDocument(model, resources.images, (model.pageSize.width * 96) / 72)
      const eligible = () =>
        !unmounted &&
        store.state.deckId === deckId &&
        session.me?.user.id === ownerId &&
        activeWorkspaceId.value === scope
      const nextSession = new CloudCanvasSession(draft, nextDoc, {
        eligible,
        workspaceId: scope ?? undefined,
        capture: () => workbenchRef.value?.capture(),
        confirmed: (confirmed) => {
          contentRevision.value = confirmed.contentRevision
          currentVersionId.value = null
        },
        saving: (value) => {
          syncingCanvas.value = value
        },
        error: (message) => {
          actionError.value = message
        },
      })
      canvasSession?.dispose()
      canvasSession = nextSession
      releaseCloudResources?.()
      releaseCloudResources = resources.release
      adopted = true
      const selected = slidesStore.currentSlide?.id
      initialSlideId.value =
        nextDoc.slides.find((slide) => slide.id === selected)?.id ??
        nextDoc.slides[Math.min(slidesStore.slideIndex, nextDoc.slides.length - 1)]?.id
      pptistDoc.value = nextDoc
      canvasEpoch.value += 1
      contentRevision.value = draft.baseline.contentRevision
      if (nextSession.unsaved)
        actionError.value = isEn.value
          ? 'Recovered edits. Save to confirm.'
          : '已恢复本地修改，请保存以核对原操作。'
    } finally {
      if (!adopted) resources.release()
    }
  }
  if (!valid()) return false
  updatePlanFromWorkspace(snap, first || resetPlan)
  return snap
}

async function syncWorkspace(deckId: string, reason: 'task' | 'proposal' | 'restore' = 'task') {
  const request = ++workspaceRead
  const { valid } = editorContext(deckId)
  try {
    if (!(await hydrateCloudWorkspace(deckId, undefined, request, reason === 'restore')))
      return false
    workspaceSyncError.value = ''
    return true
  } catch (failure) {
    if (!valid() || request !== workspaceRead) return false
    if (!loadError.value)
      workspaceSyncError.value = failure instanceof Error ? failure.message : '工作区同步失败。'
    if (reason !== 'task') throw failure
    return false
  }
}

async function onDraftAdopted() {
  const deckId = store.state.deckId
  if (!deckId || replacingCanvas.value || loadError.value) return
  await syncWorkspace(deckId)
}

async function reloadAfterWrite(deckId: string, reason: 'proposal' | 'restore') {
  if (deckId !== store.state.deckId || unmounted) return
  if (canvasSession?.unsaved) throw new Error('请先保存当前编辑，再刷新文稿。')
  if (await syncWorkspace(deckId, reason)) await refreshConversation(deckId, 'proposals')
}

async function hydrateEditor() {
  resetTasks()
  const cycle = ++editorEpoch
  loadError.value = ''
  actionError.value = ''
  canvasSession?.dispose()
  canvasSession = undefined
  syncingCanvas.value = false
  importingCloud.value = false
  workspaceSnap.value = null
  releaseCloudResources?.()
  releaseCloudResources = undefined
  pptistDoc.value = null
  initialSlideId.value = undefined
  currentVersionId.value = null
  cloudTitle.value = ''
  pendingProposal.value = null
  resetHistory()
  presentationTaskId.value = undefined
  preferChat.value = !!store.state.chatId && !!store.state.deckId
  drawerError.value = ''
  workspaceSyncError.value = ''
  localImportError.value = ''
  resetSending()
  resetComposer()
  fullAccess.value = false
  targetScope.value = 'deck'

  if (store.state.localDeck) {
    loadingWorkspace.value = false
    const local = store.state.localDeck
    pptistDoc.value = local.document
    slidesStore.setTitle(local.title)
    seedLocalBriefAndOutline(local.document, local.title)
    rightMode.value = 'ai'
    copilotOpen.value = true
    canvasEpoch.value += 1

    // 已登录用户导入不含位图媒体的纯矢量/文本 PPTX 时，自动在后台静默升级为云端文稿，一步到位解锁全部云端能力
    const hasUnmappedMedia = local.document.slides.some((s) =>
      s.elements.some((el) => !['text', 'shape', 'line', 'table', 'chart'].includes(el.type))
    )
    if (session.me && local.file && !hasUnmappedMedia) {
      void ensureCloudDeck()
    }
    return
  }

  const deckId = store.state.deckId
  if (!deckId) {
    loadingWorkspace.value = false
    rightMode.value = 'design'
    pptistDoc.value = blankLocalPptistDocument()
    canvasEpoch.value += 1
    return
  }

  rightMode.value = 'ai'
  loadingWorkspace.value = true
  const { ownerId, valid } = editorContext(deckId)
  try {
    if (!ownerId) throw new Error('请登录后打开云端文稿。')
    // 画布可能比历史消息先到。显示输入框前就绑定本地草稿，后到的网络结果不再重写输入。
    const recStore = conversationRecovery(ownerId, deckId)
    let rec: ConversationRecovery | undefined
    try {
      const record = recStore.read()
      restoreComposer(ownerId, deckId, record)
      rec = record
      pendingMessage.value = record.pending
      pendingProposal.value = record.pendingProposal
      failedDrafts.value = record.failedDrafts ?? []
    } catch {
      drawerError.value = '无法读取本地草稿，请核对历史消息后再发送。'
    }
    const [snap] = await Promise.all([
      hydrateCloudWorkspace(deckId),
      refreshConversation(deckId, 'messages'),
      refreshConversation(deckId, 'proposals'),
    ])
    if (!valid() || !snap || !pptistDoc.value) return
    discoverTasks(snap.activeTaskIds)
    if (!snap.activeTaskIds.length) {
      void restoreFailure(deckId)
      if (snap.documentModel.pages.some((page) => page.elements.length))
        void restorePreview(deckId, valid)
    }

    if (rec?.pendingProposal) await reconcileProposal()
    if (!valid() || !rec) return
    if (rec.pending) {
      await retryMessage()
    } else if (rec.draft.trim()) {
      // 只自动发送首页交接的原文。加载过程中修改过的内容留给本人确认。
      try {
        recStore.save({ ...recStore.read(), draft: '', initialFullAccess: false })
      } catch {
        drawerError.value = '无法暂存首条指令，请核对输入后再发送。'
        return
      }
      if (chatDraft.value !== rec.draft) return
      fullAccess.value = rec.initialFullAccess === true
      rightMode.value = 'ai'
      drawerTab.value = 'copilot'
      copilotOpen.value = true
      void sendCopilotMessage()
    }
  } catch (failure) {
    if (!valid()) return
    loadError.value = failure instanceof Error ? failure.message : '读取文稿失败。'
  } finally {
    if (cycle === editorEpoch) loadingWorkspace.value = false
  }
}

async function switchDrawerTab(next: DrawerTab) {
  drawerTab.value = next
  drawerError.value = ''
  if (store.state.localDeck) return
  if (next === 'review') await loadReviewData()
  else if (next === 'versions') await loadVersions()
}

async function sendCopilotMessage(
  answer?: AgentAnswer,
  action: {
    retry?: Message
    afterMessageId?: string
    continuation?: { id: string; text: string }
  } = {}
) {
  const { retry, afterMessageId, continuation } = action
  const text = answer
    ? answer.map(({ text }, i) => (answer.length === 1 ? text : `${i + 1}. ${text}`)).join('\n')
    : (retry?.text ?? continuation?.text ?? chatDraft.value.trim())
  if (
    !text ||
    sending.value ||
    pendingMessage.value ||
    importingCloud.value ||
    replacingCanvas.value ||
    !pptistDoc.value
  )
    return
  const local = store.state.localDeck
  const initial = store.state.deckId
  if (local && !session.me) {
    persistLocalEdits()
    await ensureCloudDeck()
    return
  }
  if (!session.me || (!local && !initial)) return
  const context = editorContext(initial ?? '', local ?? undefined)
  const selectedIndex = slidesStore.slideIndex
  const keepDraft = !!(answer || retry || continuation)
  // 重发和续写以当前画布为准，不继承原有写入授权或下一问的权限选择。
  const mode = !keepDraft && fullAccess.value
  const options = agentOptions.value
  const files = retry ? originalFiles(retry) : keepDraft ? [] : chatFiles.value
  const attachments = files.map((item) => item.assetId)
  const selected =
    !answer &&
    targetScope.value === 'page' &&
    (!options.toolIds || options.toolIds.includes('presentation'))
  // 点击发送时固定画布身份，保存和回读过程中用户仍可切页。
  const selectedId = selected ? slidesStore.slides[selectedIndex]?.id : undefined
  const originalSession = canvasSession
  // 先回显已提交的输入，保存画布期间也允许准备下一个问题。
  sending.value = true
  outgoing.value = text
  if (!keepDraft) chatDraft.value = ''
  assistantFailure.value = undefined
  drawerError.value = ''
  let valid = context.valid
  try {
    const deckId = local ? await ensureCloudDeck() : initial
    if (!deckId) throw new Error(localImportError.value || '云端文稿尚未就绪。')
    const { ownerId, scope, valid: current } = editorContext(deckId)
    if (context.ownerId !== ownerId || context.scope !== scope || !ownerId || !current()) return
    valid = current
    await flushCloudCanvasEdits()
    if (!valid()) return
    const workspace = await readWorkspaceSnapshot(deckId, scope)
    if (!valid()) return
    if (workspace.deck.id !== deckId || workspace.deck.ownerId !== ownerId)
      throw new Error('文稿或账号已变化，请重新打开。')
    const selectedPage =
      selected && selectedId
        ? originalSession
          ? originalSession.cloudSlideId(selectedId)
          : workspace.documentModel.slideOrder[selectedIndex]
        : undefined
    if (selected && !selectedPage) throw new Error('当前页已不存在，请重新选择。')
    bindComposer(ownerId, deckId)
    const command = createMessage(
      workspace.documentModel,
      text,
      selectedPage,
      scope ?? undefined,
      answer,
      attachments,
      mode,
      options
    )
    if (afterMessageId) command.afterMessageId = afterMessageId
    if (continuation) command.continueFrom = continuation.id
    if (retry) command.retryQuestion = true
    await deliverMessage(deckId, command, ownerId, valid)
  } catch (failure) {
    if (valid()) {
      drawerError.value = failure instanceof Error ? failure.message : '发送失败，请重试。'
      if (!keepDraft) storeFailedDraft(text)
    }
  } finally {
    if (valid()) {
      outgoing.value = ''
      sending.value = false
    }
  }
}

watch(
  [
    () => store.state.deckId,
    () => store.state.localDeck,
    () => session.me?.user.id,
    activeWorkspaceId,
  ],
  (
    [nextDeckId, nextLocal, owner, scope],
    [prevDeckId, prevLocal, previousOwner, previousScope]
  ) => {
    // 本地画布仍由当前页面持有。登录完成后保留输入，用户可以直接继续发送。
    if (nextLocal && nextLocal === prevLocal && (!previousOwner || previousOwner === owner)) return
    if (
      !nextLocal &&
      prevLocal &&
      nextDeckId &&
      workspaceSnap.value?.deck.id === nextDeckId &&
      owner === previousOwner &&
      scope === previousScope
    ) {
      discoverTasks(workspaceSnap.value.activeTaskIds)
      void refreshConversation(nextDeckId, 'messages')
      void refreshConversation(nextDeckId, 'proposals')
      return
    }
    if (
      nextDeckId !== prevDeckId ||
      nextLocal !== prevLocal ||
      owner !== previousOwner ||
      scope !== previousScope
    ) {
      void hydrateEditor()
    }
  }
)

onMounted(() => void hydrateEditor())
onBeforeUnmount(() => {
  unmounted = true
  canvasSession?.dispose()
  releaseCloudResources?.()
  resetTasks()
})
</script>
