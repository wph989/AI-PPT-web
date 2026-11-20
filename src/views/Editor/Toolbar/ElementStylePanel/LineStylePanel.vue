<template>
  <div class="line-style-panel">
    <p class="title">线条类型</p>
    <div class="line-type-list" role="group" aria-label="线条类型">
      <button
        v-for="item in lineTypeOptions"
        :key="item.key"
        type="button"
        class="line-type-item"
        :aria-label="`切换为${item.label}`"
        :aria-pressed="lineType === item.key"
        :disabled="linked"
        @click="changeLineType(item)"
      >
        <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
          <path :d="item.path" stroke="currentColor" fill="none" stroke-width="2" />
        </svg>
        <span>{{ item.label }}</span>
      </button>
    </div>
    <p v-if="linked" class="linked-hint">此连接线已绑定对象，可调整外观；路径与方向保持绑定。</p>
    <div class="row">
      <span>线条样式：</span>
      <Select label="线条样式" :value="handleLineElement.style" :options="lineStyleOptions" @update:value="value => updateLine({ style: value as LineStyleType })" />
    </div>
    <div class="row">
      <span>线条颜色：</span>
      <Popover trigger="click" focus-content>
        <template #content>
          <ColorPicker :modelValue="handleLineElement.color" @update:modelValue="value => updateLine({ color: value })" />
        </template>
        <ColorButton aria-label="线条颜色" :color="handleLineElement.color" />
      </Popover>
    </div>
    <div class="row">
      <span>线条宽度：</span>
      <NumberInput label="线条宽度" :value="handleLineElement.width" @update:value="value => updateLine({ width: value })" />
    </div>
    <div class="row">
      <span>起点样式：</span>
      <Select label="起点样式" :value="handleLineElement.points[0]" :options="lineMarkerOptions" @update:value="value => updateLine({ points: [value as LinePoint, handleLineElement.points[1]] })" />
    </div>
    <div class="row">
      <span>终点样式：</span>
      <Select label="终点样式" :value="handleLineElement.points[1]" :options="lineMarkerOptions" @update:value="value => updateLine({ points: [handleLineElement.points[0], value as LinePoint] })" />
    </div>
    <div class="row" v-if="handleLineElement.broken2">
      <span>折线方向：</span>
      <Select label="折线方向" :disabled="linked" :value="handleLineElement.broken2Direction || 'auto'" :options="lineBroken2DirectionOptions" @update:value="updateBroken2Direction" />
    </div>
    <Divider />
    <Button class="reverse-button" :disabled="linked" @click="reverseDirection"><i-icon-park-outline:switch /> 交换方向</Button>
    <Divider />
    <ElementShadow />
  </div>
</template>

<script lang="ts" setup>
import { type Ref, computed, inject } from 'vue'
import { storeToRefs } from 'pinia'
import { useMainStore, useSlidesStore } from '@/store'
import type { Broken2LineDirection, LinePoint, LineStyleType, PPTLineElement } from '@/types/slides'
import type { LinePoolItem } from '@/configs/lines'
import { getLineElementControls } from '@/utils/element'
import { cloudLinkedConnectorKey } from '@/modules/editor/pptist-context'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'
import ElementShadow from '../common/ElementShadow.vue'
import Button from '@/components/Button.vue'
import ColorButton from '@/components/ColorButton.vue'
import ColorPicker from '@/components/ColorPicker/index.vue'
import Divider from '@/components/Divider.vue'
import NumberInput from '@/components/NumberInput.vue'
import Select from '@/components/Select.vue'
import Popover from '@/components/Popover.vue'

