<template>
  <div class="resource-grid" :class="{ 'resource-grid--recent': recent }"><slot /></div>
</template>
<script setup lang="ts">
defineProps<{ recent?: boolean }>()
</script>
<style scoped>
.resource-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr));
  gap: 20px;
}
.resource-grid--recent {
  /* 首页只展示最近三份，避免常规目录的自动增列产生空位或无限放大封面。 */
  grid-template-columns: repeat(3, minmax(0, 400px));
}
</style>
