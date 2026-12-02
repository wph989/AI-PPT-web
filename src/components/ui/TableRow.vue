<template>
  <tr
    :class="
      cn(
        'transition-colors hover:bg-[#F9F9FB] data-[selected=true]:bg-[var(--status-brand-bg)]',
        props.class
      )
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
