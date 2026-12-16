<template>
  <div
    ref="host"
    class="proposal-slide"
    :style="fitHeight ? { height: '100%' } : { aspectRatio: `${width} / ${height}` }"
    role="img"
    :aria-label="translate('PPTist 原生候选页面')"
  >
    <div
      ref="canvas"
      class="proposal-canvas"
      :style="{
        width: width + 'px',
        height: height + 'px',
        transform: `scale(${scale})`,
        left: fitHeight ? (available - width * scale) / 2 + 'px' : 0,
        top: fitHeight ? (availableHeight - height * scale) / 2 + 'px' : 0,
      }"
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
import { translate } from './messages'

import { computed, nextTick, onBeforeUnmount, onMounted, provide, ref } from 'vue'
import ThumbnailElement from '@/views/components/ThumbnailSlide/ThumbnailElement.vue'
import useSlideBackgroundStyle from '@/hooks/useSlideBackgroundStyle'
import { loadChart } from '@/views/components/element/ChartElement/async-chart'
import { injectKeySlideScale } from '@/types/injectKey'
import type { Slide } from '@/types/slides'
const props = defineProps<{ slide: Slide; width: number; height: number; fitHeight?: boolean }>()
const emit = defineEmits<{ ready: [slideId: string]; failed: [message: string] }>()
const host = ref<HTMLElement>(),
  canvas = ref<HTMLElement>(),
  available = ref(0),
  availableHeight = ref(0)
// 文稿卡片尺寸统一，4:3或竖版封面完整装入；其他原生预览继续按宽度缩放。
const scale = computed(() =>
  props.fitHeight
    ? Math.min(available.value / props.width, availableHeight.value / props.height)
    : available.value / props.width
)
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
    availableHeight.value = entry.contentRect.height
  })
  observer.observe(host.value!)
  try {
    // 图表渲染器按需加载；含图表的页面等它就绪并挂载后才算可确认，截图不会缺少图表。
    if (props.slide.elements.some((element) => element.type === 'chart')) await loadChart()
    await nextTick()
    await document.fonts.ready
    await Promise.all([...canvas.value!.querySelectorAll('img')].map((image) => image.decode()))
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    )
    if (active) emit('ready', props.slide.id)
  } catch {
    if (active) emit('failed', translate('候选图片、字体或图表未完成加载，不能确认此预览。'))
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
  background: var(--card);
  border: 1px solid var(--border);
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
