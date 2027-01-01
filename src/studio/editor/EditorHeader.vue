<template>
  <header
    class="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-3.5 select-none"
    :inert="screening || undefined"
  >
    <div class="flex min-w-0 items-center gap-2">
      <button
        type="button"
        class="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-medium text-muted-foreground transition-all hover:bg-white/80 hover:text-foreground active:scale-95 dark:hover:bg-white/[0.08]"
        :disabled="replacingCanvas || importingCloud"
        @click="emit('back', 'home')"
      >
        <ArrowLeft class="size-3.5" aria-hidden="true" />
        <span>{{ isEn ? 'Studio' : '返回主页' }}</span>
      </button>

      <button
        v-if="store.state.deckId"
        type="button"
        class="h-8 cursor-pointer whitespace-nowrap rounded-lg px-2 text-[12.5px] font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
        :disabled="replacingCanvas || importingCloud"
        @click="emit('back', 'chat')"
      >
        {{ isEn ? 'Chat' : '通用对话' }}
      </button>
      <span aria-hidden="true" class="text-border-strong">/</span>
      <form v-if="editingTitle" class="flex items-center gap-1.5" @submit.prevent="commitTitle()">
        <input
          v-model="titleDraft"
          autofocus
          maxlength="160"
          class="h-7 w-64 rounded-lg border border-blue-600 bg-card px-2.5 text-[13px] font-medium text-foreground outline-none"
          @blur="commitTitle()"
          @keydown.esc.prevent="editingTitle = false"
        />
      </form>
      <button
        v-else
        type="button"
        class="group inline-flex min-w-0 cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-left transition-colors hover:bg-white/70 dark:hover:bg-white/[0.06]"
        :title="isEn ? 'Click to rename' : '点击重命名文稿'"
        :disabled="!ready || replacingCanvas"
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

      <CapabilityBadge v-if="ready" :tone="store.state.localDeck ? 'amber' : 'teal'" dot>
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
        class="hidden min-h-7 cursor-pointer items-center gap-1.5 rounded-md px-2 text-[11.5px] font-medium text-blue-800 hover:bg-white/70 lg:inline-flex dark:text-blue-200 dark:hover:bg-white/[0.06]"
        @click="emit('openConversation')"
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
        class="hidden text-[11.5px] text-blue-700 lg:inline dark:text-blue-300"
      >
        {{ statusBanner }}
      </span>
    </div>

    <div class="flex items-center gap-1.5">
      <button
        type="button"
        :aria-label="toggleLabel"
        :title="toggleLabel"
        class="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg border border-border bg-card/85 text-muted-foreground transition-all hover:border-blue-600/40 hover:text-foreground active:scale-95"
        @click="toggleTheme($event)"
      >
        <Sun v-if="isDark" class="size-3.5 text-amber-400" />
        <Moon v-else class="size-3.5 text-blue-700" />
      </button>

      <Button
        ref="presentButton"
        variant="outline"
        size="sm"
        class="h-8 text-[12px]"
        :disabled="!ready || !hasSlides || importingCloud || replacingCanvas"
        @click="startSlideshow()"
      >
        <Play class="size-3.5 text-blue-600 dark:text-blue-400" />
        {{ isEn ? 'Present' : '全屏放映' }}
      </Button>

      <Button
        v-if="store.state.localDeck"
        variant="outline"
        size="sm"
        class="h-8 text-[12px]"
        :disabled="importingCloud || !ready"
        @click="emit('saveImported')"
      >
        <CloudUpload class="size-3.5 text-blue-600 dark:text-blue-400" />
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
        variant="outline"
        size="sm"
        class="h-8 text-[12px]"
        :disabled="exporting || importingCloud || !ready || replacingCanvas || !!exportPermission"
        :title="exportPermission || undefined"
        :aria-description="exportPermission || undefined"
        :class="{ 'disabled:pointer-events-auto disabled:cursor-not-allowed': exportPermission }"
        @click="emit('exportPptx')"
      >
        <Download class="size-3.5 text-emerald-600 dark:text-emerald-400" />
        {{ exporting ? (isEn ? 'Exporting…' : '导出中…') : isEn ? 'Export PPTX' : '导出 PPTX' }}
      </Button>

      <button
        type="button"
        :class="[
          'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium transition-all active:scale-96',
          copilotOpen && rightMode === 'design'
            ? 'border border-blue-600/45 bg-blue-500/12 text-blue-800 font-semibold dark:text-blue-200'
            : 'border border-border bg-card text-foreground hover:border-blue-600/40',
        ]"
        @click="emit('toggleMode', 'design')"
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
            : 'border border-border bg-card text-foreground hover:border-blue-600/40',
        ]"
        @click="emit('toggleMode', 'ai')"
      >
        <Sparkles class="size-3.5" />
        <span>{{ isEn ? 'AI Studio' : 'AI 协作台' }}</span>
      </button>
    </div>
  </header>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import {
  ArrowLeft,
  CloudUpload,
  Download,
  Moon,
  Palette,
  Pencil,
  Play,
  RefreshCw,
  Sparkles,
  Sun,
} from '@lucide/vue'
import type { Task } from '@aippt/protocol/types'
import { isTaskFinished } from '@/modules/authoring/task-state'
import { useTheme } from '@/modules/shell/use-theme'
import Button from '@/components/ui/Button.vue'
import CapabilityBadge from '../components/CapabilityBadge.vue'
import { useStudioStore } from '../state/studio-store'
import { usePresentation } from './use-presentation'

const props = defineProps<{
  isEn: boolean
  activeTitle: string
  contentRevision: number
  ready: boolean
  syncingCanvas: boolean
  importingCloud: boolean
  replacingCanvas: boolean
  exporting: boolean
  exportPermission: string
  localImportError: string
  statusBanner: string
  activeAgentTask?: Task | null
  generating: boolean
  copilotOpen: boolean
  rightMode: 'ai' | 'design'
}>()
const emit = defineEmits<{
  back: [destination: 'home' | 'chat']
  rename: [title: string]
  openConversation: []
  saveImported: []
  exportPptx: []
  toggleMode: [mode: 'ai' | 'design']
}>()
const store = useStudioStore()
const { isDark, toggleLabel, toggleTheme } = useTheme()
const { screening, hasSlides, presentButton, startSlideshow } = usePresentation()
const editingTitle = ref(false)
const titleDraft = ref('')
function startEditTitle() {
  titleDraft.value = props.activeTitle
  editingTitle.value = true
}
function commitTitle() {
  // 表单提交也会触发失焦，保存时只发送一次新标题。
  if (!editingTitle.value) return
  editingTitle.value = false
  const next = titleDraft.value.trim()
  if (next && next !== props.activeTitle) emit('rename', next)
}
</script>
