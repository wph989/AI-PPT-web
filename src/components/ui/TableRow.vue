<template>
  <tr
    :class="
      cn('transition-colors hover:bg-secondary/40 data-[selected=true]:bg-primary/5', props.class)
    "
  >
    <slot />
  </tr>
</template>
<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@/lib/utils'

const props = defineProps<{ class?: HTMLAttributes['class'] }>()
</script>
