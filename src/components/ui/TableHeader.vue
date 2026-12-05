<template>
  <thead
    :class="
      cn(
        'border-b border-border bg-secondary/50 text-supporting font-medium text-muted-foreground',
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
