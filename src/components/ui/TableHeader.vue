<template>
  <thead
    :class="
      cn(
        'border-b border-border bg-secondary/75 text-supporting font-semibold text-[var(--text-secondary)]',
        props.class
      )
    "
  >
    <slot />
  </thead>
</template>
<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@/lib/utils'

const props = defineProps<{ class?: HTMLAttributes['class'] }>()
</script>
