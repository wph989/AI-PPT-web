<template>
  <div
    ref="container"
    class="native-preview"
    :style="{ height: scaledHeight + 'px' }"
    role="img"
    :aria-label="label"
  >
    <div
      ref="canvas"
      class="native-canvas"
      :style="{
        width: page.width + 'px',
        height: page.height + 'px',
        transform: `scale(${scale})`,
      }"
    >
      <div class="native-background" :style="{ backgroundColor: background }" />
      <div
        v-for="(element, index) in page.slide.elements"
        :key="element.id"
        class="native-element"
        :style="{ zIndex: index + 1 }"
      >
        <ThumbnailElement :element-info="element" :element-index="index + 1" />
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, provide, ref } from 'vue'
import ThumbnailElement from '@/views/components/ThumbnailSlide/ThumbnailElement.vue'
import { injectKeySlideScale } from '@/types/injectKey'
import type { ConvertedPage } from './page-conversion'
const props = defineProps<{ page: ConvertedPage; label: string }>()
const container = ref<HTMLElement | null>(null),
  canvas = ref<HTMLElement | null>(null),
  available = ref(0)
const scale = computed(() => available.value / props.page.width)
// 资料页签隐藏时没有可用布局；容器重新显示后再触发PNG生成，避免依赖下一轮接口轮询。
const ready = computed(() => available.value > 0)
const scaledHeight = computed(() => props.page.height * scale.value)
const background = computed(() =>
  props.page.slide.background?.type === 'solid' ? props.page.slide.background.color : '#ffffff'
)
// 原生对象采用固定point空间；外层缩放只用于查看，不修改编辑器全局尺寸/主题。
provide(
  injectKeySlideScale,
  computed(() => 1)
)
let observer: ResizeObserver | undefined
onMounted(() => {
  observer = new ResizeObserver(([entry]) => {
    available.value = entry.contentRect.width
  })
  if (container.value) observer.observe(container.value)
})
onBeforeUnmount(() => observer?.disconnect())
defineExpose({ canvas, ready })
</script>
<style scoped>
.native-preview {
  position: relative;
  overflow: hidden;
  width: 100%;
  border-radius: var(--ui-radius-control);
  background: var(--ui-white);
}
.native-canvas {
  position: absolute;
  transform-origin: 0 0;
  overflow: hidden;
  background: var(--ui-white);
}
.native-background {
  position: absolute;
  inset: 0;
}
.native-element {
  position: absolute;
}
</style>
