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
          <button aria-label="撤销" :disabled="!canUndo" @click="undo">
            <svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M8 4 3 9l5 5M3 9h11a6 6 0 0 1 0 12" />
            </svg>
          </button>
          <button aria-label="重做" :disabled="!canRedo" @click="redo">
            <svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="m16 4 5 5-5 5M21 9H10a6 6 0 0 0 0 12" />
            </svg>
          </button>
        </div>
        <small>编辑历史</small>
      </div>
      <div v-show="active === '开始' && textSelected" class="ribbon-group text-group">
        <RichTextBase :inert="!textSelected || undefined" :aria-disabled="!textSelected" />
        <small>字体与段落 · 选择文字后编辑</small>
      </div>
      <div
        v-show="active === '开始' || active === '插入'"
        :class="['ribbon-group', 'insert-group', { expanded: active === '插入' }]"
      >
        <div id="editor-ribbon-tools" class="ribbon-native"></div>
        <small>插入对象</small>
      </div>
      <div v-show="active === '排列'" class="ribbon-group">
        <div class="ribbon-controls" role="group" aria-label="组合操作">
          <button :disabled="!canCombine" title="组合（Ctrl + G）" @click="combine">
            <i-icon-park-outline:group />组合
          </button>
          <button :disabled="!canUncombine" title="取消组合（Ctrl + Shift + G）" @click="uncombine">
            <i-icon-park-outline:ungroup />取消组合
          </button>
        </div>
      </div>
      <div v-show="active === '排列'" class="ribbon-group">
        <div class="ribbon-controls" role="group" aria-label="对象层级">
          <button :disabled="!canRaise" title="上移一层" @click="arrange(ElementOrderCommands.UP)">
            <i-icon-park-outline:bring-to-front />上移一层
          </button>
          <button
            :disabled="!canLower"
            title="下移一层"
            @click="arrange(ElementOrderCommands.DOWN)"
          >
            <i-icon-park-outline:sent-to-back />下移一层
          </button>
          <button
            :disabled="!canRaise"
            title="置于顶层（Alt + F）"
            @click="arrange(ElementOrderCommands.TOP)"
          >
            <i-icon-park-outline:bring-to-front-one />置于顶层
          </button>
          <button
            :disabled="!canLower"
            title="置于底层（Alt + B）"
            @click="arrange(ElementOrderCommands.BOTTOM)"
          >
            <i-icon-park-outline:send-to-back />置于底层
          </button>
        </div>
      </div>
      <div v-show="active === '排列'" class="ribbon-group">
        <div class="ribbon-controls" role="group" aria-label="对象锁定">
          <button
            :disabled="!activeElementList.length"
            title="锁定选中对象（Ctrl + L）"
            @click="lockElement()"
          >
            <i-icon-park-outline:lock />锁定对象
          </button>
          <ElDropdown
            ref="unlockMenu"
            trigger="click"
            :disabled="!lockedElements.length"
            :persistent="false"
            :append-to="unlockTrigger?.$el.closest('dialog') ?? 'body'"
            @command="unlock"
            @keydown.esc.stop.prevent="closeUnlockMenu"
          >
            <ElButton
              ref="unlockTrigger"
              class="ribbon-unlock-trigger"
              :disabled="!lockedElements.length"
              title="选择本页已锁定的对象以解锁"
            >
              <i-icon-park-outline:unlock />解锁对象<i-icon-park-outline:down />
            </ElButton>
            <template #dropdown>
              <ElDropdownMenu
                class="unlock-object-menu"
                @keydown.esc.stop.prevent="closeUnlockMenu"
              >
                <ElDropdownItem
                  v-for="element in lockedElements"
                  :key="element.id"
                  :command="element.id"
                  :disabled="brandProtection?.has(element.id)"
                  :title="objectLabel(element)"
                >
                  <span class="unlock-object-label">{{ objectLabel(element) }}</span>
                  <span v-if="brandProtection?.has(element.id)">品牌保护</span>
                </ElDropdownItem>
              </ElDropdownMenu>
            </template>
          </ElDropdown>
        </div>
      </div>
      <p v-show="active === '排列'" class="arrange-selection" role="status">
        {{
          activeElementList.length > 1
            ? `已选中 ${activeElementList.length} 个对象`
            : handleElement
              ? '调整选中对象的层级，或锁定以防误改'
              : '选择一个对象以调整层级'
        }}
      </p>
      <div v-show="active === '视图'" class="ribbon-group">
        <div class="ribbon-controls">
          <button @click="enterScreening">播放预览</button>
          <button @click="resetCanvas">适应窗口</button>
          <button @click="$emit('panel', 'AI助手')">AI 助手</button>
          <button @click="$emit('panel', '对象')">对象属性</button>
          <button @click="$emit('panel', '资料')">文稿资料</button>
        </div>
        <small>视图</small>
      </div>
    </div>
  </section>
