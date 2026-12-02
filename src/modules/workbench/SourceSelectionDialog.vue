<template>
  <Dialog
    open
    labelledby="source-selection-title"
    title="添加资料或知识库"
    description="选择整个知识库或已解析的原件版本，也可上传资料后等待解析。"
    :trigger="trigger"
    :class="
      expanded ? 'w-[calc(100vw-100px)] max-w-none' : 'w-[min(1100px,calc(100vw-48px))] max-w-none'
    "
    @dismiss="close"
  >
    <template #header-actions>
      <Button
        :disabled="locked"
        :title="locked ? '资料上传或知识库操作尚未结束，结束后才能完成选择' : undefined"
        @click="close"
      >
        完成选择
      </Button>
    </template>

    <div class="pb-4">
      <ConversationAttachments
        v-model="attachments"
        v-model:selected-libraries="libraries"
        initially-open
        :disabled="disabled"
        @locked="locked = $event"
        @management-open="expanded = $event"
      />
    </div>

    <footer class="pt-3 border-t border-border/70 text-xs text-muted-foreground tabular-nums">
      已选择 {{ libraries.length }} 个知识库、{{ attachments.length }} 个资料版本
    </footer>
  </Dialog>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import type { ConversationAttachment } from '../authoring/conversation-attachments'
import { asyncView } from '../ui/async-view'

/** 工作台创作前选择资料的窗口：选整个知识库或已解析的资料版本，也可以先上传再选。 */
defineProps<{
  /** 原创作请求待核对时锁定原选择，只能查看。 */
  disabled: boolean
  trigger: HTMLElement | null
}>()
const emit = defineEmits<{ close: [] }>()
const attachments = defineModel<ConversationAttachment[]>('attachments', { required: true })
const libraries = defineModel<{ id: string; name: string }[]>('libraries', { required: true })
const ConversationAttachments = asyncView(
  () => import('../authoring/ConversationAttachments.vue'),
  { label: '资料选择' }
)
const locked = ref(false),
  expanded = ref(false)
function close() {
  if (!locked.value) emit('close')
}
</script>
