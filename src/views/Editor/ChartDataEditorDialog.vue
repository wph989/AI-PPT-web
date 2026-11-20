<template>
  <Modal
    v-model:visible="visible"
    :width="640"
    title="编辑图表数据"
  >
    <ChartDataEditor
      v-if="editingChartElement"
      :type="requestedType || editingChartElement.chartType"
      :data="editingChartElement.data"
      @close="visible = false"
      @save="value => updateData(value)"
    />
  </Modal>
</template>

<script lang="ts" setup>
import { computed, onUnmounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useMainStore, useSlidesStore } from '@/store'
import type { ChartData, ChartType, PPTChartElement } from '@/types/slides'
import emitter, { EmitterEvents } from '@/utils/emitter'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'
import { validateChartData } from '@/modules/editor/chart-adapter'

import ChartDataEditor from '@/components/ChartDataEditor.vue'
import Modal from '@/components/Modal.vue'

const mainStore = useMainStore()
const slidesStore = useSlidesStore()
const { handleElementId } = storeToRefs(mainStore)
const { currentSlide } = storeToRefs(slidesStore)

const visible = ref(false)
const editingElementId = ref('')
const requestedType = ref<ChartType>()

const editingChartElement = computed(() => {
  const element = currentSlide.value.elements.find(item => item.id === editingElementId.value)
  return element?.type === 'chart' ? element as PPTChartElement : null
})

watch(editingChartElement, () => {
  if (!visible.value || editingChartElement.value) return
  visible.value = false
  editingElementId.value = ''
})

const { addHistorySnapshot } = useHistorySnapshot()

const openDataEditor = (type?: ChartType) => {
  const element = currentSlide.value.elements.find(item => item.id === handleElementId.value)
  if (!element || element.type !== 'chart') return

  editingElementId.value = element.id
  requestedType.value = type
  visible.value = true
}

const updateData = (payload: {
  data: ChartData
  type: ChartType
}) => {
  if (!editingChartElement.value) return
  validateChartData(payload.type, payload.data)

  slidesStore.updateElement({
    id: editingChartElement.value.id,
    // 转换类型时清除不适用的样式，确保画布与已保存数据保持同一语义。
    props: { data: payload.data, chartType: payload.type, options: {
      stack: ['bar', 'column', 'line', 'area'].includes(payload.type) && !!editingChartElement.value.options?.stack,
      lineSmooth: payload.type === 'line' && !!editingChartElement.value.options?.lineSmooth,
    } },
  })
  addHistorySnapshot()
  visible.value = false
}

emitter.on(EmitterEvents.OPEN_CHART_DATA_EDITOR, openDataEditor)
onUnmounted(() => {
  emitter.off(EmitterEvents.OPEN_CHART_DATA_EDITOR, openDataEditor)
})
</script>
