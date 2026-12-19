<template>
  <article
    class="bento-metric-card flex flex-col justify-between gap-2.5 rounded-xl border border-border bg-card p-4 shadow-[var(--shadow-xs)]"
  >
    <div class="flex items-center justify-between gap-2">
      <span class="truncate text-supporting font-medium text-muted-foreground">{{ label }}</span>
      <Badge v-if="badge" :tone="tone">{{ badge }}</Badge>
    </div>

    <div class="flex items-baseline gap-2">
      <strong class="text-2xl font-semibold tracking-[-0.025em] text-foreground tabular-nums">
        {{ value }}
      </strong>
      <span v-if="unit" class="text-supporting text-muted-foreground">{{ unit }}</span>
    </div>

    <p v-if="hint" class="m-0 truncate text-supporting text-muted-foreground">
      {{ hint }}
    </p>
  </article>
</template>
<script setup lang="ts">
import Badge, { type BadgeTone } from '@/components/ui/Badge.vue'

withDefaults(
  defineProps<{
    label: string
    value: string | number
    unit?: string
    badge?: string
    tone?: BadgeTone
    hint?: string
  }>(),
  {
    tone: 'neutral',
  }
)
</script>
