<template>
  <div ref="pool" class="line-pool" role="region" aria-label="线条库" @keydown.esc.stop.prevent="emit('close')" @keydown="navigateLines">
    <div class="category" v-for="(item, i) in LINE_LIST" :key="item.type">
      <div class="category-name">{{item.type}}</div>
      <div class="line-list">
        <div class="line-item" v-for="(line, j) in item.children" :key="j">
          <button type="button" class="line-content" :aria-label="line.title || `${item.type} ${j + 1}`" :title="line.title" @click="selectLine(line)">
            <svg
              overflow="visible" 
              width="20"
              height="20"
            >
              <defs>
                <LinePointMarker
                  class="line-marker"
                  v-if="line.points[0]"
                  :id="`preset-line-${i}-${j}`"
                  position="start"
                  :type="line.points[0]"
                  color="currentColor"
                  :baseSize="2"
                  preview
                />
                <LinePointMarker
                  class="line-marker"
                  v-if="line.points[1]"
                  :id="`preset-line-${i}-${j}`"
                  position="end"
                  :type="line.points[1]"
                  color="currentColor"
                  :baseSize="2"
                  preview
                />
              </defs>
              <path
                class="line-path"
                :d="line.path" 
                stroke="currentColor" 
                fill="none" 
                stroke-width="2" 
                :stroke-dasharray="line.style === 'solid' ? '0, 0' : '4, 1'"
                :marker-start="line.points[0] ? `url(#${`preset-line-${i}-${j}`}-${line.points[0]}-start)` : ''"
                :marker-end="line.points[1] ? `url(#${`preset-line-${i}-${j}`}-${line.points[1]}-end)` : ''"
              ></path>
            </svg>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { LINE_LIST, type LinePoolItem } from '@/configs/lines'
import { ref, nextTick, onMounted } from 'vue'

import LinePointMarker from '@/views/components/element/LineElement/LinePointMarker.vue'

const emit = defineEmits<{
  (event: 'select', payload: LinePoolItem): void
  (event: 'close'): void
}>()
const pool = ref<HTMLElement>()
function focusFirst() {
  pool.value?.querySelector<HTMLButtonElement>('.line-content')?.focus()
}
defineExpose({ focusFirst })
onMounted(async () => {
  // 键盘打开后立即进入选项，使用与形状库相同的浏览习惯。
  await nextTick()
  focusFirst()
})
function navigateLines(event: KeyboardEvent) {
  const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -5, ArrowDown: 5 }
  if (!(event.key in steps) && !['Home', 'End'].includes(event.key)) return
  const buttons = [...(pool.value?.querySelectorAll<HTMLButtonElement>('.line-content') ?? [])]
  const index = buttons.indexOf(event.target as HTMLButtonElement)
  if (index < 0) return
  event.preventDefault()
  event.stopPropagation()
  const target = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : Math.min(buttons.length - 1, Math.max(0, index + steps[event.key]))
  buttons[target]?.focus()
}

const selectLine = (line: LinePoolItem) => {
  emit('select', line)
}
</script>

<style lang="scss" scoped>
.line-pool {
  width: 220px;
  overflow: auto;
  max-height: calc(100vh - 220px);
}
.category-name {
  width: 100%;
  font-size: 13px;
  margin-bottom: 10px;
  padding: 3px 0;
  color: #555;
}
.line-list {
  @include flex-grid-layout();

  margin-bottom: 10px;
}
.line-item {
  @include flex-grid-layout-children(5, 19%);

  height: 40px;
  flex-shrink: 0;
  position: relative;
  cursor: pointer;
}
.line-content {
  @include absolute-0();

  display: flex;
  justify-content: center;
  align-items: center;
  color: #5f6c7b;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  cursor: pointer;
  &:focus-visible { outline: 2px solid $themeColor; outline-offset: 1px; }

  &:hover {
    color: $themeColor;
  }

  svg:not(:root) {
    overflow: visible;
  }
}
</style>
