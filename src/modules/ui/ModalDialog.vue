<template>
  <dialog
    ref="dialog"
    :aria-labelledby="labelledby"
    @cancel.prevent="emit('dismiss')"
    @close="restore"
  >
    <slot />
  </dialog>
</template>
<script setup lang="ts">
import { onActivated, onBeforeUnmount, onDeactivated, onMounted, ref } from 'vue'

/**
 * 原生模态窗口的共用宿主：挂载即打开，卸载即关闭，调用方用 v-if 决定有没有这个窗口。
 * 焦点圈定、背景失效和 Esc 由浏览器负责；这里只做各处都要做的三件事：
 * 初始焦点、不该关的时候不被关掉、所在页面被缓存隐藏时退出顶层。
 */
const props = defineProps<{
  /** 窗口标题元素的id。标题须带 tabindex="-1"，打开时默认把焦点交给它。 */
  labelledby: string
  /** 打开窗口的按钮。打开前有过等待、或入口在会收起的菜单里时传入，关闭后焦点回到这里。 */
  trigger?: HTMLElement | null
}>()
const emit = defineEmits<{
  /** 用户按了 Esc。能不能关由调用方决定：保存途中或结果待核对时不响应即可。 */
  dismiss: []
}>()
const dialog = ref<HTMLDialogElement>()
let wanted = false
function show() {
  const element = dialog.value
  wanted = true
  if (!element || element.open) return
  element.showModal()
  // 内容里带 autofocus 的控件已由浏览器取得焦点时不抢；否则交给标题，读屏先读出窗口名称。
  if (!element.querySelector(':focus')?.hasAttribute('autofocus'))
    document.getElementById(props.labelledby)?.focus()
}
function hide() {
  wanted = false
  dialog.value?.close()
}
// 连按两次 Esc 时浏览器不再允许拦截，窗口会被直接关掉，而页面状态仍认为它开着：
// 立刻重新打开，不留下一个看不见却挡着操作的窗口。
function restore() {
  if (wanted) show()
}
onMounted(show)
// 被缓存隐藏的页面整体移出文档，原生窗口随之失去模态状态：先正常关闭，回来时重新以模态打开。
onDeactivated(hide)
onActivated(show)
onBeforeUnmount(() => {
  // 关闭时浏览器把焦点还给打开前的元素；它已不在原处时由 trigger 兜底。
  hide()
  if (props.trigger?.isConnected) props.trigger.focus()
})
</script>
