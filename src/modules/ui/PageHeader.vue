<template>
  <header class="page-header">
    <div class="page-header-copy">
      <h1 :id="id" tabindex="-1">
        <slot>{{ title }}</slot>
      </h1>
      <p v-if="description" class="muted">{{ description }}</p>
    </div>
    <div v-if="$slots.actions" class="page-header-actions"><slot name="actions" /></div>
  </header>
</template>
<script setup lang="ts">
defineProps<{ title?: string; description?: string; id?: string }>()
</script>
