<template>
  <component :is="as" class="surface-card" :class="`surface-card--${variant}`">
    <slot />
  </component>
</template>
<script setup lang="ts">
// 保留区域原本的HTML语义和插槽结构；共享外观不接管业务动作或编辑器状态。
withDefaults(
  defineProps<{
    as?: 'article' | 'section' | 'aside' | 'div' | 'form'
    variant?: 'panel' | 'resource' | 'inline' | 'row'
  }>(),
  { as: 'article', variant: 'panel' }
)
</script>
<style scoped>
.surface-card {
  /* 基础外观必须高于原生全局重置；零优先级会让边框与内边距在运行时消失。 */
  min-width: 0;
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius, 8px);
  background: var(--ui-white, #fff);
}
.surface-card--panel {
  padding: 24px;
  margin-bottom: 20px;
}
.surface-card--resource {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.surface-card--inline {
  padding: 16px;
}
.surface-card--row {
  /* 对话内提案沿用分隔行，复用同一基础样式而不在消息中再套卡片边框。 */
  border: 0;
  border-radius: 0;
  padding: 16px 0;
  border-top: 1px solid var(--ui-border);
}
</style>
