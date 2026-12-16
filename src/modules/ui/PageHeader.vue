<template>
  <header class="page-header flex flex-wrap items-center justify-between gap-4">
    <div class="min-w-0 space-y-1.5">
      <div class="flex flex-wrap items-baseline gap-3">
        <component
          :is="tag"
          :id="id"
          tabindex="-1"
          class="focus:not(:focus-visible):outline-none"
          :class="tag === 'h1' ? 'workspace-title' : 'workspace-section-title'"
        >
          <slot>{{ title }}</slot>
        </component>
        <slot name="summary" />
      </div>
      <p v-if="description" class="max-w-2xl text-control leading-relaxed text-muted-foreground">
        {{ description }}
      </p>
      <div
        v-if="$slots.meta"
        class="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1 text-supporting text-muted-foreground"
      >
        <slot name="meta" />
      </div>
    </div>
    <slot name="artwork" />
    <div v-if="$slots.actions" class="flex flex-wrap items-center gap-2">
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
