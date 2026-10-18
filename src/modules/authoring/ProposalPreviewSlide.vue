<template>
  <div
    ref="host"
    class="proposal-slide"
    :style="{ height: height * scale + 'px' }"
    role="img"
    aria-label="PPTist 原生候选页面"
  >
    <div
      ref="canvas"
      class="proposal-canvas"
      :style="{ width: width + 'px', height: height + 'px', transform: `scale(${scale})` }"
    >
      <div class="proposal-background" :style="backgroundStyle" />
      <ThumbnailElement
        v-for="(element, index) in slide.elements"
        :key="element.id"
        :element-info="element"
        :element-index="index + 1"
      />
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, provide, ref } from 'vue'
import ThumbnailElement from '@/views/components/ThumbnailSlide/ThumbnailElement.vue'
import useSlideBackgroundStyle from '@/hooks/useSlideBackgroundStyle'
import { injectKeySlideScale } from '@/types/injectKey'
import type { Slide } from '@/types/slides'
const props = defineProps<{ slide: Slide; width: number; height: number }>()
const emit = defineEmits<{ ready: [slideId: string]; failed: [message: string] }>()
const host = ref<HTMLElement>(),
  canvas = ref<HTMLElement>(),
  available = ref(0)
const scale = computed(() => available.value / props.width)
const { backgroundStyle } = useSlideBackgroundStyle(computed(() => props.slide.background))
// 只缩放预览外壳，不改共享slidesStore，避免预览干扰正在打开的在线编辑器。
provide(
  injectKeySlideScale,
  computed(() => 1)
)
let observer: ResizeObserver | undefined,
  active = true
onMounted(async () => {
  observer = new ResizeObserver(([entry]) => {
    available.value = entry.contentRect.width
  })
  observer.observe(host.value!)
  try {
    await nextTick()
    await document.fonts.ready
    await Promise.all([...canvas.value!.querySelectorAll('img')].map((image) => image.decode()))
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    )
    if (active) emit('ready', props.slide.id)
  } catch {
    if (active) emit('failed', '候选图片或字体未完成加载，不能确认此预览。')
  }
})
onBeforeUnmount(() => {
  active = false
  observer?.disconnect()
})
defineExpose({ canvas })
</script>
<style scoped>
.proposal-slide {
  position: relative;
  width: 100%;
  overflow: hidden;
  background: #fff;
  border: 1px solid #cbd6e8;
}
.proposal-canvas {
  position: absolute;
  transform-origin: 0 0;
  overflow: hidden;
}
.proposal-background {
  position: absolute;
  inset: 0;
}
</style>
