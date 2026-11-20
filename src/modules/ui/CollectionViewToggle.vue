<template>
  <div class="view-toggle" role="group" :aria-label="label">
    <ElButton
      :disabled="disabled"
      :aria-pressed="modelValue === 'cards'"
      native-type="button"
      @click="emit('update:modelValue', 'cards')"
      >卡片</ElButton
    >
    <ElButton
      :disabled="disabled"
      :aria-pressed="modelValue === 'list'"
      native-type="button"
      @click="emit('update:modelValue', 'list')"
      >列表</ElButton
    >
    <slot />
  </div>
</template>
<script setup lang="ts">
import { ElButton } from 'element-plus'
withDefaults(defineProps<{ modelValue: 'cards' | 'list'; disabled?: boolean; label?: string }>(), {
  label: '显示方式',
})
const emit = defineEmits<{ 'update:modelValue': [value: 'cards' | 'list'] }>()
</script>
<style scoped>
.view-toggle {
  display: flex;
  gap: 6px;
}
.view-toggle :deep(button[aria-pressed='true']) {
  color: var(--ui-brand);
  background: #edf3fc;
  border-color: #c4d5ef;
}
</style>
