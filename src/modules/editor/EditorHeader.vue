<template>
  <header
    class="editor-heading flex h-12 shrink-0 items-center justify-between gap-2 border-b border-border bg-card px-3.5"
  >
    <!-- 左侧：返回、文稿标题、云端保存状态与保存操作 -->
    <div class="flex min-w-0 flex-1 items-center gap-2">
      <Button
        variant="ghost"
        size="sm"
        class="shrink-0 px-2 text-[var(--text-secondary)] hover:text-foreground"
        :disabled="!!model.backReason"
        :title="model.backReason || translate('editor.back')"
        :aria-label="translate('editor.back')"
        @click="emit('back')"
      >
        <ArrowLeft class="size-4" aria-hidden="true" />
        <span class="hidden xl:inline">{{ translate('navigation.home') }}</span>
      </Button>

      <Separator orientation="vertical" class="h-4 shrink-0" />

      <!-- 焦点在标题上时按 Esc 离开编辑器；画布里的 Esc 仍然只是取消选择。 -->
      <h1
        id="editor-title"
        :title="model.title"
        tabindex="-1"
        class="m-0 max-w-[200px] xl:max-w-[280px] 2xl:max-w-[380px] truncate text-[13.5px] font-semibold tracking-[-0.01em] text-foreground focus:outline-none"
        @keydown.esc.prevent="emit('back')"
      >
        {{ model.title || translate('editor.unnamed') }}
      </h1>

      <Badge
        tone="neutral"
        effect="soft"
        class="editor-status-pill shrink-0 px-2 py-0.5 text-[11px] tabular-nums"
        :role="readonlyMode ? undefined : 'status'"
      >
        <span :key="model.status" class="studio-status-text">{{ model.status }}</span>
      </Badge>

      <div
        v-if="!readonlyMode"
        class="flex shrink-0 items-center gap-1 ml-1"
        role="group"
        :aria-label="translate('editor.savingGroup')"
      >
        <Button
          size="xs"
          variant="secondary"
          :disabled="!!model.saveReason"
          :title="model.saveReason || translate('editor.saveContentHint')"
          @click="emit('save', false)"
        >
          {{ model.pending ? translate('editor.reconcileSave') : translate('editor.saveContent') }}
        </Button>
        <Button
          ref="versionButton"
          variant="outline"
          size="xs"
          :disabled="!!model.versionReason"
          :title="model.versionReason || translate('editor.saveVersionHint')"
          @click="emit('save', true)"
        >
          {{
            model.versionPending
              ? translate('editor.reconcileVersion')
              : translate('editor.saveVersion')
          }}
        </Button>
      </div>
    </div>

    <!-- 中间：创作主区三态切换（幻灯片画布 / 大纲与简报 / 溯源与引用） -->
    <nav
      v-if="stageView"
      class="flex shrink-0 items-center gap-0.5 rounded-lg border border-border/80 bg-secondary p-0.5"
      :aria-label="translate('editor.stageGroup')"
    >
      <button
        v-for="tab in stageTabs"
        :key="tab.id"
        type="button"
        :aria-pressed="stageView === tab.id"
        :class="
          cn(
            'inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium whitespace-nowrap transition-all duration-150 cursor-pointer',
            stageView === tab.id
              ? 'bg-card text-foreground shadow-[0_1px_2px_rgba(20,20,19,0.06)] font-semibold'
              : 'text-[var(--text-secondary)] hover:text-foreground'
          )
        "
        @click="emit('changeStage', tab.id)"
      >
        <component :is="tab.icon" class="size-3.5 shrink-0" aria-hidden="true" />
        <span>{{ tab.label }}</span>
        <span
          v-if="tab.count !== undefined && tab.count > 0"
          :class="
            cn(
              'rounded-full px-1.5 py-0 text-[11px] tabular-nums',
              stageView === tab.id
                ? 'bg-[var(--status-brand-bg)] text-[var(--status-brand-fg)]'
                : 'bg-card/80 text-muted-foreground'
            )
          "
        >
          {{ tab.count }}
        </span>
      </button>
    </nav>

    <!-- 右侧：更换母版、放映、内容检查、导出 PPTX、右侧 AI 助手开关 -->
    <div
      class="flex flex-1 shrink-0 items-center justify-end gap-1.5"
      role="group"
      :aria-label="translate('editor.toolsGroup')"
    >
      <Button
        v-if="showTemplateAction"
        variant="ghost"
        size="sm"
        class="hidden 2xl:inline-flex"
        :disabled="!!templateDisabledReason"
        :title="templateDisabledReason || translate('editor.changeTemplate')"
        @click="emit('changeTemplate', $event.currentTarget as HTMLElement)"
      >
        <Palette class="size-3.5" aria-hidden="true" />
        <span>{{ translate('editor.changeTemplate') }}</span>
      </Button>

      <Button
        v-if="!readonlyMode"
        variant="ghost"
        size="sm"
        :disabled="!!model.playReason"
        :title="model.playReason || translate('editor.playFromCurrent')"
        @click="emit('play')"
      >
        <Play class="size-3.5" aria-hidden="true" />
        <span>{{ translate('editor.play') }}</span>
      </Button>

      <Button
        v-if="model.quality"
        variant="outline"
        size="sm"
        :disabled="!!model.quality.reason"
        :title="model.quality.reason || translate('editor.qualityReviewHint')"
        @click="emit('qualityCheck', $event.currentTarget as HTMLElement)"
      >
        {{ translate('editor.qualityReview') }}
      </Button>

      <Button
        v-if="showExportAction"
        variant="default"
        size="sm"
        :disabled="!!model.exportReason"
        :title="model.exportReason || translate('editor.exportHint')"
        @click="emit('export', $event.currentTarget as HTMLElement)"
      >
        <Download class="size-3.5" aria-hidden="true" />
        <span>{{ translate('editor.export') }}</span>
      </Button>

      <Separator orientation="vertical" class="h-4 mx-0.5" />

      <button
        id="editor-assistant-trigger"
        type="button"
        :aria-label="
          panelOpen ? translate('editor.hidePanel') : translate('editor.aiCollaboration')
        "
        :title="panelOpen ? translate('editor.hidePanel') : translate('editor.aiCollaboration')"
        :aria-expanded="!!panelOpen"
        aria-controls="studio-side-panel"
        :class="
          cn(
            'inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors cursor-pointer',
            panelOpen
              ? 'bg-[var(--status-brand-bg)] text-[var(--status-brand-fg)] ring-1 ring-[var(--status-brand-border)]'
              : 'border border-border bg-card text-foreground hover:bg-secondary'
          )
        "
        @click="emit('togglePanel')"
      >
        <Sparkles class="size-3.5 shrink-0" aria-hidden="true" />
        <span>{{ translate('editor.aiCollaboration') }}</span>
        <PanelRight class="size-3.5 shrink-0 opacity-70" aria-hidden="true" />
      </button>
    </div>
  </header>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { translate } from './messages'