const slidesStore = useSlidesStore()
const { handleElement } = storeToRefs(useMainStore())
const handleLineElement = handleElement as Ref<PPTLineElement>
const linkedConnectors = inject(cloudLinkedConnectorKey, undefined)
const linked = computed(() => linkedConnectors?.value.has(handleElement.value?.id ?? '') ?? false)
const { addHistorySnapshot } = useHistorySnapshot()
const lineStyleOptions = [
  { label: '实线', value: 'solid' },
  { label: '虚线', value: 'dashed' },
  { label: '点线', value: 'dotted' },
]
const lineMarkerOptions = [
  { label: '无', value: '' },
  { label: '箭头', value: 'arrow' },
  { label: '圆点', value: 'dot' },
]
const lineBroken2DirectionOptions = [
  { label: '自动', value: 'auto' },
  { label: '水平', value: 'horizontal' },
  { label: '垂直', value: 'vertical' },
]
interface LineTypeOption extends Pick<LinePoolItem, 'isBroken' | 'isBroken2' | 'isCurve' | 'isCubic'> {
  key: string
  label: string
  path: string
}
const lineTypeOptions: LineTypeOption[] = [
  { key: 'straight', label: '直线', path: 'M 2 2 L 22 22' },
  { key: 'broken', label: '折线', path: 'M 2 2 L 2 22 L 22 22', isBroken: true },
  { key: 'broken2', label: '双折线', path: 'M 2 2 L 12 2 L 12 22 L 22 22', isBroken2: true },
  { key: 'curve', label: '二次曲线', path: 'M 2 2 Q 2 22 22 22', isCurve: true },
  { key: 'cubic', label: '三次曲线', path: 'M 2 2 C 22 2 2 22 22 22', isCubic: true },
]
const lineType = computed(() => ['broken', 'broken2', 'curve', 'cubic'].find(key => handleLineElement.value[key as keyof PPTLineElement]) ?? 'straight')
const changeLineType = (line: LineTypeOption) => {
  if (!handleElement.value || linked.value || lineType.value === line.key) return
  const { id, start, end } = handleLineElement.value
  slidesStore.removeElementProps({ id, propName: ['broken', 'broken2', 'curve', 'cubic', 'broken2Direction'] })
  slidesStore.updateElement({ id, props: getLineElementControls(start, end, line) })
  addHistorySnapshot()
}
const updateLine = (props: Partial<PPTLineElement>) => {
  if (!handleElement.value) return
  slidesStore.updateElement({ id: handleElement.value.id, props })
  addHistorySnapshot()
}
const reverseDirection = () => {
  if (linked.value) return
  const line = handleLineElement.value
  // 三次曲线反向时同时交换控制点，路径保持原形状，端点标记随方向交换位置。
  updateLine({ start: line.end, end: line.start, ...(line.cubic ? { cubic: [line.cubic[1], line.cubic[0]] } : {}) })
}
const updateBroken2Direction = (value: string | number) => {
  if (!handleElement.value || linked.value) return
  if (value === 'auto') {
    slidesStore.removeElementProps({ id: handleElement.value.id, propName: 'broken2Direction' })
    addHistorySnapshot()
  }
  else updateLine({ broken2Direction: value as Broken2LineDirection })
}
</script>

<style lang="scss" scoped>
.line-style-panel { user-select: none; }
.title { margin: 0 0 10px; font-weight: 600; }
.line-type-list { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 4px; margin-bottom: 20px; }
.line-type-item {
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px;
  min-width: 0; min-height: 64px; padding: 6px 2px; font-size: 13px;
  color: inherit; background: #fff; border: 1px solid $borderColor; border-radius: $borderRadius;
  cursor: pointer;
  &:hover:not(:disabled), &[aria-pressed='true'] { color: $themeColor; border-color: $themeColor; background: rgba($themeColor, .06); }
  &:focus-visible { outline: 2px solid $themeColor; outline-offset: 2px; }
  &:disabled { opacity: .5; cursor: not-allowed; }
}
.linked-hint { margin: 0 0 16px; line-height: 1.6; }
.row { display: grid; grid-template-columns: 40% minmax(0, 1fr); align-items: center; min-height: 38px; margin-bottom: 10px; }
.reverse-button { width: 100%; }
</style>