<template>
  <select
    v-model="fullAccess"
    :aria-label="isEn ? 'Permission mode' : '权限模式'"
    :title="
      isEn
        ? 'Full access starts generation and applies edits without confirmation in this deck.'
        : '全部权限会直接开始生成并应用当前文稿的修改，无需确认。'
    "
    class="h-8 max-w-32 cursor-pointer rounded-lg border border-border bg-card px-1.5 text-xs font-medium focus-visible:outline-2 focus-visible:outline-blue-600"
    :class="fullAccess ? 'text-blue-700 dark:text-blue-300' : 'text-foreground'"
  >
    <option :value="false">{{ isEn ? 'Review first' : '默认确认' }}</option>
    <option :value="true">{{ isEn ? 'Full access' : '全部权限' }}</option>
  </select>
</template>

<script setup lang="ts">
defineProps<{ isEn: boolean }>()
const fullAccess = defineModel<boolean>({ required: true })
</script>
