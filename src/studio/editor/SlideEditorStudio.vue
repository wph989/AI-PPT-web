<template>
  <div class="flex h-dvh w-full flex-col overflow-hidden bg-background">
    <!-- 48px Aurora Frosted Studio Topbar -->
    <header
      class="studio-subhero-teal flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border px-3.5 select-none"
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

        <span class="text-border-strong">/</span>

        <!-- Inline Editable Title -->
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
          <span class="max-w-[320px] truncate text-[13.5px] font-semibold text-foreground">
            {{ activeTitle }}
          </span>
          <Pencil
            class="size-3 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100"
          />
        </button>

        <CapabilityBadge v-if="pptistDoc" :tone="store.state.localDeck ? 'amber' : 'teal'" dot>
          {{
            store.state.localDeck
              ? isEn
                ? `Local PPTX · ${store.state.localDeck.document.slides.length} slides`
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
        <span
          v-else-if="statusBanner"
          class="hidden text-[11.5px] text-teal-700 lg:inline dark:text-teal-300"
        >
          {{ statusBanner }}
        </span>
      </div>

      <!-- Right Studio Controls: Theme / Present / Save Snapshot / Cloud Import / Export PPTX / Design / AI Copilot -->
      <div class="flex items-center gap-1.5">
        <button
          type="button"
          :aria-label="isDark ? '切换浅色模式' : '切换暗色模式'"
          class="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg border border-border bg-card/85 text-muted-foreground transition-all hover:border-teal-600/40 hover:text-foreground active:scale-95"
          @click="toggleTheme($event)"
        >
          <Sun v-if="isDark" class="size-3.5 text-amber-400" />
          <Moon v-else class="size-3.5 text-teal-700" />
        </button>

        <Button
          variant="outline"
          size="sm"
          class="h-8 text-[12px]"
          :disabled="!pptistDoc || importingCloud"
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
    >
      <span role="alert" class="break-all">{{ actionError }}</span>
      <Button size="xs" variant="ghost" @click="actionError = ''">{{
        isEn ? 'Dismiss' : '关闭'
      }}</Button>
    </div>

    <!-- Main PPTist Canvas + Unified Right Studio Drawer (Fused AI Studio + Native Design Inspector) -->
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

      <!-- Unified Collapsible Right Studio Drawer (Always in DOM via v-show for Teleport stability) -->
      <aside
        v-show="copilotOpen && !!pptistDoc"
        class="flex w-[368px] shrink-0 flex-col border-l border-border bg-card/98 shadow-[-10px_0_30px_-18px_rgba(15,23,42,0.14)]"
      >
        <!-- Mode Header (Available for both Cloud Decks AND Local Imported PPTX) -->
        <div class="studio-subhero-teal border-b border-border px-3 pt-2.5 pb-2 space-y-2">
          <div class="flex items-center justify-between gap-2">
            <div class="inline-flex rounded-lg border border-border bg-card/85 p-0.5">
              <button
                type="button"
                :class="[
                  'inline-flex h-6.5 cursor-pointer items-center gap-1 rounded-md px-2.5 text-[11.5px] font-semibold transition-all',
                  rightMode === 'ai'
                    ? 'bg-teal-700 text-white shadow-2xs dark:bg-teal-400 dark:text-slate-950'
                    : 'text-muted-foreground hover:text-foreground',
                ]"
                @click="rightMode = 'ai'"
              >
                <Sparkles class="size-3" />
                <span>{{ isEn ? 'AI Studio' : 'AI 创作与审校工作台' }}</span>
              </button>
              <button
                type="button"
                :class="[
                  'inline-flex h-6.5 cursor-pointer items-center gap-1 rounded-md px-2.5 text-[11.5px] font-semibold transition-all',
                  rightMode === 'design'
                    ? 'bg-teal-700 text-white shadow-2xs dark:bg-teal-400 dark:text-slate-950'
                    : 'text-muted-foreground hover:text-foreground',
                ]"
                @click="rightMode = 'design'"
              >
                <Palette class="size-3" />
                <span>{{ isEn ? 'Slide & Object' : '版式与元素属性' }}</span>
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
            class="grid grid-cols-4 gap-1 rounded-xl border border-border bg-card/85 p-0.5"
          >
            <button
              v-for="tab in studioTabs"
              :key="tab.key"
              type="button"
              :class="[
                'h-7 cursor-pointer rounded-lg text-[11.5px] font-medium transition-all',
                drawerTab === tab.key
                  ? 'bg-teal-700 text-white shadow-2xs dark:bg-teal-400 dark:text-slate-950'
                  : 'text-muted-foreground hover:text-foreground',
              ]"
              @click="switchDrawerTab(tab.key)"
            >
              {{ tab.label }}
            </button>
          </div>
        </div>

        <!-- Native PPTist Design / Object Inspector Slot (Teleported from PptistWorkbench) -->
        <div
          id="studio-pptist-inspector"
          v-show="rightMode === 'design'"
          class="cloud-pptist flex min-h-0 flex-1 flex-col overflow-hidden"
        />

        <template v-if="rightMode === 'ai'">
          <Alert v-if="drawerError" tone="error" class="mx-3 mt-2.5 mb-0">{{ drawerError }}</Alert>

          <!-- Local Imported PPTX Cloud Sync Hint Banner -->
          <div
            v-if="store.state.localDeck"
            class="mx-3 mt-2.5 rounded-xl border border-teal-600/25 bg-teal-50/60 px-3 py-2 text-[11.5px] text-teal-900 dark:bg-teal-950/30 dark:text-teal-200"
          >
            {{
              session.me
                ? isEn
                  ? 'Local PPTX ready — sending any AI instruction automatically syncs slides to your cloud deck.'
                  : '当前为导入本地文稿：直接发送下方 AI 指令，系统将自动转存云端文稿并立即执行 AI 改稿。'
                : isEn
                  ? 'Sign in to enable AI slide editing & grounding on this imported PPTX.'
                  : '登录后即可对当前导入的本地 PPTX 使用 AI 对话精修、大纲重构与质量审查。'
            }}
          </div>

          <!-- Drawer Body with Smooth Pane Transition -->
          <div class="flex min-h-0 flex-1 flex-col overflow-hidden">
            <Transition name="studio-pane" mode="out-in">
              <!-- TAB 1: AI Copilot Conversation -->
              <div v-if="drawerTab === 'copilot'" key="copilot" class="flex h-full flex-col">
                <div class="flex-1 space-y-3 overflow-y-auto p-3.5">
                  <div
                    v-if="!messages.length && !activeAgentTask"
                    v-spotlight
                    class="rounded-2xl border border-teal-600/20 bg-gradient-to-br from-teal-50/70 via-card to-sky-50/60 p-4 space-y-2.5 dark:from-teal-950/30 dark:via-card dark:to-sky-950/25"
                  >
                    <div class="text-[12.5px] font-semibold text-foreground">
                      {{ isEn ? 'Grounded Slide Copilot' : '知识驱动的幻灯片对话精修' }}
                    </div>
                    <p class="text-[12px] leading-relaxed text-muted-foreground">
                      {{
                        isEn
                          ? 'Ask AI to rewrite imported slides, add new pages, refine visual hierarchy, or verify citations.'
                          : '支持对导入的本地 PPT 或云端文稿直接下达自然语言指令：润色当前页文案、扩充新页面、重构版式层次或关联知识库数据。'
                      }}
                    </p>
                    <div class="flex flex-wrap gap-1.5 pt-1">
                      <button
                        v-for="quick in quickCopilotChips"
                        :key="quick"
                        type="button"
                        class="cursor-pointer rounded-full border border-teal-600/25 bg-white/85 px-2.5 py-1 text-[11px] font-medium text-teal-900 transition-all hover:border-teal-600/50 hover:bg-white dark:bg-white/[0.06] dark:text-teal-200"
                        @click="chatDraft = quick"
                      >
                        {{ quick }}
                      </button>
                    </div>
                  </div>

                  <!-- Conversation Messages -->
                  <div
                    v-for="msg in messages"
                    :key="msg.id"
                    :class="[
                      'rounded-2xl px-3.5 py-2.5 text-[12.5px] leading-relaxed shadow-2xs',
                      msg.role === 'user'
                        ? 'ml-6 bg-gradient-to-br from-teal-700 to-sky-700 text-white'
                        : 'mr-3 border border-border bg-secondary/45 text-foreground',
                    ]"
                  >
                    <div class="whitespace-pre-wrap break-words">{{ msg.text }}</div>
                  </div>

                  <!-- Active AI Task Status Card -->
                  <div
                    v-if="activeAgentTask && !isTaskFinished(activeAgentTask)"
                    class="rounded-2xl border border-teal-600/25 bg-secondary/35 p-3 space-y-2 text-[12px]"
                  >
                    <div class="flex items-center justify-between gap-2">
                      <span class="inline-flex items-center gap-1.5 font-semibold text-foreground">
                        <RefreshCw class="size-3.5 animate-spin text-teal-600 dark:text-teal-400" />
                        {{ agentTaskStatusText }}
                      </span>
                      <CapabilityBadge tone="teal">{{ activeAgentTask.state }}</CapabilityBadge>
                    </div>
                  </div>

                  <!-- Live SVG-to-Native Slide Draft Handoff -->
                  <PageDraftHandoff
                    v-if="activeAgentTask && !isTaskFinished(activeAgentTask) && store.state.deckId"
                    :deck-id="store.state.deckId"
                    :task="activeAgentTask"
                    :workspace-id="activeWorkspaceId ?? undefined"
                    @adopted="onDraftAdopted()"
                  />

                  <!-- Pending Clarifying Decisions from Agent -->
                  <div
                    v-for="dec in pendingDecisions"
                    :key="dec.decisionId"
                    class="rounded-2xl border border-amber-500/35 bg-amber-50/60 p-3 space-y-2 text-[12px] dark:bg-amber-950/25"
                  >
                    <div class="font-semibold text-foreground">{{ dec.message }}</div>
                    <div v-if="dec.options.length" class="flex flex-wrap gap-1.5">
                      <Button
                        v-for="opt in dec.options"
                        :key="opt"
                        size="xs"
                        variant="outline"
                        :disabled="sending"
                        @click="answerDecision(dec, opt)"
                      >
                        {{ opt }}
                      </Button>
                    </div>
                  </div>

                  <!-- Pending AI Edit Proposals (One-Click Apply to Canvas) -->
                  <div
                    v-for="prop in actionableProposals"
                    :key="prop.id"
                    class="rounded-2xl border border-teal-600/30 bg-card p-3 space-y-2 shadow-2xs text-[12px]"
                  >
                    <div class="flex items-center justify-between gap-2">
                      <span class="font-semibold text-foreground">
                        {{
                          prop.summary || (isEn ? 'AI Slide Edit Proposal' : 'AI 修改提案待确认')
                        }}
                      </span>
                      <CapabilityBadge tone="amber">
                        {{ isEn ? 'Confirm' : '待应用' }}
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
                </div>

                <!-- Copilot Composer with Deck vs Current-Slide Scope Toggle -->
                <form
                  class="border-t border-border bg-secondary/20 p-3 space-y-2"
                  @submit.prevent="sendCopilotMessage()"
                >
                  <div class="composer-surface p-2.5">
                    <textarea
                      v-model="chatDraft"
                      rows="2"
                      :placeholder="
                        isEn
                          ? 'Instruct AI to edit current slide or whole deck… (Ctrl+Enter)'
                          : '输入针对当前页或整稿的 AI 编辑指令…（Ctrl + Enter 发送）'
                      "
                      class="w-full resize-none bg-transparent text-[12.5px] text-foreground placeholder:text-muted-foreground outline-none"
                      @keydown.ctrl.enter.prevent="sendCopilotMessage()"
                      @keydown.meta.enter.prevent="sendCopilotMessage()"
                    />
                    <div class="mt-1.5 flex items-center justify-between gap-2">
                      <div
                        class="inline-flex items-center rounded-lg border border-border bg-card p-0.5 text-[11px]"
                      >
                        <button
                          type="button"
                          :class="[
                            'cursor-pointer rounded-md px-2 py-0.5 font-medium transition-colors',
                            targetScope === 'deck'
                              ? 'bg-teal-600/15 text-teal-800 font-semibold dark:text-teal-200'
                              : 'text-muted-foreground hover:text-foreground',
                          ]"
                          @click="targetScope = 'deck'"
                        >
                          {{ isEn ? 'All Slides' : '整份文稿' }}
                        </button>
                        <button
                          type="button"
                          :class="[
                            'cursor-pointer rounded-md px-2 py-0.5 font-medium transition-colors',
                            targetScope === 'page'
                              ? 'bg-teal-600/15 text-teal-800 font-semibold dark:text-teal-200'
                              : 'text-muted-foreground hover:text-foreground',
                          ]"
                          @click="targetScope = 'page'"
                        >
                          {{
                            isEn
                              ? `Slide ${slidesStore.slideIndex + 1}`
                              : `当前第 ${slidesStore.slideIndex + 1} 页`
                          }}
                        </button>
                      </div>

                      <button
                        type="submit"
                        :disabled="
                          sending || importingCloud || replacingCanvas || !chatDraft.trim()
                        "
                        class="btn-aurora inline-flex h-7.5 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-[12px] font-semibold disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Sparkles class="size-3" />
                        <span>{{
                          importingCloud
                            ? isEn
                              ? 'Syncing…'
                              : '同步中…'
                            : sending
                              ? isEn
                                ? 'Sending…'
                                : '发送中…'
                              : isEn
                                ? 'Send'
                                : '发送指令'
                        }}</span>
                      </button>
                    </div>
                  </div>
                </form>
              </div>

              <!-- TAB 2-4: Brief/Outline, Citations/QualityCheck & Version Snapshots -->
              <SlideEditorSideTabs
                v-else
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
                  outlinePages[$event.index] &&
                  Object.assign(outlinePages[$event.index]!, $event.patch)
                "
                @save-outline="saveOutline()"
                @run-quality-check="runQualityCheck()"
                @refresh-review="loadReviewData()"
                @save-version="saveCloudVersion(drawerTab === 'versions')"
                @restore-version="restoreVersion($event)"
              />
            </Transition>
          </div>
        </template>
      </aside>
    </div>
  </div>
