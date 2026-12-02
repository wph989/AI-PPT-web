<template>
  <header class="page-header mb-6 flex flex-wrap items-start justify-between gap-4">
    <div class="space-y-1.5 min-w-0">
      <component
        :is="tag"
        :id="id"
        tabindex="-1"
        class="text-2xl font-semibold tracking-tight text-foreground focus:outline-none"
      >
        <slot>{{ title }}</slot>
      </component>
      <p v-if="description" class="text-sm text-muted-foreground max-w-2xl leading-relaxed">
        {{ description }}
      </p>
      <div
        v-if="$slots.meta"
        class="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1 text-xs text-muted-foreground"
      >
        <slot name="meta" />
      </div>
    </div>
    <div v-if="$slots.actions" class="flex flex-wrap items-center gap-2 shrink-0">
      <slot name="actions" />
    </div>
  </header>
</template>
<script setup lang="ts">
withDefaults(
  defineProps<{ title?: string; description?: string; id?: string; tag?: 'h1' | 'h2' }>(),
  { tag: 'h1' }
)
</script>
