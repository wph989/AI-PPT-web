<template>
  <ModalDialog
    class="resource-dialog template-change-dialog"
    labelledby="template-change-heading"
    :trigger="trigger"
    @dismiss="closeByEscape"
  >
    <header>
      <h2 id="template-change-heading" tabindex="-1">选择文稿的新模板</h2>
      <ElButton
        native-type="button"
        :disabled="locked"
        :title="locked ? '请先处理未保存的修改或正在进行的操作' : undefined"
        @click="close"
      >
        关闭
      </ElButton>
    </header>
    <p class="muted">
      选择只填入本次修改要求。发送后助手会先说明页面、槽位及手调影响，预览确认后才应用。
    </p>
    <p v-if="locked" class="muted">
      请先保存或放弃布局修改，或核对正在进行的操作，再关闭选择窗口。
    </p>
    <TemplateCatalog
      ref="catalog"
      selection-mode="change"
      @start="select"
      @locked="locked = $event"
    />
  </ModalDialog>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import { ElButton } from 'element-plus'
import ModalDialog from '../ui/ModalDialog.vue'
import TemplateCatalog from './TemplateCatalog.vue'

/** 给当前文稿换模板时的选择窗口：在窗口里浏览模板库，选定一个确切版本。 */
defineProps<{ trigger: HTMLElement | null }>()
const emit = defineEmits<{
  close: []
  selected: [versionId: string, workspaceId: string | undefined]
}>()
const catalog = ref<InstanceType<typeof TemplateCatalog>>(),
  locked = ref(false)
function close() {
  // 打开着的在线预览只读时直接随窗口关闭；有未保存的调整时由预览自己显示放弃确认，窗口留着。
  if (locked.value || catalog.value?.requestLeave() === false) return
  emit('close')
}
function closeByEscape() {
  // 预览里的编辑画布用 Esc 取消对象选择；预览打开时 Esc 不关窗，改用“关闭”按钮。
  if (!catalog.value?.previewing()) close()
}
function select(versionId: string, _trigger: HTMLElement, workspaceId: string | undefined) {
  emit('selected', versionId, workspaceId)
}
</script>
<style scoped>
.template-change-dialog {
  width: min(1100px, calc(100vw - 48px));
}
.template-change-dialog > header {
  align-items: center;
}
.template-change-dialog > header h2 {
  margin: 0;
}
.template-change-dialog :deep(.design-page) {
  padding: 24px 0 0;
}
.template-change-dialog :deep(.resource-editor),
.template-change-dialog :deep(#version-detail-title) {
  /* 版本区交接焦点后仍需留出固定标题的空间，避免标题和关闭入口互相遮挡。 */
  scroll-margin-top: 100px;
}
.template-change-dialog :deep(.template-browse-heading) {
  flex-wrap: wrap;
}
</style>