</template>

<script setup lang="ts">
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
import type {
  AgentMissingDecision,
  AgentPlanSummary,
  Deck,
  Message,
  MessageAccepted,
  Proposal,
  ProposalList,
  Task,
  WorkspaceSnapshot,
} from '@aippt/protocol/types'
import { indexElements } from '@aippt/protocol/model'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import useExport from '@/hooks/useExport'
import { conversationRecovery } from '@/modules/authoring/conversation-recovery'
import { useProposalApplication } from '@/modules/authoring/use-proposal-application'
import { readEditorRecovery } from '@/modules/editor/editor-recovery'
import { createEditorRecovery } from '@/modules/editor/save-queue'
import { CloudCanvasSession } from './cloud-canvas-session'
import { exportCreateActions } from '@/modules/exports/export-state'
import { publishBrowserExport } from '@/modules/exports/use-browser-export'
import { isTaskFinished } from '@/modules/authoring/task-state'
import { loadDocumentResources } from '@/modules/editor/document-resources'
import { toPptistDocument, type PptistDocument } from '@/modules/editor/pptist-adapter'
import { saveLocalCanvas } from '@/modules/exports/local-canvas'
import { blankLocalPptistDocument } from '@/modules/exports/local-document'
import { useLocale } from '@/modules/i18n'
import { useSession } from '@/modules/identity/session'
import { api } from '@/modules/shared/api'
import { pollWhile } from '@/modules/shared/wait-until'
import { useTheme } from '@/modules/shell/use-theme'
import { useWorkspaceScope } from '@/modules/shell/workspace-scope'
import PptistWorkbench from '@/PptistWorkbench.vue'
import { useScreenStore, useSlidesStore } from '@/store'
import { vSpotlight } from '../directives/v-spotlight'
import CapabilityBadge from '../components/CapabilityBadge.vue'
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
const { isDark, toggleTheme } = useTheme()
const screenStore = useScreenStore()
const slidesStore = useSlidesStore()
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

