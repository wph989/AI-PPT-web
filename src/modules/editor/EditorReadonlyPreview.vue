<template>
  <section
    class="readonly-document grid h-full min-h-0 min-w-0 grid-cols-[192px_minmax(0,1fr)] overflow-y-auto bg-[var(--editor-stage)]"
    :aria-label="translate('editor.readonlyDocument')"
  >
    <nav
      class="sticky top-0 self-start max-h-full h-full overflow-y-auto flex flex-col gap-1 border-r border-border bg-[var(--surface-panel)] p-2.5"
      :aria-label="translate('editor.readonlyNavigation')"
    >
      <button
        v-for="(slide, position) in view.slides"
        :key="slide.id"
        type="button"
        :aria-pressed="index === position"
        :class="
          cn(
            'rounded-md px-3 py-2 text-left text-control font-medium transition-colors cursor-pointer',
            index === position
              ? 'bg-[var(--status-brand-bg)] text-[var(--status-brand-fg)] ring-1 ring-[var(--status-brand-border)]'
              : 'text-muted-foreground hover:bg-accent hover:text-foreground'
          )
        "
        @click="index = position"
      >
        {{ translate('editor.slide', { number: position + 1 }) }}
      </button>
    </nav>
    <div class="min-w-0 p-8 space-y-4">
      <p role="status" class="text-sm text-muted-foreground">
        {{ translate('editor.readonlyReason') }}
      </p>
      <div class="h-[calc(100vh-190px)] min-h-[320px]">
        <ProposalPreviewSlide
          v-if="view.slides[index]"
          :slide="view.slides[index]"
          :width="view.width"
          :height="view.height"
          fit-height
        />
        <p v-else class="text-sm text-muted-foreground">{{ translate('editor.noSlides') }}</p>
      </div>
    </div>
  </section>
</template>
<script setup lang="ts">
import { cn } from '@/lib/utils'
import { translate } from './messages'
import ProposalPreviewSlide from '../authoring/ProposalPreviewSlide.vue'
import type { PptistDocument } from './pptist-adapter'

/** 正文只读期间的预览：左侧逐页导航，右侧显示选中的那一页。占用画布的位置，不加载编辑画布。 */
defineProps<{ view: PptistDocument }>()
const index = defineModel<number>('index', { required: true })
</script>
