<template>
  <div class="toolbar" :class="{ 'cloud-object-toolbar': cloudEditor }">
    <div v-if="cloudEditor && !activeElementIdList.length" class="object-empty" role="status">
      <h3>选择一个对象</h3>
      <p>点击画布上的文字、图片或图表，编辑它的样式与位置。</p>
      <p class="object-selection-hint">按住 Shift 点击可选择多个对象。</p>
    </div>
    <header v-else-if="cloudEditor" class="object-selection" aria-live="polite">
      <h3>{{ selectionTitle }}</h3>
      <p v-if="selectionLocked">所选对象已锁定，可在“排列”中选择“解锁对象”。</p>
    </header>
    <Tabs
      v-if="!cloudEditor || activeElementIdList.length"
      :tabs="currentTabs"
      :value="toolbarState"
      card
      aria-label="对象工具"
      @keydown="toolKeydown"
      @update:value="(key) => setToolbarState(key as ToolbarStates)"
    />
    <div
      v-if="!cloudEditor || activeElementIdList.length"
      class="content"
      :inert="(cloudEditor && selectionLocked) || undefined"
    >
      <p v-if="cloudEditor && !cloudPanelAvailable" role="status">
        请重新选择画布上的对象，查看可用属性。
      </p>
      <component v-else :is="currentPanelComponent"></component>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed, watch, inject } from 'vue'
import { cloudEditorKey } from '@/modules/editor/pptist-context'
import { storeToRefs } from 'pinia'
import { useMainStore } from '@/store'
import { ToolbarStates } from '@/types/toolbar'
import { ELEMENT_TYPE_ZH } from '@/configs/element'

import ElementStylePanel from './ElementStylePanel/index.vue'
import ElementPositionPanel from './ElementPositionPanel.vue'
import ElementAnimationPanel from './ElementAnimationPanel.vue'
import SlideDesignPanel from './SlideDesignPanel/index.vue'
import SlideAnimationPanel from './SlideAnimationPanel.vue'
import MultiPositionPanel from './MultiPositionPanel.vue'
import MultiStylePanel from './MultiStylePanel.vue'
import Tabs from '@/components/Tabs.vue'

const mainStore = useMainStore()
const cloudEditor = inject(cloudEditorKey, false)
const {
  activeElementIdList,
  activeElementList,
  activeGroupElementId,
  toolbarState,
  handleElement,
} = storeToRefs(mainStore)
// 只开放已有受限差异映射的原生面板，不为绕过保存门禁而重复实现编辑器。
const canCloudStyle = computed(
  () =>
    !!handleElement.value &&
    ['text', 'shape', 'table', 'line', 'image', 'chart'].includes(handleElement.value.type) &&
    !handleElement.value.lock
)
const cloudPanelAvailable = computed(
  () =>
    [ToolbarStates.EL_POSITION, ToolbarStates.MULTI_POSITION].includes(toolbarState.value) ||
    (toolbarState.value === ToolbarStates.EL_STYLE && canCloudStyle.value)
)
const selectionLocked = computed(() =>
  activeGroupElementId.value
    ? !!handleElement.value?.lock
    : activeElementList.value.some((element) => element.lock)
)
const selectionTitle = computed(() => {
  if (activeElementIdList.value.length > 1 && !activeGroupElementId.value) {
    return `已选中 ${activeElementIdList.value.length} 个对象`
  }
  return `${ELEMENT_TYPE_ZH[handleElement.value?.type ?? ''] ?? '对象'}属性`
})

const elementTabs = computed(() => [
  {
    label: '样式',
    key: ToolbarStates.EL_STYLE,
    disabled: cloudEditor && !canCloudStyle.value,
    disabledReason: handleElement.value?.lock
      ? '对象已锁定，解锁后可编辑样式'
      : '此类对象暂未开放样式编辑',
  },
  { label: '位置', key: ToolbarStates.EL_POSITION },
  { label: '动画', key: ToolbarStates.EL_ANIMATION, disabled: cloudEditor },
])
const slideTabs = [
  { label: '设计', key: ToolbarStates.SLIDE_DESIGN, disabled: cloudEditor },
  { label: '切换', key: ToolbarStates.SLIDE_ANIMATION, disabled: cloudEditor },
  { label: '动画', key: ToolbarStates.EL_ANIMATION, disabled: cloudEditor },
]
const multiSelectTabs = [
  {
    label: '样式（多选）',
    key: ToolbarStates.MULTI_STYLE,
    disabled: cloudEditor,
    disabledReason: '多个对象的样式暂未开放，请分别选择对象编辑',
  },
  { label: '位置（多选）', key: ToolbarStates.MULTI_POSITION },
]

