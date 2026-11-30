<template>
  <ElDrawer
    :model-value="shown && !collapsed"
    :with-header="false"
    :show-close="false"
    :close-on-click-modal="false"
    :append-to-body="false"
    :before-close="requestClose"
    :size="size"
    :aria-labelledby="labelledby"
    @opened="focusHeading"
  >
    <slot />
  </ElDrawer>
</template>
<script setup lang="ts">
import { onActivated, onDeactivated, ref } from 'vue'
import { ElDrawer } from 'element-plus'

/**
 * 详情与编辑抽屉的共用宿主：挂载即展开，调用方用 v-if 决定有没有这个抽屉。
 * 不显示组件库自带的标题栏和关闭按钮（各抽屉的标题栏里有自己的“关闭”），点遮罩不关闭，避免误触丢掉草稿。
 * class、aria-busy 等属性和 closed 等组件库事件原样落到抽屉面板上。
 */
const props = withDefaults(
  defineProps<{
    /** 抽屉标题元素的id。标题须带 tabindex="-1"，展开后焦点交给它。 */
    labelledby: string
    size?: string
    /** 暂时收起但不卸载：草稿和待核对的请求留在调用方手里，再展开时原样回来。 */
    collapsed?: boolean
  }>(),
  { size: 'min(760px, calc(100vw - 80px))' }
)
const emit = defineEmits<{
  /** 用户按了 Esc。能不能关由调用方决定：保存途中或结果待核对时不响应即可。 */
  dismiss: []
}>()
const shown = ref(true)
const requestClose = () => emit('dismiss')
const focusHeading = () => document.getElementById(props.labelledby)?.focus()
// 所在页面被缓存隐藏时收起抽屉，不遮挡其他页面；回来后重新展开，草稿和待核对的请求都还在。
onDeactivated(() => (shown.value = false))
onActivated(() => (shown.value = true))
</script>