</template>
<script setup lang="ts">
import { computed, inject, nextTick, provide, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { useMainStore, useSnapshotStore, useSlidesStore } from '@/store'
import { ElButton, ElDropdown, ElDropdownItem, ElDropdownMenu } from 'element-plus'
import type { PPTElement } from '@/types/slides'
import { ElementOrderCommands } from '@/types/edit'
import { ELEMENT_TYPE_ZH } from '@/configs/element'
import { htmlToText } from '@/utils/common'
import useLockElement from '@/hooks/useLockElement'
import useCombineElement from '@/hooks/useCombineElement'
import useOrderElement from '@/hooks/useOrderElement'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'
import useScaleCanvas from '@/hooks/useScaleCanvas'
import useScreening from '@/hooks/useScreening'
import RichTextBase from '@/views/Editor/Toolbar/common/RichTextBase.vue'
import { cloudEditorKey, cloudHistoryKey, cloudBrandProtectionKey } from './pptist-context'
import { tabKeydown } from '../shared/tab-keyboard'

defineProps<{ disabled: boolean }>()
defineEmits<{ panel: [name: 'AI助手' | '对象' | '资料'] }>()
// 原生文字命令与统一历史出口保持同一编辑状态，云端动作不能回放旧整稿快照。
provide(cloudEditorKey, true)
const tabs = ['开始', '插入', '排列', '视图']
const active = ref('开始')
const { handleElement, activeElementList, activeGroupElementId } = storeToRefs(useMainStore())
const { currentSlide } = storeToRefs(useSlidesStore())
const brandProtection = inject(cloudBrandProtectionKey, null)
const { lockElement, unlockElement } = useLockElement()
const { canCombine, canUncombine, combineElements, uncombineElements } = useCombineElement()
const { orderElement } = useOrderElement()
const lockedElements = computed(() =>
  [...(currentSlide.value?.elements ?? [])].reverse().filter((element) => element.lock)
)
const selectedIndex = computed(
  () =>
    currentSlide.value?.elements.findIndex((element) => element.id === handleElement.value?.id) ??
    -1
)
const canRaise = computed(
  () =>
    selectedIndex.value >= 0 &&
    !handleElement.value?.lock &&
    selectedIndex.value < currentSlide.value.elements.length - 1
)
const canLower = computed(() => selectedIndex.value > 0 && !handleElement.value?.lock)
const unlockMenu = ref<InstanceType<typeof ElDropdown>>()
const unlockTrigger = ref<InstanceType<typeof ElButton>>()
function objectLabel(element: PPTElement) {
  const text =
    element.type === 'text'
      ? htmlToText(element.content)
      : element.type === 'shape' && element.text
        ? htmlToText(element.text.content)
        : element.name
  return (
    text?.trim() ||
    `${ELEMENT_TYPE_ZH[element.type]} ${currentSlide.value.elements.findIndex((entry) => entry.id === element.id) + 1}`
  )
}
function focusCanvas() {
  // 功能区操作后回到画布，后续方向键和原生快捷键继续作用于同一选区。
  void nextTick(() => document.querySelector<HTMLElement>('.cloud-pptist .canvas')?.focus())
}
function arrange(command: ElementOrderCommands) {
  if (!handleElement.value || handleElement.value.lock) return
  orderElement(handleElement.value, command)
  focusCanvas()
}
function combine() {
  combineElements()
  focusCanvas()
}
function uncombine() {
  uncombineElements()
  focusCanvas()
}
function unlock(id: string) {
  const element = currentSlide.value.elements.find((entry) => entry.id === id)
  if (!element || brandProtection?.value.has(id)) return
  unlockElement(element)
  focusCanvas()
}
function closeUnlockMenu() {
  unlockMenu.value?.handleClose()
  unlockTrigger.value?.$el.focus()
}
const nativeHistory = storeToRefs(useSnapshotStore())
const cloudHistory = inject(cloudHistoryKey, null)
const canUndo = computed(() => cloudHistory?.canUndo.value ?? nativeHistory.canUndo.value)
const canRedo = computed(() => cloudHistory?.canRedo.value ?? nativeHistory.canRedo.value)
const { undo, redo } = useHistorySnapshot()
const { resetCanvas } = useScaleCanvas()
const { enterScreening } = useScreening()
const textSelected = computed(
  () =>
    !!handleElement.value &&
    ['text', 'shape'].includes(handleElement.value.type) &&
    !handleElement.value.lock
)
const selection = computed(() => {
  if (!activeElementList.value.length) return '选择画布对象以编辑'
  if (activeElementList.value.length > 1 && !activeGroupElementId.value)
    return `已选中：${activeElementList.value.length} 个对象`
  return `已选中：${ELEMENT_TYPE_ZH[handleElement.value?.type ?? ''] ?? '对象'}`
})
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
  /* 选择文字时只切换工具可见性；固定高度避免画布在双击之间移动而丢失编辑焦点。 */
  height: 80px;
  box-sizing: border-box;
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
.ribbon-controls button svg {
  flex-shrink: 0;
}
.arrange-selection {
  align-self: center;
  margin: 0;
  color: #64748b;
  font-size: 13px;
}
.unlock-object-menu {
  max-width: 320px;
  max-height: 300px;
  overflow-y: auto;
}
.unlock-object-menu :deep(.el-dropdown-menu__item) {
  gap: 8px;
}
.ribbon-unlock-trigger :deep(span) {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.unlock-object-label {
  display: block;
  max-width: 230px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ribbon-group small {
  display: none;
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
  height: 40px;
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
  height: 36px;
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
