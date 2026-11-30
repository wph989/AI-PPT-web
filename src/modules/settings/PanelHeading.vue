<template>
  <header class="panel-heading">
    <div>
      <h2 :id="id" tabindex="-1">{{ title }}</h2>
      <p v-if="description" class="muted">{{ description }}</p>
    </div>
    <slot />
  </header>
</template>
<script setup lang="ts">
// 管理中心各面板共用的标题行：左边标题和一句说明，右边放版本徽标或刷新按钮。
defineProps<{ id: string; title: string; description?: string }>()
</script>
<style scoped>
.panel-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20px;
  margin-bottom: 16px;
}
h2 {
  margin: 0;
}
p {
  margin: 8px 0 0;
}
</style>
