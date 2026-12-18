<template>
  <section class="workspace-frame workspace-page" :class="{ 'with-navigation': $slots.navigation }">
    <div
      v-show="!detail"
      class="workspace-heading"
      :class="{ 'compact-heading': compact, 'with-stage': $slots.stage }"
    >
      <PageHeader :id="titleId" :title="title" :description="description">
        <template v-if="$slots.summary" #summary><slot name="summary" /></template>
        <template v-if="$slots.meta" #meta><slot name="meta" /></template>
        <template v-if="$slots.actions" #actions><slot name="actions" /></template>
      </PageHeader>
      <slot name="stage" />
    </div>
    <aside v-if="$slots.navigation" class="workspace-navigation">
      <slot name="navigation" />
    </aside>
    <div class="workspace-main min-w-0"><slot /></div>
  </section>
</template>
<script setup lang="ts">
import PageHeader from './PageHeader.vue'

defineProps<{
  titleId: string
  title: string
  description?: string
  scene?: string
  compact?: boolean
  detail?: boolean
}>()
</script>
<style scoped>
.workspace-page {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: start;
  gap: var(--workspace-gap) var(--workspace-column-gap);
  padding-block: var(--workspace-top) var(--workspace-bottom);
}
.with-navigation {
  grid-template-columns: var(--workspace-sidebar) minmax(0, 1fr);
}
.workspace-navigation {
  position: sticky;
  inset-block-start: calc(var(--app-topbar-height) + var(--workspace-top));
  padding: 0.5rem;
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: var(--radius-xl);
}
.workspace-heading {
  grid-column: 1 / -1;
  min-inline-size: 0;
  padding-block-end: 1rem;
  border-block-end: 1px solid var(--border);
}
.workspace-heading.compact-heading {
  padding-block-end: 0.75rem;
}
.workspace-heading.with-stage {
  padding-block-end: var(--workspace-gap);
}
</style>
