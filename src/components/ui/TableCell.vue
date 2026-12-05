<template>
  <td :class="cn('px-4 py-3.5 align-middle text-control text-foreground', props.class)">
    <slot />
  </td>
</template>
<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@/lib/utils'

const props = defineProps<{ class?: HTMLAttributes['class'] }>()
</script>
