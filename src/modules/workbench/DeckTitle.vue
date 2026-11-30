<template>
  <span v-if="row.deck.status === 'trashed'" class="deck-title" :title="row.deck.title">{{
    row.deck.title
  }}</span>
  <button
    v-else
    type="button"
    class="deck-title"
    :title="row.openBlocked ? `${row.deck.title}（${row.openBlocked}）` : row.deck.title"
    :disabled="!!row.openBlocked"
    @click="emit('open')"
  >
    {{ row.deck.title }}
  </button>
</template>
<script setup lang="ts">
import type { DeckRow } from './use-deck-actions'

/** 文稿名称：可打开时是按钮，回收站里只是文字。卡片和表格共用。 */
defineProps<{ row: DeckRow }>()
const emit = defineEmits<{ open: [] }>()
</script>
<style scoped>
.deck-title {
  display: block;
  min-height: 0;
  max-width: 100%;
  padding: 0;
  overflow: hidden;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: var(--ui-text);
  text-align: left;
  font-size: 16px;
  font-weight: 550;
  white-space: nowrap;
  text-overflow: ellipsis;
}
button.deck-title:hover:not(:disabled) {
  color: var(--ui-brand);
}
</style>