const setToolbarState = (value: ToolbarStates) => {
  mainStore.setToolbarState(value)
}

const currentTabs = computed(() => {
  if (!activeElementIdList.value.length) return slideTabs
  else if (activeElementIdList.value.length > 1) {
    if (!activeGroupElementId.value) return multiSelectTabs

    const activeGroupElement = activeElementList.value.find(
      (item) => item.id === activeGroupElementId.value
    )
    if (activeGroupElement) return elementTabs.value
    return multiSelectTabs
  }
  return elementTabs.value
})

watch(
  currentTabs,
  () => {
    // 选择变更或锁定会改变可用工具；不能让旧样式页留在禁用状态，也不覆盖仍可用的位置页。
    const enabledTabs = currentTabs.value.filter((tab) => !tab.disabled)
    if (!enabledTabs.some((tab) => tab.key === toolbarState.value) && enabledTabs[0]) {
      mainStore.setToolbarState(enabledTabs[0].key)
    }
  },
  { immediate: true }
)

const toolKeydown = (event: KeyboardEvent) => {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
  const target = event.target as HTMLElement
  if (!target.matches('button.tab')) return
  const buttons = Array.from(
    target.parentElement?.querySelectorAll<HTMLButtonElement>('button.tab:not(:disabled)') ?? []
  )
  const index = buttons.indexOf(target as HTMLButtonElement)
  if (index < 0) return
  // 原生工具保留按钮语义；方向键跳过未开放项且不传到画布移动对象。
  event.preventDefault()
  event.stopPropagation()
  const next =
    event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? buttons.length - 1
        : (index + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length
  setToolbarState(currentTabs.value.filter((tab) => !tab.disabled)[next].key)
  buttons[next].focus()
}

const currentPanelComponent = computed(() => {
  const panelMap = {
    [ToolbarStates.EL_STYLE]: ElementStylePanel,
    [ToolbarStates.EL_POSITION]: ElementPositionPanel,
    [ToolbarStates.EL_ANIMATION]: ElementAnimationPanel,
    [ToolbarStates.SLIDE_DESIGN]: SlideDesignPanel,
    [ToolbarStates.SLIDE_ANIMATION]: SlideAnimationPanel,
    [ToolbarStates.MULTI_STYLE]: MultiStylePanel,
    [ToolbarStates.MULTI_POSITION]: MultiPositionPanel,
  }
  return panelMap[toolbarState.value] || null
})
</script>

<style lang="scss" scoped>
.toolbar {
  border-left: solid 1px $borderColor;
  background-color: #fff;
  display: flex;
  flex-direction: column;
}
.content {
  padding: 12px;
  font-size: 13px;

  @include overflow-overlay();
}
.cloud-object-toolbar {
  .object-empty,
  .object-selection {
    padding: 20px 16px;
  }

  h3 {
    margin: 0;
    color: var(--ui-text);
    font-size: 17px;
    font-weight: 600;
    line-height: 1.6;
  }

  .object-empty p,
  .object-selection p {
    margin: 8px 0 0;
    color: var(--ui-muted);
    font-size: 15px;
    line-height: 1.7;
  }

  .object-empty .object-selection-hint {
    margin-top: 20px;
    font-size: 13px;
  }

  .object-selection {
    padding-block: 12px;
    border-bottom: 1px solid var(--ui-border);
  }

  :deep(.tabs.card) {
    font-size: 15px;
  }

  :deep(.tabs .tab:focus-visible) {
    // 面板独立滚动，内收焦点轮廓避免在页签边界被裁切。
    outline-offset: -3px;
  }

  .content[inert] {
    opacity: 0.6;
  }
}
</style>
