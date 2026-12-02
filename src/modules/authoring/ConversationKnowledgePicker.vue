<template>
  <Sheet :open="modelValue" title="选择创作知识库" class="max-w-lg" @update:open="handleUpdate">
    <p class="mb-4 text-sm text-muted-foreground">
      助手会从所选知识库检索内容，作为本次PPT创作的依据。
    </p>
    <SourcePolicyPanel :deck-id="deckId" :initial-open="true" :facts-only="true" @changed="saved" />
  </Sheet>
</template>
<script setup lang="ts">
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
