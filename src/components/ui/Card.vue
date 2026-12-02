<template>
  <component
    :is="as"
    :class="
      cn(
        'rounded-2xl border border-border bg-card text-card-foreground shadow-[0_1px_2px_rgba(26,25,23,0.03),0_4px_12px_-4px_rgba(26,25,23,0.04)]',
        props.class
      )
    "
  >
    <slot />
  </component>
</template>
<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@/lib/utils'

const props = withDefaults(
  defineProps<{
    as?: string
    class?: HTMLAttributes['class']
  }>(),
  {
    as: 'article',
    class: '',
  }
)
</script>
