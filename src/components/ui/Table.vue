<template>
  <div
    :class="
      cn(
        'w-full overflow-x-auto rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(26,25,23,0.03)]',
        props.class
      )
    "
  >
    <table class="w-full caption-bottom text-sm text-left border-collapse">
      <slot />
    </table>
  </div>
</template>
<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@/lib/utils'

const props = defineProps<{ class?: HTMLAttributes['class'] }>()
</script>
