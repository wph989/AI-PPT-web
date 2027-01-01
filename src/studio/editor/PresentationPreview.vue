<template>
  <section
    v-if="slide"
    class="my-3 overflow-hidden rounded-2xl border border-border bg-card shadow-xs"
    :aria-label="isEn ? 'Presentation preview' : '演示文稿预览'"
    @keydown.left.prevent.stop="move(-1)"
    @keydown.right.prevent.stop="move(1)"
  >
    <button
      type="button"
      class="group flex w-full cursor-pointer items-center gap-4 p-3 text-left hover:bg-secondary/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
      :aria-label="
        isEn ? 'Edit slide ' + (index + 1) + ' in canvas' : '在画布中编辑第 ' + (index + 1) + ' 页'
      "
      @click="emit('open', index)"
    >
      <span
        class="pointer-events-none block shrink-0 overflow-hidden rounded-lg border border-border"
        inert
      >
        <ThumbnailSlide :slide="slide" :size="306" />
      </span>
      <span class="flex min-w-0 flex-1 flex-col gap-2">
        <strong class="line-clamp-2 text-base font-semibold">{{ title }}</strong>
        <span class="text-sm text-muted-foreground">
          {{
            isEn ? slides.length + ' slides · Edit in canvas' : slides.length + ' 页 · 在画布中编辑'
          }}
        </span>
      </span>
      <ArrowUpRight
        class="mr-2 size-5 text-muted-foreground group-hover:text-foreground"
        aria-hidden="true"
      />
    </button>
    <div
      v-if="slides.length > 1"
      class="flex items-center gap-2 border-t border-border px-3 py-1.5"
    >
      <button
        type="button"
        class="nav"
        :aria-label="isEn ? 'Previous slide preview' : '预览上一页'"
        :disabled="!index"
        @click="move(-1)"
      >
        <ChevronLeft aria-hidden="true" class="size-4" />
      </button>
      <span
        class="min-w-14 text-center text-[13px] tabular-nums"
        aria-live="polite"
        aria-atomic="true"
      >
        {{ index + 1 }} / {{ slides.length }}
      </span>
      <button
        type="button"
        class="nav"
        :aria-label="isEn ? 'Next slide preview' : '预览下一页'"
        :disabled="index === slides.length - 1"
        @click="move(1)"
      >
        <ChevronRight aria-hidden="true" class="size-4" />
      </button>
      <span aria-hidden="true" class="mx-2 h-1 flex-1 overflow-hidden rounded-full bg-secondary">
        <span
          class="block h-full rounded-full bg-foreground/60"
          :style="{ width: ((index + 1) * 100) / slides.length + '%' }"
        />
      </span>
    </div>
  </section>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { ArrowUpRight, ChevronLeft, ChevronRight } from '@lucide/vue'
import ThumbnailSlide from '@/views/components/ThumbnailSlide/index.vue'
import type { Slide } from '@/types/slides'

const props = defineProps<{ slides: Slide[]; title: string; isEn: boolean }>()
const emit = defineEmits<{ open: [index: number] }>()
// 翻阅对话中的缩略图不改编辑器选区；点击预览才跳转到对应页。
const selected = ref(0)
const index = computed(() => Math.min(selected.value, props.slides.length - 1))
const slide = computed(() => props.slides[index.value])
function move(delta: number) {
  selected.value = Math.max(0, Math.min(props.slides.length - 1, index.value + delta))
}
</script>
<style scoped>
.nav {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  cursor: pointer;
}
.nav:hover {
  background: var(--secondary);
}
.nav:disabled {
  cursor: default;
  opacity: 0.4;
}
.nav:focus-visible {
  outline: 2px solid var(--ring);
}
</style>
