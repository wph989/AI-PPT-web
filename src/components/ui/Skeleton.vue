<template>
  <div :class="cn('animate-pulse rounded-lg bg-stone-200/75', props.class)" aria-hidden="true" />
</template>
<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@/lib/utils'

const props = defineProps<{ class?: HTMLAttributes['class'] }>()
</script>
