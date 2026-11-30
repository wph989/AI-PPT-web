<template>
  <ModalDialog
    class="resource-dialog source-selection-dialog"
    :class="{ 'source-management-dialog': expanded }"
    labelledby="source-selection-title"
    :trigger="trigger"
    @dismiss="close"
  >
    <header>
      <div>
        <h2 id="source-selection-title" tabindex="-1">添加资料或知识库</h2>
        <p class="muted">选择整个知识库或已解析的原件版本，也可上传资料后等待解析。</p>
      </div>
      <ElButton
        type="primary"
        native-type="button"
        :disabled="locked"
        :title="locked ? '资料上传或知识库操作尚未结束，结束后才能完成选择' : undefined"
        @click="close"
        >完成选择</ElButton
      >
    </header>
    <ConversationAttachments
      v-model="attachments"
      v-model:selected-libraries="libraries"
      initially-open
      :disabled="disabled"
      @locked="locked = $event"
      @management-open="expanded = $event"
    />
    <footer>
      <span class="muted"
        >已选择 {{ libraries.length }} 个知识库、{{ attachments.length }} 个资料版本</span
      >
    </footer>
  </ModalDialog>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import { ElButton } from 'element-plus'
import type { ConversationAttachment } from '../authoring/conversation-attachments'
import { asyncView } from '../ui/async-view'
import ModalDialog from '../ui/ModalDialog.vue'

/** 工作台创作前选择资料的窗口：选整个知识库或已解析的资料版本，也可以先上传再选。 */
defineProps<{
  /** 原创作请求待核对时锁定原选择，只能查看。 */
  disabled: boolean
  trigger: HTMLElement | null
}>()
const emit = defineEmits<{ close: [] }>()
const attachments = defineModel<ConversationAttachment[]>('attachments', { required: true })
const libraries = defineModel<{ id: string; name: string }[]>('libraries', { required: true })
// 资料选择连带上传和知识库管理，体积大：窗口先出来，内容随后补上。
const ConversationAttachments = asyncView(
  () => import('../authoring/ConversationAttachments.vue'),
  { label: '资料选择' }
)
/** 上传或知识库操作尚未结束：此时关窗会绕过对未确认请求的保护。 */
const locked = ref(false),
  /** 展开了知识库管理：窗口加宽，容纳资料表格。 */
  expanded = ref(false)
function close() {
  if (!locked.value) emit('close')
}
</script>
<style scoped>
.source-selection-dialog {
  width: min(1100px, calc(100vw - 100px));
}
.source-management-dialog {
  width: calc(100vw - 100px);
}
.source-selection-dialog footer {
  margin-top: 22px;
  padding-top: 18px;
  border-top: 1px solid var(--ui-border);
}
</style>
