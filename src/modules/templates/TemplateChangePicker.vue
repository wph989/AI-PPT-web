<template>
  <dialog
    ref="dialog"
    class="template-change-dialog"
    aria-labelledby="template-change-heading"
    @cancel.prevent="close"
  >
    <header class="panel-heading">
      <h2 id="template-change-heading" ref="heading" tabindex="-1">选择文稿的新模板</h2>
      <button @click="close">关闭</button>
    </header>
    <p class="muted">
      选择只填入本次修改要求。发送后助手会先说明页面、槽位及手调影响，预览确认后才应用。
    </p>
    <TemplateCatalog selection-mode="change" @start="select" />
  </dialog>
</template>
<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import TemplateCatalog from './TemplateCatalog.vue'
const props = defineProps<{ trigger: HTMLElement | null }>()
const emit = defineEmits<{
  close: []
  selected: [versionId: string, workspaceId: string | undefined]
}>()
const dialog = ref<HTMLDialogElement>(),
  heading = ref<HTMLElement>()
function close() {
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
  max-height: calc(100vh - 48px);
  overflow: auto;
  border: 1px solid #cbd6e8;
  border-radius: 12px;
  padding: 24px;
  color: #182d4d;
}
.template-change-dialog::backdrop {
  background: rgb(20 38 68 / 35%);
}
</style>
