<template>
  <div ref="pool" class="shape-pool" role="region" aria-label="形状库" @keydown.esc.stop.prevent="emit('close')" @keydown="navigateShapes">
    <div class="category" v-for="item in SHAPE_LIST" :key="item.type">
      <div class="category-name">{{item.type}}</div>
      <div class="shape-list">
        <button
          type="button"
          class="shape-item"
          v-for="(shape, index) in item.children" 
          :key="index" 
          :aria-label="shape.title || `${item.type} ${index + 1}`"
          :title="shape.title || `${item.type} ${index + 1}`"
          @click="selectShape(shape)"
        ><ShapeItemThumbnail :shape="shape" :size="24" /></button>
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { onMounted, nextTick, ref } from 'vue'
import { SHAPE_LIST, type ShapePoolItem } from '@/configs/shapes'
import ShapeItemThumbnail from './ShapeItemThumbnail.vue'

const emit = defineEmits<{
  (event: 'select', payload: ShapePoolItem): void
  (event: 'close'): void
}>()

const pool = ref<HTMLElement>()
onMounted(async () => {
  // 弹层内容挂载后再转移焦点，键盘打开时可以立即浏览并选择形状。
  await nextTick()
  pool.value?.querySelector<HTMLButtonElement>('.shape-item')?.focus()
})

function navigateShapes(event: KeyboardEvent) {
  const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 }
  const step = steps[event.key]
  if (step === undefined && !['Home', 'End'].includes(event.key)) return
  const buttons = Array.from(pool.value?.querySelectorAll<HTMLButtonElement>('.shape-item') ?? [])
  const index = buttons.indexOf(event.target as HTMLButtonElement)
  if (index < 0) return
  event.preventDefault()
  event.stopPropagation()
  const target = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : Math.max(0, Math.min(buttons.length - 1, index + step))
  buttons[target]?.focus()
}

const selectShape = (shape: ShapePoolItem) => {
  emit('select', shape)
}
</script>

<style lang="scss" scoped>
.shape-pool {
  width: 376px;
  max-height: min(520px, calc(100vh - 220px));
  overflow: auto;
  padding: 2px 8px 2px 2px;
  overscroll-behavior: contain;
}
.category-name {
  width: 100%;
  font-size: 13px;
  font-weight: 600;
  margin-bottom: 6px;
  color: #344054;
}
.shape-list {
  display: grid;
  grid-template-columns: repeat(8, minmax(0, 1fr));
  gap: 6px;
  margin-bottom: 16px;
}
.shape-item {
  height: 40px;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  cursor: pointer;

  &:hover { background: #f2f4f7; }
  &:focus-visible { outline: 2px solid $themeColor; outline-offset: -2px; background: #f2f4f7; }
  &:active { background: #e6ecfa; }

  .shape-item-thumbnail { width: 100%; height: 100%; }
}
</style>
