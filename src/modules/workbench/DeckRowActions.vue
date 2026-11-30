<template>
  <ElButton
    v-if="row.deck.status === 'trashed'"
    type="primary"
    :disabled="!row.canRestore"
    @click="emit('restore', target($event))"
    >恢复</ElButton
  >
  <template v-else>
    <ElButton
      :link="link"
      :disabled="!!row.openBlocked"
      :title="row.openBlocked || undefined"
      @click="emit('open')"
      >打开文稿</ElButton
    ><ElButton
      :link="link"
      :disabled="!canExport"
      :title="canExport ? undefined : '需要文稿和导出历史读取权限'"
      @click="emit('exports', target($event))"
      >导出历史</ElButton
    >
  </template>
</template>
<script setup lang="ts">
import { ElButton } from 'element-plus'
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
  /** 窗口关闭后焦点要回到的按钮一并交出。 */
  exports: [trigger: HTMLElement]
  restore: [trigger: HTMLElement]
}>()
const target = (event: MouseEvent) => event.currentTarget as HTMLElement
</script>
