<template>
  <ElDrawer
    v-model="open"
    title="选择创作知识库"
    size="460px"
    append-to-body
    destroy-on-close
    @closed="restoreFocus"
  >
    <p class="muted">助手会从所选知识库检索内容，作为本次PPT创作的依据。</p>
    <SourcePolicyPanel :deck-id="deckId" :initial-open="true" :facts-only="true" @changed="saved" />
  </ElDrawer>
</template>
<script setup lang="ts">
import { computed, defineAsyncComponent } from 'vue'
import { ElDrawer } from 'element-plus'
const SourcePolicyPanel = defineAsyncComponent(() => import('../knowledge/SourcePolicyPanel.vue'))
const props = defineProps<{ modelValue: boolean; deckId: string }>()
const emit = defineEmits<{ 'update:modelValue': [boolean]; changed: [] }>()
const open = computed({
  get: () => props.modelValue,
  set: (value) => emit('update:modelValue', value),
})
function saved() {
  emit('changed')
  open.value = false
}
function restoreFocus() {
  // 选择器位于全局Drawer，关闭后交还原输入区按钮，避免焦点落回画布。
  document.getElementById('conversation-knowledge-trigger')?.focus()
}
</script>
