<template>
  <ProgressRoot
    :model-value="clamped"
    :max="100"
    :class="cn('relative h-2 w-full overflow-hidden rounded-full bg-secondary', props.class)"
  >
    <ProgressIndicator
      v-if="clamped !== null"
      :class="
        cn(
          'studio-progress h-full w-full flex-1 transition-transform duration-[var(--motion-standard)] ease-[var(--ease-apple)]',
          barColor
        )
      "
      :style="{ transform: `translateX(-${100 - clamped}%)` }"
    />
    <ProgressIndicator
      v-else
      :class="cn('studio-progress h-full w-2/5 animate-pulse rounded-full', barColor)"
    />
  </ProgressRoot>
</template>
<script setup lang="ts">
import { computed, type HTMLAttributes } from 'vue'
import { ProgressIndicator, ProgressRoot } from 'reka-ui'
import { cn } from '@/lib/utils'

const props = withDefaults(
  defineProps<{
    percentage?: number | null
    status?: 'success' | 'warning' | 'exception'
    class?: HTMLAttributes['class']
  }>(),
  {
    percentage: 0,
    class: '',
  }
)

const clamped = computed(() =>
  props.percentage === null || props.percentage === undefined
    ? null
    : Math.min(100, Math.max(0, Number(props.percentage) || 0))
)
const barColor = computed(() => {
  if (props.status === 'success') return 'bg-[var(--status-success-fg)]'
  if (props.status === 'warning') return 'bg-[var(--status-warning-fg)]'
  if (props.status === 'exception') return 'bg-destructive'
  return 'bg-primary'
})
</script>
