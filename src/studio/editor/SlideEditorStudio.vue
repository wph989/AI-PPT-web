<template>
  <div class="flex h-dvh w-full flex-col overflow-hidden bg-background">
    <header
      class="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-3.5 select-none"
      :inert="screening || undefined"
    >
      <div class="flex min-w-0 items-center gap-2">
        <button
          type="button"
          class="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-medium text-muted-foreground transition-all hover:bg-white/80 hover:text-foreground active:scale-95 dark:hover:bg-white/[0.08]"
          :disabled="replacingCanvas || importingCloud"
          @click="handleBackHome()"
        >
          <ArrowLeft class="size-3.5" aria-hidden="true" />
          <span>{{ isEn ? 'Studio' : '返回主页' }}</span>
        </button>

        <span aria-hidden="true" class="text-border-strong">/</span>
        <form v-if="editingTitle" class="flex items-center gap-1.5" @submit.prevent="commitTitle()">
          <input
            v-model="titleDraft"
            autofocus
            maxlength="160"
            class="h-7 w-64 rounded-lg border border-teal-600 bg-card px-2.5 text-[13px] font-medium text-foreground outline-none"
            @blur="commitTitle()"
            @keydown.esc.prevent="editingTitle = false"
          />
        </form>
        <button
          v-else
          type="button"
          class="group inline-flex min-w-0 cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-left transition-colors hover:bg-white/70 dark:hover:bg-white/[0.06]"
          :title="isEn ? 'Click to rename' : '点击重命名文稿'"
          :disabled="!pptistDoc || replacingCanvas"
          @click="startEditTitle()"
        >
          <span
            class="min-w-0 max-w-80 truncate text-sm font-semibold text-foreground"
            :title="activeTitle"
          >
            {{ activeTitle }}
          </span>
          <Pencil
            class="size-3 shrink-0 text-muted-foreground opacity-60 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
          />
        </button>

        <CapabilityBadge v-if="pptistDoc" :tone="store.state.localDeck ? 'amber' : 'teal'" dot>
          {{
            store.state.localDeck
              ? isEn
                ? `Local canvas · ${store.state.localDeck.document.slides.length} ${store.state.localDeck.document.slides.length === 1 ? 'slide' : 'slides'}`
                : `本地画布 · ${store.state.localDeck.document.slides.length} 页`
              : syncingCanvas
                ? isEn
                  ? 'Syncing…'
                  : '正在同步…'
                : isEn
                  ? `Cloud · v${contentRevision}`
                  : `云端同步 · v${contentRevision}`
          }}
        </CapabilityBadge>

        <span
          v-if="localImportError"
          class="max-w-[360px] truncate text-[11.5px] font-medium text-destructive"
          :title="localImportError"
        >
          {{ localImportError }}
        </span>
        <button
          v-else-if="activeAgentTask && !isTaskFinished(activeAgentTask) && !copilotOpen"
          type="button"
          class="hidden min-h-7 cursor-pointer items-center gap-1.5 rounded-md px-2 text-[11.5px] font-medium text-teal-800 hover:bg-white/70 lg:inline-flex dark:text-teal-200 dark:hover:bg-white/[0.06]"
          @click="openConversationTab()"
        >
          <RefreshCw
            v-if="activeAgentTask.state === 'running' || activeAgentTask.state === 'queued'"
            class="size-3 motion-safe:animate-spin"
            aria-hidden="true"
          />
          {{
            activeAgentTask.waitReason === 'user_decision'
              ? isEn
                ? 'Review plan · Open chat'
                : '等你确认方案 · 查看对话'
              : !generating
                ? isEn
                  ? 'Open chat'
                  : '查看对话进度'
                : activeAgentTask.state === 'paused'
                  ? isEn
                    ? 'PPT paused · View progress'
                    : 'PPT 已暂停 · 查看进度'
                  : activeAgentTask.state === 'pausing'
                    ? isEn
                      ? 'Pausing PPT · View progress'
                      : 'PPT 正在暂停 · 查看进度'
                    : activeAgentTask.state === 'cancelling'
                      ? isEn
                        ? 'Stopping PPT · View progress'
                        : 'PPT 正在停止 · 查看进度'
                      : activeAgentTask.state === 'queued'
                        ? isEn
                          ? 'PPT queued · View progress'
                          : 'PPT 排队中 · 查看进度'
                        : isEn
                          ? 'PPT generating · View progress'
                          : 'PPT 正在生成 · 查看进度'
          }}
        </button>
        <span
          v-else-if="statusBanner"
          class="hidden text-[11.5px] text-teal-700 lg:inline dark:text-teal-300"
        >
          {{ statusBanner }}
        </span>
      </div>

      <div class="flex items-center gap-1.5">
        <button
          type="button"
          :aria-label="toggleLabel"
          :title="toggleLabel"
          class="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg border border-border bg-card/85 text-muted-foreground transition-all hover:border-teal-600/40 hover:text-foreground active:scale-95"
          @click="toggleTheme($event)"
        >
          <Sun v-if="isDark" class="size-3.5 text-amber-400" />
          <Moon v-else class="size-3.5 text-teal-700" />
        </button>

        <Button
          ref="presentButton"
          variant="outline"
          size="sm"
          class="h-8 text-[12px]"
          :disabled="!pptistDoc || !hasSlides || importingCloud || replacingCanvas"
          @click="startSlideshow()"
        >
          <Play class="size-3.5 text-teal-600 dark:text-teal-400" />
          {{ isEn ? 'Present' : '全屏放映' }}
        </Button>

        <Button
          v-if="store.state.localDeck"
          variant="outline"
          size="sm"
          class="h-8 text-[12px]"
          :disabled="importingCloud || !pptistDoc"
          @click="saveImportedPptxToCloud()"
        >
          <CloudUpload class="size-3.5 text-teal-600 dark:text-teal-400" />
          {{
            importingCloud
              ? isEn
                ? 'Syncing…'
                : '同步云端中…'
              : isEn
                ? 'Sync to Cloud'
                : '同步为云端文稿'
          }}
        </Button>

        <Button
          v-if="!store.state.localDeck && store.state.deckId"
          variant="outline"
          size="sm"
          class="h-8 text-[12px]"
          :disabled="savingVersion || loadingWorkspace || !pptistDoc || replacingCanvas"
          @click="saveCloudVersion(drawerTab === 'versions')"
        >
          <History class="size-3.5 text-sky-600 dark:text-sky-400" />
          {{ savingVersion ? (isEn ? 'Saving…' : '保存中…') : isEn ? 'Save Version' : '保存快照' }}
        </Button>

        <Button
          variant="outline"
          size="sm"
          class="h-8 text-[12px]"
          :disabled="
            exporting || importingCloud || !pptistDoc || replacingCanvas || !!exportPermission
          "
          :title="exportPermission || undefined"
          :aria-description="exportPermission || undefined"
          :class="{ 'disabled:pointer-events-auto disabled:cursor-not-allowed': exportPermission }"
          @click="triggerPptxExport()"
        >
          <Download class="size-3.5 text-emerald-600 dark:text-emerald-400" />
          {{ exporting ? (isEn ? 'Exporting…' : '导出中…') : isEn ? 'Export PPTX' : '导出 PPTX' }}
        </Button>

        <button
          type="button"
          :class="[
            'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium transition-all active:scale-96',
            copilotOpen && rightMode === 'design'
              ? 'border border-teal-600/45 bg-teal-500/12 text-teal-800 font-semibold dark:text-teal-200'
              : 'border border-border bg-card text-foreground hover:border-teal-600/40',
          ]"
          @click="toggleRightMode('design')"
        >
          <Palette class="size-3.5 text-sky-600 dark:text-sky-400" />
          <span>{{ isEn ? 'Design' : '版式属性' }}</span>
        </button>

        <button
          type="button"
          :class="[
            'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-[12px] font-semibold transition-all active:scale-96',
            copilotOpen && rightMode === 'ai'
              ? 'btn-aurora'
              : 'border border-border bg-card text-foreground hover:border-teal-600/40',
          ]"
          @click="toggleRightMode('ai')"
        >
          <Sparkles class="size-3.5" />
          <span>{{ isEn ? 'AI Studio' : 'AI 协作台' }}</span>
        </button>
      </div>
    </header>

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

    <div class="flex min-h-0 flex-1 overflow-hidden">
      <div class="relative min-w-0 flex-1 overflow-hidden">
        <div
          v-if="loadingWorkspace"
          class="stage-dot-grid flex h-full flex-col items-center justify-center gap-2.5 text-[13px] text-muted-foreground"
        >
          <RefreshCw class="size-5 animate-spin text-teal-600 dark:text-teal-400" />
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
          :disabled="importingCloud || replacingCanvas || isCanvasReadOnly"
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
        class="flex w-[clamp(388px,30vw,510px)] shrink-0 flex-col border-l border-border bg-card"
        :aria-label="isEn ? 'Editing side panel' : '编辑侧栏'"
        :inert="screening || undefined"
      >
        <div class="border-b border-border px-3 pt-3 pb-2 space-y-2">
          <div class="flex items-center justify-between gap-2">
            <div class="flex gap-1 rounded-lg bg-secondary/65 p-0.5">
              <button
                type="button"
                class="inline-flex h-8 cursor-pointer items-center gap-2 rounded-md px-2.5 text-sm font-semibold transition-colors hover:text-foreground"
                :class="
                  rightMode === 'ai' ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground'
                "
                :aria-pressed="rightMode === 'ai'"
                @click="rightMode = 'ai'"
              >
                <Sparkles class="size-4" aria-hidden="true" />
                {{ isEn ? 'AI assistant' : 'AI 助手' }}
              </button>
              <button
                type="button"
                class="inline-flex h-8 cursor-pointer items-center gap-2 rounded-md px-2.5 text-sm font-semibold transition-colors hover:text-foreground"
                :class="
                  rightMode === 'design'
                    ? 'bg-card text-foreground shadow-xs'
                    : 'text-muted-foreground'
                "
                :aria-pressed="rightMode === 'design'"
                @click="rightMode = 'design'"
              >
                <Palette class="size-4" aria-hidden="true" />
                {{ isEn ? 'Design' : '版式与元素' }}
              </button>
            </div>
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
              class="size-3.5 shrink-0 text-teal-700 motion-safe:animate-spin dark:text-teal-300"
              aria-hidden="true"
            />
            <div class="min-w-0 flex-1">
              <p class="truncate text-xs font-medium text-foreground">
                {{ activeAgentTask.progress.message || (isEn ? 'Working…' : '任务处理中…') }}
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
                class="mt-1 block h-1 w-full accent-teal-700"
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
          <Alert v-if="drawerError" tone="error" class="mx-3 mt-2.5 mb-0">{{ drawerError }}</Alert>
          <Alert v-else-if="conversationError" tone="error" class="mx-3 mt-2.5 mb-0">{{
            conversationError
          }}</Alert>

          <div
            v-if="store.state.localDeck"
            class="mx-3 mt-2.5 rounded-xl border border-teal-600/25 bg-teal-50/60 px-3 py-2 text-[11.5px] text-teal-900 dark:bg-teal-950/30 dark:text-teal-200"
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

          <AgentConversation
            v-show="drawerTab === 'copilot'"
            v-model:draft="chatDraft"
            v-model:scope="targetScope"
            :visible="conversationVisible"
            :messages="messages"
            :decisions="pendingDecisions"
            :task="activeAgentTask"
            :replying="replyIds.size > 0"
            :sending="sending"
            :outgoing="outgoing"
            :pending="!!pendingMessage"
            :controlling="controlling"
            :disabled="importingCloud || replacingCanvas"
            :page="slidesStore.slideIndex + 1"
            @send="sendCopilotMessage"
            @retry="retryMessage"
            @control="controlTask"
          >
            <div id="conversation-draft-preview" />
            <div
              v-for="prop in actionableProposals"
              :key="prop.id"
              class="rounded-2xl border border-teal-600/30 bg-card p-3 space-y-2 shadow-2xs text-[12px]"
            >
              <div class="flex items-center justify-between gap-2">
                <span class="font-semibold text-foreground">
                  {{ prop.summary || (isEn ? 'AI Slide Edit Proposal' : 'AI 修改提案待确认') }}
                </span>
                <CapabilityBadge tone="amber">
                  {{
                    workspaceSnap?.writeControl.mode === 'generating'
                      ? isEn
                        ? 'Apply after generation'
                        : '生成结束后可应用'
                      : isEn
                        ? 'Confirm'
                        : '待应用'
                  }}
                </CapabilityBadge>
              </div>
              <div class="flex items-center justify-end gap-1.5 pt-0.5">
                <Button
                  size="xs"
                  variant="ghost"
                  :disabled="replacingCanvas || sending || publishing || !!pendingProposal"
                  @click="dismissProposalItem(prop)"
                >
                  {{ isEn ? 'Dismiss' : '放弃' }}
                </Button>
                <Button
                  size="xs"
                  :disabled="
                    replacingCanvas ||
                    sending ||
                    publishing ||
                    isCanvasReadOnly ||
                    (!!pendingProposal && pendingProposal.messageId !== prop.messageId)
                  "
                  @click="applyProposalItem(prop)"
                >
                  {{
                    proposalBusyId === prop.id
                      ? isEn
                        ? 'Applying…'
                        : '应用中…'
                      : isEn
                        ? 'Apply to Slides'
                        : '应用修改到画布'
                  }}
                </Button>
              </div>
            </div>
          </AgentConversation>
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
        v-if="activeAgentTask && !isTaskFinished(activeAgentTask) && store.state.deckId"
        :to="conversationVisible ? '#conversation-draft-preview' : '#background-draft-preview'"
        defer
      >
        <PageDraftHandoff
          :deck-id="store.state.deckId"
          :task="activeAgentTask"
          :workspace-id="activeWorkspaceId ?? undefined"
          @adopted="onDraftAdopted()"
        />
      </Teleport>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { AgentAnswer } from '@/modules/authoring/agent-decision-run'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import {
  ArrowLeft,
  CloudUpload,
  Download,
  History,
  Moon,
  Palette,
  Pencil,
  Play,
  RefreshCw,
  Sparkles,
  Sun,
  X,
} from '@lucide/vue'
import type { Deck, Message, Proposal, Task, WorkspaceSnapshot } from '@aippt/protocol/types'
import { createMessage, postMessage } from '@/modules/authoring/use-message-sending'
import {
  conversationRecovery,
  type PendingMessage,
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
import { readConversation } from '@/modules/authoring/use-workspace-sync'
import { isTaskFinished } from '@/modules/authoring/task-state'
import { isGenerationTask } from '@/modules/authoring/agent-task-completion'
import { loadDocumentResources } from '@/modules/editor/document-resources'
import { toPptistDocument, type PptistDocument } from '@/modules/editor/pptist-adapter'
import { saveLocalCanvas } from '@/modules/exports/local-canvas'
import { blankLocalPptistDocument } from '@/modules/exports/local-document'
import { useLocale } from '@/modules/i18n'
import { useSession } from '@/modules/identity/session'
import { api, isOutcomeUnknown, isAccessDenied, ApiError } from '@/modules/shared/api'
import { pollWhile } from '@/modules/shared/wait-until'
import { useTheme } from '@/modules/shell/use-theme'
import { useWorkspaceScope } from '@/modules/shell/workspace-scope'
import PptistWorkbench from '@/PptistWorkbench.vue'
import { useSlidesStore } from '@/store'
import AgentConversation from './AgentConversation.vue'
import CapabilityBadge from '../components/CapabilityBadge.vue'
import { useStudioStore } from '../state/studio-store'
import { extractLocalOutlinePages, promoteLocalDeckToCloud } from './cloud-deck-promotion'
import PageDraftHandoff from './PageDraftHandoff.vue'
import SlideEditorSideTabs from './SlideEditorSideTabs.vue'
import { useSlideEditorTabs } from './use-slide-editor-tabs'
import { usePresentation } from './use-presentation'

type DrawerTab = 'copilot' | 'outline' | 'review' | 'versions'

const store = useStudioStore()
const session = useSession()
const { activeScope } = useWorkspaceScope()
const { locale } = useLocale()
const isEn = computed(() => locale.value === 'en-US')
const { isDark, toggleLabel, toggleTheme } = useTheme()
const slidesStore = useSlidesStore()
const { screening, hasSlides, presentButton, startSlideshow } = usePresentation()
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
const cloudTitle = ref('')
const contentRevision = ref(1)
const currentVersionId = ref<string | null>(null)

const editingTitle = ref(false)
const titleDraft = ref('')
const statusBanner = ref('')
const drawerError = ref('')
const conversationError = ref('')

const pptistDoc = shallowRef<PptistDocument | null>(null)
const copilotOpen = ref(true)
const rightMode = ref<'ai' | 'design'>('ai')
const drawerTab = ref<DrawerTab>('copilot')

let canvasSession: CloudCanvasSession | undefined
let hydration = 0
let releaseCloudResources: (() => void) | undefined

// Tab 1: Copilot & Active Agent Task
const messages = ref<Message[]>([])
const proposals = ref<Proposal[]>([])

const {
  task: activeAgentTask,
  decisions: pendingDecisions,
  replies: replyIds,
  controlling,
  control: controlTask,
  reset: resetTasks,
  accept: acceptTask,
} = useConversationTask({
  deckId: () => (unmounted ? null : store.state.deckId),
  workspaceId: () => activeWorkspaceId.value ?? undefined,
  refresh: async (deckId) => {
    if (replacingCanvas.value || loadError.value) return false
    return (await hydrateCloudWorkspace(deckId, true)) === true
  },
  error: (message) => {
    drawerError.value = message
  },
  completed: (task) => {
    if (
      task.state === 'succeeded' &&
      isGenerationTask(task) &&
      (task.progress.pageProgress?.adoptedPages ?? 0) > 0
    )
      flashBanner(isEn.value ? 'Presentation ready' : 'PPT 已生成，已写入画布')
    if (task.state === 'cancelled' && isGenerationTask(task))
      flashBanner(isEn.value ? 'Stopped' : '已停止，已写入的页面会保留')
  },
})
const generating = computed(
  () => !!activeAgentTask.value && isGenerationTask(activeAgentTask.value)
)
const chatDraft = ref('')
const targetScope = ref<'deck' | 'page'>('deck')
const sending = ref(false)
const pendingMessage = shallowRef<PendingMessage | null>(null)
const outgoing = ref('')
const conversationVisible = computed(
  () =>
    copilotOpen.value &&
    rightMode.value === 'ai' &&
    drawerTab.value === 'copilot' &&
    !!pptistDoc.value
)
let unmounted = false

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
  refreshBriefAndOutlineEtags,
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
  onVersionRestored: reloadAfterWrite,
})

