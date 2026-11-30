<template>
  <div class="editor-side-header">
    <div class="editor-side-tabs" role="tablist" aria-label="编辑侧面板">
      <ElButton
        v-for="tab in sideTabs"
        :key="tab"
        role="tab"
        :id="`side-tab-${tab}`"
        :aria-controls="`side-panel-${tab}`"
        :tabindex="modelValue === tab ? 0 : -1"
        :aria-selected="modelValue === tab"
        @keydown="tabKeydown($event, (index) => emit('update:modelValue', sideTabs[index]))"
        @click="emit('update:modelValue', tab)"
      >
        {{ tab }}
      </ElButton>
    </div>
    <ElButton
      class="expand-conversation"
      aria-label="展开对话"
      title="展开对话与文稿资料"
      @click="emit('expand')"
    >
      <AppIcon name="fullScreen" />
    </ElButton>
    <ElButton
      class="collapse-side-panel"
      aria-label="收起辅助面板"
      title="扩大画布"
      @click="emit('collapse')"
    >
      <AppIcon name="close" />
    </ElButton>
  </div>
</template>
<script setup lang="ts">
import { ElButton } from 'element-plus'
import AppIcon from '../ui/AppIcon.vue'
import { tabKeydown } from '../shared/tab-keyboard'
import { sideTabs, type SideTab } from './use-editor-panel'

// 编辑状态下右侧辅助面板的页签头：切换对话、对象属性和文稿资料，或把面板收起以扩大画布。
defineProps<{ modelValue: SideTab }>()
const emit = defineEmits<{
  'update:modelValue': [SideTab]
  /** 退出编辑布局，回到完整的对话与文稿资料。 */
  expand: []
  collapse: []
}>()
</script>
<style scoped>
.editor-side-header {
  display: flex;
  flex-shrink: 0;
  min-height: 44px;
  border-bottom: 1px solid #dbe3f1;
}
.editor-side-tabs {
  display: flex;
  flex: 1;
  min-width: 0;
}
.editor-side-tabs button {
  flex: 1;
  border: 0;
  border-radius: 0;
  background: #fff;
  font-size: 15px;
}
.editor-side-tabs button[aria-selected='true'] {
  color: #3157d5;
  box-shadow: inset 0 -2px #3157d5;
  font-weight: 600;
}
.expand-conversation {
  width: 44px;
  min-height: 44px;
  padding: 10px;
  border: 0;
  border-left: 1px solid #dbe3f1;
  border-radius: 0;
  background: #fff;
}
.expand-conversation:focus-visible {
  outline-offset: -3px;
}
.collapse-side-panel {
  width: 36px;
  padding: 8px;
  border: 0;
  border-radius: 0;
}
</style>
