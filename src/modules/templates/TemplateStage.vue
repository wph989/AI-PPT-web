<template>
  <section
    class="grid min-h-0 flex-1 grid-cols-[208px_minmax(0,1fr)]"
    :aria-label="translate('templates.detail.slidePreview')"
    @keydown.left.prevent="select(index - 1)"
    @keydown.right.prevent="select(index + 1)"
  >
    <nav
      class="template-thumbnails flex flex-col gap-4 overflow-y-auto border-r border-border bg-secondary px-4 py-5"
      :aria-label="translate('templates.detail.slides')"
    >
      <button
        v-for="(slide, pageIndex) in view.slides"
        :key="slide.id"
        type="button"
        class="flex w-full shrink-0 flex-col rounded-xl border-2 p-1.5 text-left transition-colors cursor-pointer"
        :class="
          index === pageIndex
            ? 'border-primary bg-[var(--status-brand-bg)] text-foreground'
            : 'border-transparent bg-transparent text-muted-foreground hover:bg-card'
        "
        :aria-label="translate('templates.detail.previewSlide', { number: pageIndex + 1 })"
        :aria-pressed="index === pageIndex"
        @click="select(pageIndex)"
      >
        <ProposalPreviewSlide :slide="slide" :width="view.width" :height="view.height" />
        <span class="mt-2 block text-center text-xs font-medium">{{
          translate('templates.detail.slideNumber', { number: pageIndex + 1 })
        }}</span>
      </button>
    </nav>
    <div
      class="template-preview-area @container-[size] flex flex-col items-center justify-center gap-6 overflow-y-auto bg-[var(--editor-stage)] p-8"
      style="container-type: size"
    >
      <div
        class="template-preview-canvas shrink-0 overflow-hidden rounded-xl ring-1 ring-black/[0.06] bg-card shadow-[0_12px_32px_rgba(0,0,0,0.08),0_2px_8px_rgba(0,0,0,0.04)]"
        :style="{ width: `min(100%, calc((100cqh - 76px) * ${view.width / view.height}))` }"
      >
        <ProposalPreviewSlide
          :key="view.slides[index].id"
          :slide="view.slides[index]"
          :width="view.width"
          :height="view.height"
        />
      </div>
      <nav
        class="template-page-controls flex items-center gap-5"
        :aria-label="translate('templates.detail.previewNavigation')"
      >
        <Button variant="outline" size="sm" :disabled="index === 0" @click="select(index - 1)">
          {{ translate('templates.detail.previousSlide') }}
        </Button>
        <span class="text-sm font-medium tabular-nums text-foreground">
          {{ index + 1 }} / {{ view.slides.length }}
        </span>
        <Button
          variant="outline"
          size="sm"
          :disabled="index === view.slides.length - 1"
          @click="select(index + 1)"
        >
          {{ translate('templates.detail.nextSlide') }}
        </Button>
      </nav>
    </div>
  </section>
</template>
<script setup lang="ts">
import { translate } from './messages'

import { ref, watch } from 'vue'
import Button from '@/components/ui/Button.vue'
import ProposalPreviewSlide from '../authoring/ProposalPreviewSlide.vue'
import type { PptistDocument } from '../editor/pptist-adapter'

/** 模板的只读逐页预览：左侧缩略图，右侧当前页，左右方向键翻页。 */
const props = defineProps<{ view: PptistDocument }>()
const index = ref(0)
function select(value: number) {
  if (value >= 0 && value < props.view.slides.length) index.value = value
}
// 换了一份内容（重新读取）后从第一页看起。
watch(
  () => props.view,
  () => {
    index.value = 0
  }
)
</script>
