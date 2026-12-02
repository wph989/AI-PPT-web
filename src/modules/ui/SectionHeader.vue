<template>
  <header class="mb-4 flex flex-wrap items-start justify-between gap-3">
    <div class="space-y-1 min-w-0">
      <component
        :is="headingTag"
        :id="id"
        tabindex="-1"
        class="text-base font-semibold tracking-tight text-foreground focus:outline-none"
      >
        <slot>{{ title }}</slot>
      </component>
      <p v-if="description" class="text-sm text-muted-foreground">{{ description }}</p>
    </div>
    <div v-if="$slots.actions" class="flex flex-wrap items-center gap-2 shrink-0">
      <slot name="actions" />
    </div>
  </header>
</template>
<script setup lang="ts">
withDefaults(
  defineProps<{
    title?: string
    description?: string
    headingTag?: 'h2' | 'h3'
    id?: string
  }>(),
  { headingTag: 'h2' }
)
</script>