const pendingDecisions = ref<AgentMissingDecision[]>([])
const activeAgentTask = shallowRef<Task | null>(null)
const chatDraft = ref('')
const targetScope = ref<'deck' | 'page'>('deck')
const sending = ref(false)
let taskPollTimer: number | undefined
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
  { key: 'copilot' as DrawerTab, label: isEn.value ? 'Copilot' : 'AI 助手' },
  { key: 'outline' as DrawerTab, label: isEn.value ? 'Outline' : '大纲简报' },
  { key: 'review' as DrawerTab, label: isEn.value ? 'Review' : '溯源质检' },
  { key: 'versions' as DrawerTab, label: isEn.value ? 'Versions' : '历史版本' },
])

const quickCopilotChips = computed(() =>
  store.state.localDeck
    ? isEn.value
      ? ['Polish current slide copy & layout', 'Add an executive summary slide', 'Expand takeaways']
      : ['精炼当前页文案与排版层次', '新增一页核心结论摘要页', '优化全稿大纲逻辑与标题']
    : isEn.value
      ? ['Generate 8-slide executive deck', 'Refine current slide layout', 'Extract key metrics']
      : ['生成 8 页结构化汇报幻灯片', '精炼本页视觉层次与要点', '根据知识库补充核心数据']
)

const activeTitle = computed(
  () =>
    store.state.localDeck?.title ||
    cloudTitle.value ||
    (isEn.value ? 'Untitled Presentation' : '未命名演示文稿')
)

