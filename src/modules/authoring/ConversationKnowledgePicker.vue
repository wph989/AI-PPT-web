<template>
  <Sheet
    :open="modelValue"
    :title="translate('选择创作知识库')"
    class="max-w-lg"
    @update:open="handleUpdate"
  >
    <SourcePolicyPanel :deck-id="deckId" :initial-open="true" :facts-only="true" @changed="saved" />
  </Sheet>
</template>
<script setup lang="ts">
import { translate } from './messages'

import { defineAsyncComponent, nextTick } from 'vue'
import Sheet from '@/components/ui/Sheet.vue'

const SourcePolicyPanel = defineAsyncComponent(() => import('../knowledge/SourcePolicyPanel.vue'))
defineProps<{ modelValue: boolean; deckId: string }>()
const emit = defineEmits<{ 'update:modelValue': [boolean]; changed: [] }>()

function saved() {
  emit('changed')
  handleUpdate(false)
}

async function handleUpdate(next: boolean) {
  emit('update:modelValue', next)
  if (!next) {
    await nextTick()
    document.getElementById('conversation-knowledge-trigger')?.focus()
  }
}
</script>
