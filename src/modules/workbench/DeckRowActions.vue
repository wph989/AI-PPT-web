<template>
  <Button
    v-if="row.deck.status === 'trashed'"
    size="sm"
    :disabled="!row.canRestore"
    @click="emit('restore', target($event))"
  >
    {{ translate('decks.restore') }}
  </Button>
  <template v-else>
    <Button
      :variant="link ? 'link' : 'outline'"
      size="sm"
      :disabled="!!row.openBlocked"
      :title="row.openBlocked || undefined"
      @click="emit('open')"
    >
      {{ translate('decks.open') }}
    </Button>
    <Button
      :variant="link ? 'link' : 'outline'"
      size="sm"
      :disabled="!canExport"
      :title="canExport ? undefined : translate('decks.exportPermission')"
      @click="emit('exports', target($event))"
    >
      {{ translate('decks.exports') }}
    </Button>
  </template>
</template>
<script setup lang="ts">
import { translate } from './messages'

import Button from '@/components/ui/Button.vue'
import type { DeckRow } from './use-deck-actions'

/** 一份文稿最常用的操作：回收站里是“恢复”，其余是“打开文稿”和“导出历史”。卡片和表格共用。 */
defineProps<{
  row: DeckRow
  canExport: boolean
  /** 表格行里用文字按钮，卡片上用常规按钮。 */
  link?: boolean
}>()
const emit = defineEmits<{
  open: []
  exports: [trigger: HTMLElement]
  restore: [trigger: HTMLElement]
}>()
const target = (event: MouseEvent) => event.currentTarget as HTMLElement
</script>
