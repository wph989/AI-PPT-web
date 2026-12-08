<template>
  <div
    tabindex="0"
    role="region"
    :aria-label="label"
    :class="
      cn(
        'resource-table w-full overflow-x-auto rounded-xl border border-border bg-card text-control focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring',
        props.class
      )
    "
  >
    <table class="w-full caption-bottom text-control text-left border-collapse">
      <slot />
    </table>
  </div>
</template>
<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@/lib/utils'

const props = defineProps<{ class?: HTMLAttributes['class']; label?: string }>()
</script>
