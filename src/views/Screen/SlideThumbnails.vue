<template>
  <dialog
    ref="dialog"
    class="slide-picker fixed inset-0 m-0 h-full max-h-none w-full max-w-none overflow-y-auto bg-background text-foreground"
    :aria-labelledby="titleId"
    @cancel.prevent="emit('close')"
    @keydown.esc.stop
  >
    <div class="workspace-frame pb-8">
      <header
        class="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-border bg-background py-5"
      >
        <h2 :id="titleId" class="workspace-title">
          {{ isEn ? 'All slides' : '全部幻灯片' }}
        </h2>
        <Button variant="outline" size="sm" autofocus @click="emit('close')">
          {{ isEn ? 'Back to slide show' : '返回放映' }}
        </Button>
      </header>
      <div class="grid grid-cols-[repeat(auto-fill,212px)] gap-4 pt-5">
        <button
          v-for="(slide, index) in slides"
          :key="slide.id"
          type="button"
          class="grid cursor-pointer gap-2 rounded-xl border p-2 text-start text-xs tabular-nums hover:border-primary"
          :class="index === slideIndex ? 'border-primary bg-primary/10' : 'border-border bg-card'"
          :aria-current="index === slideIndex ? 'page' : undefined"
          @click="turnSlide(index)"
        >
          <span class="overflow-hidden rounded-md bg-secondary" aria-hidden="true">
            <ThumbnailSlide :slide="slide" :size="194" :visible="index < slidesLoadLimit" />
          </span>
          <span>{{ isEn ? `Slide ${index + 1}` : `第 ${index + 1} 页` }}</span>
        </button>
      </div>
    </div>
  </dialog>
</template>

<script lang="ts" setup>
import { computed, onMounted, useId, useTemplateRef } from 'vue'
import { storeToRefs } from 'pinia'
import { useSlidesStore } from '@/store'
import useLoadSlides from '@/hooks/useLoadSlides'
import Button from '@/components/ui/Button.vue'
import { useLocale } from '@/modules/i18n'
import ThumbnailSlide from '@/views/components/ThumbnailSlide/index.vue'

const props = defineProps<{
  turnSlideToIndex: (index: number) => void
}>()
const emit = defineEmits<{ close: [] }>()

const { slides, slideIndex } = storeToRefs(useSlidesStore())
const { slidesLoadLimit } = useLoadSlides()
const { locale } = useLocale()
const isEn = computed(() => locale.value === 'en-US')
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const titleId = useId()

// 放映时将页选器置于顶层，让键盘只操作可见的缩略图和返回按钮。
onMounted(() => dialog.value?.showModal())

function turnSlide(index: number) {
  props.turnSlideToIndex(index)
  emit('close')
}
</script>
