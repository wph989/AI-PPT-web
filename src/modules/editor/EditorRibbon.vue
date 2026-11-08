<template>
  <section class="editor-ribbon" aria-label="编辑功能区">
    <div class="office-tabs" role="tablist" aria-label="编辑工具">
      <button
        v-for="tab in tabs"
        :key="tab"
        role="tab"
        :id="`ribbon-tab-${tab}`"
        :aria-controls="`ribbon-panel-${tab}`"
        :tabindex="active === tab ? 0 : -1"
        :aria-selected="active === tab"
        @keydown="tabKeydown($event, (index) => (active = tabs[index]))"
        @click="active = tab"
      >
        {{ tab }}
      </button>
      <span>{{ selection }}</span>
    </div>
    <div
      class="office-ribbon"
      role="tabpanel"
      :id="`ribbon-panel-${active}`"
      :aria-labelledby="`ribbon-tab-${active}`"
      :inert="disabled || undefined"
    >
      <div v-show="active === '开始'" class="ribbon-group history-group">
        <div class="ribbon-controls">
          <button aria-label="撤销" :disabled="!canUndo" @click="undo">↶</button>
          <button aria-label="重做" :disabled="!canRedo" @click="redo">↷</button>
          <button disabled title="页面布局替换尚未开放">本页布局</button>
        </div>
        <small>撤销与页面</small>
      </div>
      <div v-show="active === '开始'" class="ribbon-group text-group">
        <RichTextBase :inert="!textSelected || undefined" :aria-disabled="!textSelected" />
        <small>字体与段落 · 选择文字后编辑</small>
      </div>
      <div
        v-show="active === '开始' || active === '插入'"
        :class="['ribbon-group', 'insert-group', { expanded: active === '插入' }]"
      >
        <div id="editor-ribbon-tools" class="ribbon-native"></div>
        <small>插入 · 未开放的对象类型已禁用</small>
      </div>
      <div v-show="active === '设计'" class="ribbon-group">
        <div class="ribbon-controls">
          <button disabled title="页面布局替换尚未开放">当前页布局</button>
          <button disabled title="整稿主题替换尚未开放">整稿主题</button>
          <button @click="$emit('panel', '资料')">品牌与来源约束</button>
        </div>
        <small>页面设计</small>
      </div>
      <div v-show="active === '视图'" class="ribbon-group">
        <div class="ribbon-controls">
          <button @click="enterScreening">播放预览</button>
          <button @click="resetCanvas">适应窗口</button>
          <button @click="$emit('panel', 'AI助手')">AI 助手</button>
          <button @click="$emit('panel', '对象')">对象属性</button>
        </div>
        <small>视图</small>
      </div>
    </div>
  </section>
</template>
<script setup lang="ts">
import { computed, provide, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { useMainStore, useSnapshotStore } from '@/store'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'
import useScaleCanvas from '@/hooks/useScaleCanvas'
import useScreening from '@/hooks/useScreening'
import RichTextBase from '@/views/Editor/Toolbar/common/RichTextBase.vue'
import { cloudEditorKey } from './pptist-context'
import { tabKeydown } from '../shared/tab-keyboard'

defineProps<{ disabled: boolean }>()
defineEmits<{ panel: [name: 'AI助手' | '对象' | '资料'] }>()
// 复用原生文字命令和动作栈，只调整展示位置，避免产生第二套编辑状态。
provide(cloudEditorKey, true)
const tabs = ['开始', '插入', '设计', '视图']
const active = ref('开始')
const { handleElement } = storeToRefs(useMainStore())
const { canUndo, canRedo } = storeToRefs(useSnapshotStore())
const { undo, redo } = useHistorySnapshot()
const { resetCanvas } = useScaleCanvas()
const { enterScreening } = useScreening()
const textSelected = computed(
  () =>
    !!handleElement.value &&
    ['text', 'shape'].includes(handleElement.value.type) &&
    !handleElement.value.lock
)
const selection = computed(() => (handleElement.value ? '已选中：页面对象' : '选择页面对象以编辑'))
</script>
<style scoped>
.editor-ribbon {
  grid-column: 1 / -1;
  grid-row: 2;
  min-width: 0;
  background: #fff;
  border-bottom: 1px solid #dbe3f1;
}
.office-tabs {
  height: 36px;
  display: flex;
  align-items: stretch;
  gap: 6px;
  padding: 0 20px;
  border-bottom: 1px solid #e7ecf3;
}
.office-tabs button {
  border: 0;
  border-radius: 0;
  padding: 0 20px;
  background: transparent;
}
.office-tabs button[aria-selected='true'] {
  color: #3157d5;
  box-shadow: inset 0 -2px #3157d5;
  font-weight: 600;
}
.office-tabs span {
  margin-left: auto;
  align-self: center;
  color: #64748b;
  font-size: 13px;
}
.office-ribbon {
  height: 94px;
  display: flex;
  align-items: stretch;
  padding: 8px 18px;
  gap: 16px;
  overflow-x: auto;
}
.ribbon-group {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  flex-shrink: 0;
  padding-right: 16px;
  border-right: 1px solid #e1e7ef;
}
.ribbon-group:last-child {
  border: 0;
}
.ribbon-controls {
  display: flex;
  gap: 6px;
  align-items: center;
  flex: 1;
}
.ribbon-controls button {
  padding: 6px 10px;
  min-height: 32px;
}
.ribbon-group small {
  text-align: center;
  color: #64748b;
  font-size: 13px;
}
.text-group {
  width: 560px;
}
.text-group :deep(.rich-text-base) {
  display: grid;
  grid-template-columns: 220px 145px 145px;
  grid-template-rows: 28px 28px;
  gap: 4px 8px;
}
.text-group :deep(.rich-text-base > .row) {
  margin: 0;
  min-width: 0;
}
.text-group :deep(.rich-text-base > .row:nth-child(2)) {
  grid-column: 1;
  grid-row: 2;
}
.text-group :deep(.rich-text-base > .row:nth-child(4)) {
  grid-column: 2;
  grid-row: 2;
}
.text-group :deep(.rich-text-base > .row:nth-child(5)) {
  grid-column: 3;
  grid-row: 1;
}
.text-group :deep([aria-disabled='true']) {
  opacity: 0.5;
}
.insert-group {
  min-width: 390px;
  flex: 0 0 auto;
}
.ribbon-native {
  flex: 1;
  display: flex;
  align-items: center;
}
.ribbon-native :deep(.canvas-tool) {
  width: 100%;
  height: 56px;
  border: 0;
  padding: 0;
}
.ribbon-native :deep(.left-handler),
.ribbon-native :deep(.right-handler) {
  display: none;
}
.ribbon-native :deep(.add-element-handler) {
  position: static;
  transform: none;
  align-items: center;
  flex-wrap: wrap;
}
.ribbon-native :deep(.insert-handler-item) {
  height: 44px;
  padding: 0 8px;
}
.ribbon-native :deep(.insert-handler-item .text) {
  display: inline;
}
.ribbon-native :deep(.insert-handler-item .icon) {
  margin-right: 5px;
}
.ribbon-native :deep([aria-disabled='true']) {
  opacity: 0.4;
  cursor: not-allowed;
}
.insert-group:not(.expanded) :deep(.add-element-handler > :nth-child(4)),
.insert-group:not(.expanded) :deep(.add-element-handler > :nth-child(n + 7)) {
  display: none;
}
.expanded {
  max-width: 1000px;
}
</style>
