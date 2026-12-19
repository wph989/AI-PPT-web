<template>
  <component
    :is="as"
    :class="
      cn(
        'rounded-xl border border-border/90 bg-card text-card-foreground shadow-[var(--shadow-xs)]',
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