const {
  pendingProposal,
  reconcileProposal,
  proposalBusy: proposalBusyId,
  applyProposal: applyProposalItem,
  dismissProposal: dismissProposalItem,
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
  refresh: () => reloadAfterWrite(store.state.deckId!),
  loadProposals: async () => {
    if (!unmounted && store.state.deckId && !loadError.value) {
      await hydrateCloudWorkspace(store.state.deckId).catch(() => undefined)
    }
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

const actionableProposals = computed(() =>
  proposals.value.filter((p) => p.status === 'awaiting_confirmation')
)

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

async function handleBackHome() {
  if (replacingCanvas.value || importingCloud.value) return
  if (!store.state.localDeck && store.state.deckId && canvasSession?.unsaved) {
    try {
      await flushCloudCanvasEdits()
    } catch {
      return
    }
  }
  store.navigate('home')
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

function startEditTitle() {
  titleDraft.value = activeTitle.value
  editingTitle.value = true
}

async function commitTitle() {
  if (!editingTitle.value) return
  editingTitle.value = false
  const next = titleDraft.value.trim()
  if (!next || next === activeTitle.value) return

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

  localImportError.value = ''
  drawerError.value = ''
  importingCloud.value = true
  try {
    const capturedView = workbenchRef.value ? workbenchRef.value.capture() : local.document
    const { deckId: newDeckId, skippedTypes } = await promoteLocalDeckToCloud({
      capturedView,
      title: local.title,
      ...(local.file ? { file: local.file } : {}),
      workspaceId: activeWorkspaceId.value,
      isEn: isEn.value,
      onStatus: (msg) => {
        statusBanner.value = msg
      },
    })
    const skippedNotice = skippedTypes.length
      ? `（已保留可编辑图层，跳过 ${skippedTypes.join('/')} 内嵌媒体）`
      : ''

    statusBanner.value = ''
    // 回读成功再清除本地画布，避免下载失败后丢掉尚可编辑的原稿。
    if (unmounted || store.state.localDeck !== local) return null
    await hydrateCloudWorkspace(newDeckId, false, local)
    if (unmounted || store.state.localDeck !== local) return null
    if (workspaceSnap.value?.deck.id !== newDeckId || !canvasSession)
      throw new Error('新文稿尚未加载，请重试。')
    store.openCloudDeck(newDeckId)
    flashBanner(
      isEn.value
        ? 'Synced to cloud deck — AI editing unlocked'
        : `已同步为云端文稿，可直接使用 AI 精修${skippedNotice}`
    )
    return newDeckId
  } catch (failure) {
    statusBanner.value = ''
    const msg = failure instanceof Error ? failure.message : '同步云端文稿失败'
    localImportError.value = msg
    drawerError.value = msg
    return null
  } finally {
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

async function hydrateCloudWorkspace(
  deckId: string,
  preserveDraft = true,
  promoting?: NonNullable<typeof store.state.localDeck>
) {
  const request = ++hydration
  const ownerId = session.me?.user.id
  const scope = activeWorkspaceId.value
  const valid = () =>
    request === hydration &&
    scope === activeWorkspaceId.value &&
    session.me?.user.id === ownerId &&
    !unmounted &&
    (promoting ? store.state.localDeck === promoting : store.state.deckId === deckId)
  if (!preserveDraft) drawerError.value = ''
  const [wsRes, conversation] = await Promise.all([
    api.request<WorkspaceSnapshot>(`/decks/${deckId}/workspace`, {
      schema: 'WorkspaceSnapshot',
      ...scopeParam(),
    }),
    readConversation(deckId, scope ?? undefined, valid).catch((failure) => {
      if (valid()) {
        if (isAccessDenied(failure)) {
          messages.value = []
          proposals.value = []
        }
        conversationError.value =
          failure instanceof Error ? failure.message : '对话读取失败，请重试。'
      }
      return null
    }),
  ])

  if (!valid()) return
  const snap = wsRes.data
  if (
    !ownerId ||
    snap.deck.ownerId !== ownerId ||
    snap.deck.id !== deckId ||
    snap.documentModel.deckId !== deckId
  )
    throw new Error('文稿或账号与请求不一致，请重新打开。')
  const clean = () => !canvasSession?.unsaved
  if (
    clean() &&
    (!canvasSession || snap.documentModel.contentRevision > contentRevision.value || !preserveDraft)
  ) {
    const recovered = canvasSession ? null : await readEditorRecovery(ownerId, deckId)
    if (!valid() || !clean()) return
    const draft =
      recovered?.edits.length || recovered?.saveRequest
        ? recovered
        : createEditorRecovery(ownerId, snap.documentModel)
    const model = draft.projected
    const resources = await loadDocumentResources(model, valid, {
      ...scopeParam(),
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
        return
      const nextDoc = toPptistDocument(model, resources.images, (model.pageSize.width * 96) / 72)
      const eligible = () =>
        !unmounted &&
        store.state.deckId === deckId &&
        session.me?.user.id === ownerId &&
        activeWorkspaceId.value === scope
      const nextSession = new CloudCanvasSession(draft, nextDoc, {
        eligible,
        ...scopeParam(),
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
  if (!valid()) return
  workspaceSnap.value = snap
  cloudTitle.value = snap.deck.title
  currentVersionId.value = snap.deck.currentVersionId
  if (conversation) {
    conversationError.value = ''
    messages.value = conversation.messages
    proposals.value = conversation.proposals
  }
  // 轮询不能覆盖用户在创作计划里尚未保存的输入。
  if (!preserveDraft || drawerTab.value !== 'outline') {
    if (snap.brief?.content) Object.assign(briefDraft, snap.brief.content)
    else briefDraft.topic = snap.deck.title
    outlinePages.value = snap.outline?.content.pages
      ? structuredClone(snap.outline.content.pages)
      : []
  }
  if (!preserveDraft) for (const id of snap.activeTaskIds) acceptTask(id)
  // 画布可以独立加载，轮询只有在对话和提案都已回读后才能确认最终游标。
  return conversation !== null
}

async function onDraftAdopted() {
  const deckId = store.state.deckId
  if (!deckId || replacingCanvas.value || loadError.value) return
  await hydrateCloudWorkspace(deckId, true)
}

async function reloadAfterWrite(deckId: string) {
  if (deckId !== store.state.deckId || unmounted) return
  if (canvasSession?.unsaved) throw new Error('请先保存当前编辑，再刷新文稿。')
  try {
    await hydrateCloudWorkspace(deckId, false)
  } catch (error) {
    if (!unmounted && deckId === store.state.deckId && !canvasSession?.unsaved) {
      loadError.value = error instanceof Error ? error.message : '重新加载文稿失败。'
      pptistDoc.value = null
    }
    throw error
  }
}

async function hydrateEditor() {
  resetTasks()
  hydration++
  loadError.value = ''
  actionError.value = ''
  canvasSession?.dispose()
  canvasSession = undefined
  syncingCanvas.value = false
  workspaceSnap.value = null
  releaseCloudResources?.()
  releaseCloudResources = undefined
  pptistDoc.value = null
  currentVersionId.value = null
  cloudTitle.value = ''
  pendingProposal.value = null
  messages.value = []
  drawerError.value = ''
  conversationError.value = ''
  localImportError.value = ''
  pendingMessage.value = null
  outgoing.value = ''
  chatDraft.value = ''
  targetScope.value = 'deck'
  sending.value = false
  proposals.value = []

  if (store.state.localDeck) {
    loadingWorkspace.value = false
    const local = store.state.localDeck
    pptistDoc.value = local.document
    slidesStore.setTitle(local.title)
    messages.value = []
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
  try {
    await hydrateCloudWorkspace(deckId, false)
    if (unmounted || store.state.deckId !== deckId || !pptistDoc.value) return

    if (session.me) {
      try {
        const recStore = conversationRecovery(session.me.user.id, deckId)
        const rec = recStore.read()
        pendingMessage.value = rec.pending
        pendingProposal.value = rec.pendingProposal
        if (rec.pendingProposal) await reconcileProposal()
        if (unmounted || store.state.deckId !== deckId) return
        if (rec.pending) {
          chatDraft.value = rec.pending.body.respondsToDecisionId
            ? rec.draft
            : rec.pending.body.text
          await retryMessage()
        } else if (rec.draft.trim()) {
          chatDraft.value = rec.draft
          recStore.save({ ...recStore.read(), draft: '' })
          rightMode.value = 'ai'
          drawerTab.value = 'copilot'
          copilotOpen.value = true
          void sendCopilotMessage()
        }
      } catch {
        // 忽略损坏的本地草稿记录
      }
    }
  } catch (failure) {
    if (unmounted || store.state.deckId !== deckId) return
    loadError.value = failure instanceof Error ? failure.message : '读取文稿失败。'
  } finally {
    if (store.state.deckId === deckId) loadingWorkspace.value = false
  }
}

async function switchDrawerTab(next: DrawerTab) {
  drawerTab.value = next
  drawerError.value = ''
  if (store.state.localDeck) return
  if (next === 'review') await loadReviewData()
  else if (next === 'versions') await loadVersions()
  else if (next === 'outline') await refreshBriefAndOutlineEtags()
}

async function retryMessage() {
  const command = pendingMessage.value
  const deckId = store.state.deckId
  if (!command || !deckId || sending.value || !session.me) return
  sending.value = true
  try {
    await deliverMessage(deckId, command, session.me.user.id)
  } finally {
    if (store.state.deckId === deckId) sending.value = false
  }
}

async function deliverMessage(deckId: string, command: PendingMessage, ownerId: string) {
  const recovery = conversationRecovery(ownerId, deckId)
  const valid = () => !unmounted && store.state.deckId === deckId && session.me?.user.id === ownerId
  const clear = () => {
    const record = recovery.read()
    if (record.pending?.key === command.key)
      recovery.save({
        ...record,
        pending: null,
        // draft 会在下次打开时自动发送，普通聊天草稿仅在核对回答期间暂存。
        draft: '',
        ...(command.answer ? {} : { attachments: [] }),
      })
    if (valid()) pendingMessage.value = null
  }
  drawerError.value = ''
  try {
    // 首次发送前保留完整正文和范围，超时后核对原命令。
    recovery.save({
      ...recovery.read(),
      pending: command,
      draft: command.answer ? chatDraft.value : '',
    })
    pendingMessage.value = command
    outgoing.value = command.body.text
    const accepted = await postMessage(deckId, command)
    clear()
    if (!valid()) return
    if (!command.body.respondsToDecisionId && chatDraft.value.trim() === command.body.text)
      chatDraft.value = ''
    if (command.body.respondsToDecisionId)
      pendingDecisions.value = pendingDecisions.value.filter(
        (dec) =>
          !command.answer?.items.some((item) => item.id === dec.decisionId) &&
          dec.decisionId !== command.body.respondsToDecisionId
      )
    if (!messages.value.some((item) => item.id === accepted.messageId)) {
      messages.value.push({
        id: accepted.messageId,
        role: 'user',
        text: command.body.text,
        deckId,
        createdAt: new Date().toISOString(),
        proposal: null,
      })
    }
    acceptTask(accepted.taskId)
  } catch (error) {
    if (!isOutcomeUnknown(error)) clear()
    if (valid()) {
      drawerError.value = error instanceof Error ? error.message : '消息未送达，请重试。'
      if (
        error instanceof ApiError &&
        error.code === 'CONVERSATION_DECISION_STALE' &&
        activeAgentTask.value
      ) {
        pendingDecisions.value = []
        drawerError.value = ''
        flashBanner(error.message)
        acceptTask(activeAgentTask.value.id)
      }
    }
  } finally {
    if (valid()) outgoing.value = ''
  }
}

async function sendCopilotMessage(answer?: AgentAnswer) {
  const text = answer
    ? answer.map(({ text }, i) => (answer.length === 1 ? text : `${i + 1}. ${text}`)).join('\n')
    : chatDraft.value.trim()
  if (
    !text ||
    sending.value ||
    pendingMessage.value ||
    importingCloud.value ||
    replacingCanvas.value ||
    !pptistDoc.value
  )
    return
  const selectedIndex = slidesStore.slideIndex
  const selected = !answer && targetScope.value === 'page'
  // 点击发送时固定画布身份，保存和回读过程中用户仍可切页。
  const selectedId = selected ? slidesStore.slides[selectedIndex]?.id : undefined
  const originalSession = canvasSession
  sending.value = true
  drawerError.value = ''
  const local = store.state.localDeck
  const initial = store.state.deckId
  let deckId = initial
  try {
    deckId = await ensureCloudDeck()
    if (!deckId || unmounted || !session.me || store.state.deckId !== deckId) return
    const ownerId = session.me.user.id
    const scope = activeWorkspaceId.value
    await flushCloudCanvasEdits()
    const workspace = (
      await api.request<WorkspaceSnapshot>(`/decks/${deckId}/workspace`, {
        schema: 'WorkspaceSnapshot',
        ...scopeParam(),
      })
    ).data
    if (
      unmounted ||
      store.state.deckId !== deckId ||
      session.me?.user.id !== ownerId ||
      scope !== activeWorkspaceId.value
    )
      return
    const selectedPage =
      selected && selectedId
        ? originalSession
          ? originalSession.cloudSlideId(selectedId)
          : workspace.documentModel.slideOrder[selectedIndex]
        : undefined
    if (selected && !selectedPage) throw new Error('当前页已不存在，请重新选择。')
    const attachments = answer
      ? []
      : conversationRecovery(ownerId, deckId)
          .read()
          .attachments.map((item) => item.assetId)
    const command = createMessage(
      workspace.documentModel,
      text,
      selectedPage,
      scope ?? undefined,
      answer,
      attachments
    )
    await deliverMessage(deckId, command, ownerId)
  } catch (failure) {
    if (!unmounted && (store.state.deckId === deckId || (local && local === store.state.localDeck)))
      drawerError.value = failure instanceof Error ? failure.message : '发送失败，请重试。'
  } finally {
    if (store.state.deckId === deckId || (local && local === store.state.localDeck))
      sending.value = false
  }
}

watch(
  [() => store.state.deckId, () => store.state.localDeck],
  ([nextDeckId, nextLocal], [prevDeckId, prevLocal]) => {
    // ensureCloudDeck 内部已完成 hydrateCloudWorkspace，避免重复闪烁重载
    if (!nextLocal && prevLocal && nextDeckId && workspaceSnap.value?.deck.id === nextDeckId) {
      return
    }
    if (nextDeckId !== prevDeckId || nextLocal !== prevLocal) {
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
