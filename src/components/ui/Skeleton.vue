<template>
  <div :class="cn('animate-pulse rounded-md bg-accent', props.class)" aria-hidden="true" />
</template>
<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@/lib/utils'

const props = defineProps<{ class?: HTMLAttributes['class'] }>()
</script>
