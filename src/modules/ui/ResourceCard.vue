<template>
  <SurfaceCard variant="resource" class="resource-card" :class="{ 'is-selected': selected }">
    <div v-if="$slots.cover" class="resource-card-cover"><slot name="cover" /></div>
    <div class="resource-card-body"><slot /></div>
  </SurfaceCard>
</template>
<script setup lang="ts">
import SurfaceCard from './SurfaceCard.vue'
defineProps<{ selected?: boolean }>()
</script>
<style scoped>
.resource-card.is-selected {
  border-color: var(--ui-brand);
}
.resource-card-cover {
  overflow: hidden;
  border-bottom: 1px solid var(--ui-border);
}
.resource-card-body {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  padding: 16px;
}
</style>
