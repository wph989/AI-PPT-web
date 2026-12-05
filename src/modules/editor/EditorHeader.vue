<template>
  <header
    class="editor-heading flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-4"
  >
    <div class="flex min-w-0 flex-1 items-center gap-2.5">
      <Button
        variant="ghost"
        size="sm"
        class="shrink-0 text-[var(--text-secondary)] hover:text-foreground"
        :disabled="!!model.backReason"
        :title="model.backReason || translate('editor.back')"
        :aria-label="translate('editor.back')"
        @click="emit('back')"
      >
        <ArrowLeft class="size-4" aria-hidden="true" />
        <span>{{ translate('navigation.home') }}</span>
      </Button>

      <Separator orientation="vertical" class="h-4 shrink-0" />

      <!-- 焦点在标题上时按 Esc 离开编辑器；画布里的 Esc 仍然只是取消选择。 -->
      <h2
        id="editor-title"
        :title="model.title"
        tabindex="-1"
        class="m-0 min-w-0 truncate text-sm font-semibold text-foreground focus:outline-none"
        @keydown.esc.prevent="emit('back')"
      >
        {{ model.title || translate('editor.unnamed') }}
      </h2>

      <Badge
        tone="neutral"
        effect="soft"
        class="editor-status-pill shrink-0 px-2 py-0.5 text-[11px] tabular-nums"
        role="status"
      >
        {{ model.status }}
      </Badge>
    </div>

    <div class="flex shrink-0 items-center gap-2">
      <div
        class="flex items-center gap-1.5"
        role="group"
        :aria-label="translate('editor.savingGroup')"
      >
        <Button
          size="sm"
          :disabled="!!model.saveReason"
          :title="model.saveReason || undefined"
          @click="emit('save', false)"
        >
          {{ model.pending ? translate('editor.reconcileSave') : translate('editor.saveContent') }}
        </Button>
        <Button
          ref="versionButton"
          variant="outline"
          size="sm"
          :disabled="!!model.versionReason"
          :title="model.versionReason || undefined"
          @click="emit('save', true)"
        >
          {{
            model.versionPending
              ? translate('editor.reconcileVersion')
              : translate('editor.saveVersion')
          }}
        </Button>
      </div>

      <Separator orientation="vertical" class="h-4 mx-1" />

      <div
        class="flex items-center gap-1.5"
        role="group"
        :aria-label="translate('editor.toolsGroup')"
      >
        <Button
          variant="ghost"
          size="sm"
          :disabled="!!model.playReason"
          :title="model.playReason || translate('editor.playFromCurrent')"
          @click="emit('play')"
        >
          <Play class="size-3.5" aria-hidden="true" />
          {{ translate('editor.play') }}
        </Button>

        <div class="inline-flex items-center gap-0.5 rounded-[10px] bg-black/[0.05] p-[3px]">
          <button
            id="editor-assistant-trigger"
            type="button"
            :aria-label="translate('editor.aiCollaboration')"
            :aria-pressed="panelOpen && activePanel === 'AI助手'"
            :class="
              cn(
                'inline-flex h-[26px] items-center gap-1.5 rounded-[8px] px-2.5 text-xs font-medium transition-all duration-[180ms] ease-[var(--ease-apple)] cursor-pointer whitespace-nowrap',
                panelOpen && activePanel === 'AI助手'
                  ? 'bg-card text-foreground shadow-[0_1px_3px_rgba(0,0,0,0.08)]'
                  : 'text-muted-foreground hover:text-foreground'
              )
            "
            @click="emit('panel', 'AI助手')"
          >
            <Sparkles class="size-3.5" aria-hidden="true" />
            <span>{{ translate('editor.aiCollaboration') }}</span>
          </button>
          <button
            type="button"
            :aria-pressed="panelOpen && activePanel === '资料'"
            :class="
              cn(
                'inline-flex h-[26px] items-center gap-1.5 rounded-[8px] px-2.5 text-xs font-medium transition-all duration-[180ms] ease-[var(--ease-apple)] cursor-pointer whitespace-nowrap',
                panelOpen && activePanel === '资料'
                  ? 'bg-card text-foreground shadow-[0_1px_3px_rgba(0,0,0,0.08)]'
                  : 'text-muted-foreground hover:text-foreground'
              )
            "
            @click="emit('panel', '资料')"
          >
            <span>{{ translate('editor.references') }}</span>
          </button>
        </div>

        <!-- 有检查权限时始终占位：正文有未确认编辑只置灰并说明，页头按钮不随每次输入增减。 -->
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
          variant="outline"
          size="sm"
          :disabled="!!model.exportReason"
          :title="model.exportReason || translate('editor.exportHint')"
          @click="emit('export', $event.currentTarget as HTMLElement)"
        >
          <Download class="size-3.5" aria-hidden="true" />
          {{ translate('editor.export') }}
        </Button>
      </div>
    </div>
  </header>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import { translate } from './messages'
import { ArrowLeft, Download, Play, Sparkles } from '@lucide/vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Separator from '@/components/ui/Separator.vue'
import { cn } from '@/lib/utils'

type SidePanel = 'AI助手' | '对象' | '资料'

/** 工作室单行顶栏：返回、内联标题与保存状态、单一主操作与协调侧面板开关。 */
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
  activePanel?: SidePanel
}>()
const emit = defineEmits<{
  back: []
  save: [history: boolean]
  play: []
  panel: [name: SidePanel]
  export: [trigger: HTMLElement]
  qualityCheck: [trigger: HTMLElement]
}>()
const versionButton = ref<InstanceType<typeof Button>>()
defineExpose({
  focusSaveVersion: () => versionButton.value?.focus(),
})
</script>