const isCanvasReadOnly = computed(
  () => !!workspaceSnap.value && workspaceSnap.value?.writeControl.mode !== 'editable'
)

const agentTaskStatusText = computed(() => {
  const t = activeAgentTask.value
  if (!t) return ''
  if (t.waitReason === 'frontend_conversion') {
    return isEn.value ? 'Rendering & adopting slide layout…' : '正在将 AI 页面版式写入演示画布…'
  }
  if (t.waitReason === 'user_decision') {
    return isEn.value ? 'Waiting for your confirmation…' : '等待您确认下方创作选项…'
  }
  if (t.state === 'queued') {
    return isEn.value ? 'Queued for AI execution…' : 'AI 任务已入队，即将开始…'
  }
  return isEn.value ? 'AI is analyzing & editing slides…' : 'AI 正在分析并编辑幻灯片…'
})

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

function flashBanner(text: string) {
  statusBanner.value = text
  window.setTimeout(() => {
    if (statusBanner.value === text) statusBanner.value = ''
  }, 3600)
}

function clearTimers() {
  if (taskPollTimer !== undefined) {
    window.clearTimeout(taskPollTimer)
    taskPollTimer = undefined
  }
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

function startSlideshow() {
  screenStore.setScreening(true)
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
  const [wsRes, msgRes, propRes] = await Promise.all([
    api.request<WorkspaceSnapshot>(`/decks/${deckId}/workspace`, {
      schema: 'WorkspaceSnapshot',
      ...scopeParam(),
    }),
    api
      .request<{ items: Message[] }>(`/decks/${deckId}/messages?limit=50`, scopeParam())
      .catch(() => ({ data: { items: [] as Message[] } })),
    api
      .request<ProposalList>(`/decks/${deckId}/proposals?limit=50`, {
        schema: 'ProposalList',
        ...scopeParam(),
      })
      .catch(() => ({ data: { items: [] as Proposal[] } })),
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
  messages.value = msgRes.data.items
  proposals.value = propRes.data.items

  if (snap.brief?.content) {
    Object.assign(briefDraft, snap.brief.content)
  } else {
    briefDraft.topic = snap.deck.title
  }
  outlinePages.value = snap.outline?.content.pages
    ? structuredClone(snap.outline.content.pages)
    : []

  // 自动绑定进行中的 AI 任务
  if (!activeAgentTask.value && snap.activeTaskIds.length) {
    for (const tid of snap.activeTaskIds) {
      try {
        const t = (await api.request<Task>(`/tasks/${tid}`, { schema: 'Task', ...scopeParam() }))
          .data
        if (!valid()) return
        if (t.capability === 'agent.execute' && t.deckId === deckId && !isTaskFinished(t)) {
          bindAgentTask(t)
          break
        }
      } catch {
        // 忽略无权或已清理任务
      }
    }
  }
}

function bindAgentTask(task: Task) {
  activeAgentTask.value = task
  scheduleAgentTaskPoll()
}

function scheduleAgentTaskPoll() {
  if (unmounted) return
  if (taskPollTimer !== undefined) window.clearTimeout(taskPollTimer)
  if (!activeAgentTask.value || isTaskFinished(activeAgentTask.value)) return
  taskPollTimer = window.setTimeout(() => void pollAgentTask(), 1800)
}

async function pollAgentTask() {
  const currentTask = activeAgentTask.value
  const deckId = store.state.deckId
  if (!currentTask || !deckId || unmounted) return
  try {
    const updated = (
      await api.request<Task>(`/tasks/${currentTask.id}`, { schema: 'Task', ...scopeParam() })
    ).data
    if (unmounted || store.state.deckId !== deckId || activeAgentTask.value !== currentTask) return
    activeAgentTask.value = updated

    if (!isTaskFinished(updated) && updated.planVersion !== null) {
      try {
        const plan = (
          await api.request<AgentPlanSummary>(`/decks/${deckId}/plans/${updated.planVersion}`, {
            schema: 'AgentPlanSummary',
            ...scopeParam(),
          })
        ).data
        pendingDecisions.value = plan.pendingDecisions.filter((d) => d.status === 'waiting')
      } catch {
        pendingDecisions.value = []
      }
    } else {
      pendingDecisions.value = []
    }

    if (unmounted || store.state.deckId !== deckId) return
    if (!replacingCanvas.value && !loadError.value) await hydrateCloudWorkspace(deckId, true)

    if (isTaskFinished(updated)) {
      if (updated.state === 'failed' && updated.error?.message) {
        drawerError.value = updated.error.message
      } else if (updated.state === 'succeeded') {
        flashBanner(isEn.value ? 'AI slide update completed' : 'AI 幻灯片创作与修改已完成')
      }
      return
    }
  } catch {
    // 忽略瞬时轮询波动
  }
  scheduleAgentTaskPoll()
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
  clearTimers()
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
  localImportError.value = ''
  activeAgentTask.value = null
  pendingDecisions.value = []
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
        pendingProposal.value = rec.pendingProposal
        if (rec.pendingProposal) await reconcileProposal()
        if (unmounted || store.state.deckId !== deckId) return
        if (rec.draft.trim()) {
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

async function answerDecision(decision: AgentMissingDecision, optionText: string) {
  await sendCopilotMessage({ decision, text: optionText })
}

async function sendCopilotMessage(decisionAnswer?: {
  decision: AgentMissingDecision
  text: string
}) {
  const text = (decisionAnswer?.text ?? chatDraft.value).trim()
  if (!text || sending.value || importingCloud.value || replacingCanvas.value || !pptistDoc.value)
    return

  // 本地导入 PPTX 在发送 AI 指令时自动无缝升级为云端文稿并接着执行指令
  const rememberedSlideIdx = slidesStore.slideIndex
  const deckId = (await ensureCloudDeck()) ?? store.state.deckId
  if (!deckId) return

  sending.value = true
  drawerError.value = ''
  try {
    await flushCloudCanvasEdits()
    const wsRes = await api.request<WorkspaceSnapshot>(`/decks/${deckId}/workspace`, {
      schema: 'WorkspaceSnapshot',
      ...scopeParam(),
    })
    const model = wsRes.data.documentModel

    const activeSlideIdx = Math.min(
      Math.max(0, slidesStore.slideIndex || rememberedSlideIdx),
      Math.max(0, model.slideOrder.length - 1)
    )
    const selectedSlideId =
      !decisionAnswer && targetScope.value === 'page' ? model.slideOrder[activeSlideIdx] : undefined

    const accepted = await api.request<MessageAccepted>(`/decks/${deckId}/messages`, {
      method: 'POST',
      idempotencyKey: crypto.randomUUID(),
      schema: 'MessageAccepted',
      ...scopeParam(),
      body: {
        clientMessageId: crypto.randomUUID(),
        text,
        intentHint: 'auto',
        attachmentIds: [],
        ...(decisionAnswer
          ? {
              respondsToDecisionId: decisionAnswer.decision.decisionId,
              decisionBasisHash: decisionAnswer.decision.basisHash,
            }
          : {}),
        target: selectedSlideId ? { scope: 'page', pageIds: [selectedSlideId] } : { scope: 'deck' },
        basis: {
          contentRevision: model.contentRevision,
          elementRevisions: [...indexElements(model).values()]
            .filter(({ page }) => !selectedSlideId || page.slideId === selectedSlideId)
            .map(({ element }) => ({
              elementId: element.elementId,
              elementRevision: element.elementRevision,
            })),
          structureRevision: model.structureRevision,
          environmentRevision: model.environmentRevision,
        },
      },
    })

    if (!decisionAnswer) chatDraft.value = ''

    await hydrateCloudWorkspace(deckId, true)
    try {
      const task = (
        await api.request<Task>(`/tasks/${accepted.data.taskId}`, {
          schema: 'Task',
          ...scopeParam(),
        })
      ).data
      bindAgentTask(task)
    } catch {
      // 无法直接读任务时依赖工作区刷新
    }
  } catch (failure) {
    drawerError.value =
      failure instanceof Error ? failure.message : '发送指令失败，请先在设置中绑定可用模型'
  } finally {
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
  clearTimers()
})
</script>
