<template>
  <Dialog
    open
    labelledby="source-selection-title"
    :title="translate('decks.addSources')"
    :trigger="trigger"
    :class="
      expanded ? 'w-[calc(100vw-100px)] max-w-none' : 'w-[min(1100px,calc(100vw-48px))] max-w-none'
    "
    @dismiss="close"
  >
    <template #header-actions>
      <Button
        :disabled="locked"
        :title="locked ? translate('decks.sourcesBusy') : undefined"
        @click="close"
      >
        {{ translate('decks.finishSelection') }}
      </Button>
    </template>

    <p class="mb-4 rounded-lg bg-accent px-4 py-3 text-sm text-foreground">
      {{ translate('workbench.sourceHint') }}
    </p>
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
      {{
        translate('decks.sourceCounts', {
          libraries: libraries.length,
          sources: attachments.length,
        })
      }}
    </footer>
  </Dialog>
</template>
<script setup lang="ts">
import { translate } from './messages'

import { ref } from 'vue'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import type { ConversationAttachment } from '../authoring/conversation-attachments'
import { asyncView } from '../ui/async-view'
import type { SelectedLibrary } from './topic-creation-recovery'

/** 工作台创作前选择资料的窗口：选整个知识库或已解析的资料版本，也可以先上传再选。 */
defineProps<{
  /** 原创作请求待核对时锁定原选择，只能查看。 */
  disabled: boolean
  trigger: HTMLElement | null
}>()
const emit = defineEmits<{ close: [] }>()
const attachments = defineModel<ConversationAttachment[]>('attachments', { required: true })
const libraries = defineModel<SelectedLibrary[]>('libraries', { required: true })
const ConversationAttachments = asyncView(
  () => import('../authoring/ConversationAttachments.vue'),
  {
    get label() {
      return translate('decks.sourceSelection')
    },
  }
)
const locked = ref(false),
  expanded = ref(false)
function close() {
  if (!locked.value) emit('close')
}
</script>
