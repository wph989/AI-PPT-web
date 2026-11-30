<template>
  <div :class="['conversation-composer', { compact }]">
    <form @submit.prevent.self="emit('send')">
      <div class="composer-options">
        <div class="composer-sources">
          <ElButton
            id="conversation-knowledge-trigger"
            :disabled="locked || !canEditDocument || taskRunning"
            :title="
              taskRunning ? '本轮正在使用已选来源，完成后可更改知识库' : '选择生成PPT时使用的知识库'
            "
            @click="emit('openKnowledge')"
          >
            <AppIcon name="book" />
            {{ knowledgeCount ? `知识库 · 已选 ${knowledgeCount} 个` : '选择知识库' }}
          </ElButton>
        </div>
        <details class="message-options">
          <summary>
            消息附件<span v-if="attachments.length"> · 已选 {{ attachments.length }} 个</span>
          </summary>
          <ConversationAttachments
            :model-value="attachments"
            :disabled="locked"
            @update:model-value="emit('update:attachments', $event)"
          />
        </details>
        <p v-if="templateSelection" class="muted" role="status">
          待提案模板：{{ templateSelection.versionId }} ·
          {{ templateSelection.workspaceId ? '团队模板' : '个人模板'
          }}<ElButton :disabled="locked" @click="emit('clearTemplate')">清除模板选择</ElButton>
        </p>
      </div>
      <label for="conversation-input" class="sr-only">消息</label>
      <textarea
        id="conversation-input"
        v-model="draftText"
        rows="4"
        maxlength="20000"
        :disabled="locked"
        placeholder="告诉我你想做什么，例如：用所选知识库生成一份产品介绍PPT"
        @keydown="keydown"
      />
      <div class="row-actions">
        <span class="composer-key-hint muted">Enter 发送 · Shift+Enter 换行</span>
        <ElButton
          v-if="pending"
          type="primary"
          :disabled="sending || !canWrite"
          @click="emit('retry')"
        >
          核对上次消息
        </ElButton>
        <ElButton
          v-else
          type="primary"
          native-type="submit"
          :disabled="sending || loading || !canWrite || !draft.trim() || awaitingTask"
          :title="awaitingTask ? '正在核对创作任务，完成后可以继续发送' : undefined"
        >
          {{ sending ? '正在发送…' : taskRunning ? '追加要求' : '发送消息' }}
        </ElButton>
        <span v-if="!canWrite" class="muted">当前账号没有创作或模型使用权限。</span>
      </div>
    </form>
  </div>
</template>
<script setup lang="ts">
import { computed, defineAsyncComponent } from 'vue'
import { ElButton } from 'element-plus'
import AppIcon from '../ui/AppIcon.vue'
import type { ConversationAttachment } from './conversation-attachments'
import type { TemplateSelection } from './conversation-recovery'

const ConversationAttachments = defineAsyncComponent(() => import('./ConversationAttachments.vue'))

// 输入区：消息草稿、知识库与附件入口、待提案模板。草稿和附件由页面持有并随恢复记录保存。
const props = defineProps<{
  draft: string
  attachments: ConversationAttachment[]
  /** 编辑状态下位于右侧面板，留白与按钮收紧。 */
  compact: boolean
  /** 上次消息的受理结果待核对：先核对，不能发送新消息。 */
  pending: boolean
  sending: boolean
  /** 工作区正在读取，暂不发送。 */
  loading: boolean
  canWrite: boolean
  canEditDocument: boolean
  /** 本轮创作任务仍在进行：新消息作为追加要求，来源范围不可更改。 */
  taskRunning: boolean
  /** 已受理的任务尚未核对出来，暂不能继续发送。 */
  awaitingTask: boolean
  knowledgeCount: number
  templateSelection: TemplateSelection | null
}>()
const emit = defineEmits<{
  'update:draft': [string]
  'update:attachments': [ConversationAttachment[]]
  send: []
  retry: []
  openKnowledge: []
  clearTemplate: []
}>()
const locked = computed(() => props.pending || props.sending)
const draftText = computed({
  get: () => props.draft,
  set: (value) => emit('update:draft', value),
})
function keydown(event: KeyboardEvent) {
  // 中文输入法的确认键不能当作发送；Shift+Enter保留原生换行。
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return
  event.preventDefault()
  if (!props.sending && !props.loading) emit('send')
}
</script>
<style scoped>
.conversation-composer {
  display: flex;
  flex: 0 1 auto;
  min-height: 0;
  max-height: 70%;
  padding: 16px 24px 20px;
  border-top: 1px solid #e5e9f1;
  background: #fff;
}
.conversation-composer.compact {
  padding: 12px 16px 16px;
  border-top-color: #dbe3f1;
}
form {
  display: flex;
  flex-direction: column;
  min-height: 0;
  width: 100%;
}
.composer-options {
  /* 附件和选项独立滚动，不能把消息正文与发送按钮推到面板之外。 */
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 3px;
  margin: -3px -3px 12px;
  overflow-wrap: anywhere;
}
.composer-options :deep(:focus-visible) {
  /* 滚动区会裁切外扩轮廓，内收后边缘控件仍有完整键盘焦点。 */
  outline-offset: -3px;
  scroll-margin-block: 6px;
}
.composer-options :deep(.attachment-picker) {
  border: 0;
  padding: 12px 0 0;
  margin: 0;
}
.composer-sources {
  display: flex;
  align-items: center;
  margin-bottom: 10px;
}
.composer-sources button {
  max-width: 100%;
  white-space: normal;
  text-align: left;
}
.message-options {
  margin-top: 14px;
}
.compact .message-options {
  margin: 10px 0;
  font-size: 13px;
}
.message-options summary {
  color: #3157d5;
  cursor: pointer;
}
textarea {
  flex-shrink: 0;
  min-height: 88px;
  max-height: 200px;
  resize: vertical;
}
.compact textarea {
  height: 88px;
}
form > .row-actions {
  flex-shrink: 0;
  justify-content: flex-end;
  margin-top: 12px;
}
.compact form > .row-actions {
  margin-top: 8px;
}
.compact form > .row-actions button {
  min-height: 34px;
  padding: 6px 12px;
}
.composer-key-hint {
  margin-inline-end: auto;
  font-size: 13px;
}
</style>
