<template>
  <dialog
    ref="dialog"
    class="template-change-dialog"
    aria-labelledby="template-change-heading"
    @cancel.prevent="close"
  >
    <header class="panel-heading">
      <h2 id="template-change-heading" ref="heading" tabindex="-1">选择文稿的新模板</h2>
      <ElButton :disabled="locked" @click="close" native-type="button">关闭</ElButton>
    </header>
    <p class="muted">
      选择只填入本次修改要求。发送后助手会先说明页面、槽位及手调影响，预览确认后才应用。
    </p>
    <p v-if="locked" class="muted">
      请先保存或放弃布局修改，或核对正在进行的操作，再关闭选择窗口。
    </p>
    <TemplateCatalog selection-mode="change" @start="select" @locked="locked = $event" />
  </dialog>
</template>
<script setup lang="ts">
import { ElButton } from 'element-plus'

import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import TemplateCatalog from './TemplateCatalog.vue'
const props = defineProps<{ trigger: HTMLElement | null }>()
const emit = defineEmits<{
  close: []
  selected: [versionId: string, workspaceId: string | undefined]
}>()
const dialog = ref<HTMLDialogElement>(),
  heading = ref<HTMLElement>(),
  locked = ref(false)
function close() {
  if (locked.value) return
  emit('close')
}
function select(versionId: string, _trigger: HTMLElement, workspaceId: string | undefined) {
  emit('selected', versionId, workspaceId)
}
onMounted(async () => {
  dialog.value?.showModal()
  await nextTick()
  heading.value?.focus()
})
onBeforeUnmount(() => {
  dialog.value?.close()
  props.trigger?.focus()
})
</script>
<style scoped>
.template-change-dialog {
  width: min(1100px, calc(100vw - 48px));
  max-height: calc(100vh - 80px);
  overflow: auto;
  border: 1px solid #cbd6e8;
  border-radius: 12px;
  padding: 24px;
  color: #182d4d;
}
.template-change-dialog :deep(.design-page) {
  padding: 24px 0 0;
}
.template-change-dialog > header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  position: sticky;
  top: -24px;
  z-index: 2;
  padding: 20px 24px;
  margin: -24px -24px 16px;
  border-bottom: 1px solid #dbe3f1;
  background: #fff;
}
.template-change-dialog > header h2 {
  margin: 0;
}
.template-change-dialog :deep(.resource-editor),
.template-change-dialog :deep(#version-detail-title) {
  /* 版本区交接焦点后仍需留出固定标题的空间，避免标题和关闭入口互相遮挡。 */
  scroll-margin-top: 100px;
}
.template-change-dialog :deep(.template-browse-heading) {
  flex-wrap: wrap;
}
.template-change-dialog::backdrop {
  background: rgb(20 38 68 / 35%);
}
</style>
