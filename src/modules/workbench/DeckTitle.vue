<template>
  <span
    v-if="row.deck.status === 'trashed'"
    class="deck-title block max-w-full truncate text-[15px] font-medium text-foreground"
    :title="row.deck.title"
  >
    {{ row.deck.title }}
  </span>
  <button
    v-else
    type="button"
    class="deck-title block max-w-full truncate bg-transparent border-0 p-0 text-left text-[15px] font-medium text-foreground hover:text-primary transition-colors cursor-pointer disabled:cursor-not-allowed disabled:text-muted-foreground"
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
