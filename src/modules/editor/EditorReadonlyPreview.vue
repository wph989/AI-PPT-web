<template>
  <section
    class="readonly-document grid h-full min-h-0 min-w-0 grid-cols-[176px_minmax(0,1fr)] overflow-y-auto bg-[var(--editor-stage)]"
    aria-label="只读文稿预览"
  >
    <nav
      class="flex flex-col gap-1.5 border-r border-border bg-secondary p-3"
      aria-label="只读页面导航"
    >
      <button
        v-for="(slide, position) in view.slides"
        :key="slide.id"
        type="button"
        :aria-pressed="index === position"
        :class="
          cn(
            'rounded-md px-3 py-2 text-left text-xs font-medium transition-colors cursor-pointer',
            index === position
              ? 'bg-[var(--status-brand-bg)] text-[var(--status-brand-fg)] ring-1 ring-[var(--status-brand-border)]'
              : 'text-muted-foreground hover:bg-accent hover:text-foreground'
          )
        "
        @click="index = position"
      >
        第 {{ position + 1 }} 页
      </button>
    </nav>
    <div class="min-w-0 p-8 space-y-4">
      <p role="status" class="text-sm text-muted-foreground">
        生成、暂停或恢复期间正文只读，仍可在右侧继续对话。
      </p>
      <ProposalPreviewSlide
        v-if="view.slides[index]"
        :slide="view.slides[index]"
        :width="view.width"
        :height="view.height"
      />
      <p v-else class="text-sm text-muted-foreground">正文尚无页面，已保存页面会随任务进度更新。</p>
    </div>
  </section>
</template>
<script setup lang="ts">
import { cn } from '@/lib/utils'
import ProposalPreviewSlide from '../authoring/ProposalPreviewSlide.vue'
import type { PptistDocument } from './pptist-adapter'

/** 正文只读期间的预览：左侧逐页导航，右侧显示选中的那一页。占用画布的位置，不加载编辑画布。 */
defineProps<{ view: PptistDocument }>()
const index = defineModel<number>('index', { required: true })
</script>
