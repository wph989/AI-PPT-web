<template>
  <component
    :is="as"
    :class="
      cn(
        'rounded-2xl border border-border bg-card text-card-foreground shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)]',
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