import {
  ArrowLeft,
  BookOpenCheck,
  Download,
  FileText,
  Layers,
  Palette,
  PanelRight,
  Play,
  Sparkles,
} from '@lucide/vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Separator from '@/components/ui/Separator.vue'
import { cn } from '@/lib/utils'

export type StudioStageView = 'canvas' | 'blueprint' | 'sources'

const props = withDefaults(
  defineProps<{
    model: {
      title: string
      status: string
      pending: boolean
      versionPending: boolean
      backReason: string
      saveReason: string
      versionReason: string
      playReason: string
      exportReason: string
      quality: { reason: string } | null
    }
    panelOpen?: boolean
    stageView?: StudioStageView
    slideCount?: number
    knowledgeCount?: number
    readonlyMode?: boolean
    showExportAction?: boolean
    showTemplateAction?: boolean
    templateDisabledReason?: string
  }>(),
  {
    showExportAction: true,
    showTemplateAction: false,
    readonlyMode: false,
  }
)

const emit = defineEmits<{
  back: []
  save: [history: boolean]
  play: []
  togglePanel: []
  export: [trigger: HTMLElement]
  qualityCheck: [trigger: HTMLElement]
  changeStage: [stage: StudioStageView]
  changeTemplate: [trigger: HTMLElement]
}>()

const stageTabs = computed(() => [
  {
    id: 'canvas' as const,
    label: translate('editor.stageCanvas'),
    icon: Layers,
    count: props.slideCount,
  },
  {
    id: 'blueprint' as const,
    label: translate('editor.stageBlueprint'),
    icon: FileText,
    count: undefined,
  },
  {
    id: 'sources' as const,
    label: translate('editor.stageSources'),
    icon: BookOpenCheck,
    count: props.knowledgeCount,
  },
])

const versionButton = ref<InstanceType<typeof Button>>()
defineExpose({
  focusSaveVersion: () => versionButton.value?.focus(),
})
</script>
