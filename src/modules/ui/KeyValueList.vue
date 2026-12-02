<template>
  <dl
    class="grid gap-x-6 gap-y-3 m-0"
    :class="
      columns === 1
        ? 'grid-cols-1'
        : columns === 3
          ? 'grid-cols-1 sm:grid-cols-3'
          : 'grid-cols-1 sm:grid-cols-2'
    "
  >
    <div v-for="item in items" :key="item.label" class="grid gap-1 min-w-0">
      <dt class="text-xs font-medium text-muted-foreground">{{ item.label }}</dt>
      <dd
        class="m-0 text-sm text-foreground break-words"
        :class="{
          'font-mono text-xs': item.mono,
          'tabular-nums': item.tabular ?? true,
        }"
      >
        <slot :name="item.slot ?? item.label" :item="item">
          {{ item.value ?? '—' }}
        </slot>
      </dd>
    </div>
    <slot />
  </dl>
</template>
<script setup lang="ts">
export interface KeyValueItem {
  label: string
  value?: string | number | null
  mono?: boolean
  tabular?: boolean
  slot?: string
}

withDefaults(
  defineProps<{
    items?: ReadonlyArray<KeyValueItem>
    columns?: 1 | 2 | 3
  }>(),
  {
    items: () => [],
    columns: 2,
  }
)
</script>
