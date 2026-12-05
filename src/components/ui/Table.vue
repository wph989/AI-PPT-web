<template>
  <div
    :class="
      cn(
        'resource-table w-full overflow-x-auto rounded-xl border border-border bg-card text-control',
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

const props = defineProps<{ class?: HTMLAttributes['class'] }>()
</script>
