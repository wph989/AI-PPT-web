<template>
  <ProgressRoot
    :model-value="clamped"
    :max="100"
    :class="cn('relative h-2 w-full overflow-hidden rounded-full bg-secondary', props.class)"
  >
    <ProgressIndicator
      :class="
        cn(
          'studio-progress h-full w-full flex-1 transition-transform duration-[var(--motion-standard)] ease-[var(--ease-apple)]',
          barColor
        )
      "
      :style="{ transform: `translateX(-${100 - clamped}%)` }"
    />
  </ProgressRoot>
</template>
<script setup lang="ts">
import { computed, type HTMLAttributes } from 'vue'
import { ProgressIndicator, ProgressRoot } from 'reka-ui'
import { cn } from '@/lib/utils'

const props = withDefaults(
  defineProps<{
    percentage?: number
    status?: 'success' | 'warning' | 'exception'
    class?: HTMLAttributes['class']
  }>(),
  {
    percentage: 0,
    class: '',
  }
)

const clamped = computed(() => Math.min(100, Math.max(0, Number(props.percentage) || 0)))
const barColor = computed(() => {
  if (props.status === 'success') return 'bg-emerald-600'
  if (props.status === 'warning') return 'bg-amber-500'
  if (props.status === 'exception') return 'bg-destructive'
  return 'bg-primary'
})
</script>
