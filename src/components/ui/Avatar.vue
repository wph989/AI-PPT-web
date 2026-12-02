<template>
  <AvatarRoot
    :class="
      cn(
        'relative inline-flex shrink-0 overflow-hidden rounded-full bg-[var(--status-brand-bg)] text-[var(--status-brand-fg)] font-semibold items-center justify-center select-none',
        sizeClass,
        props.class
      )
    "
  >
    <AvatarImage v-if="src" :src="src" :alt="alt" class="aspect-square size-full object-cover" />
    <AvatarFallback class="flex size-full items-center justify-center text-xs leading-none">
      {{ fallback }}
    </AvatarFallback>
  </AvatarRoot>
</template>
<script setup lang="ts">
import { computed, type HTMLAttributes } from 'vue'
import { AvatarFallback, AvatarImage, AvatarRoot } from 'reka-ui'
import { cn } from '@/lib/utils'

const props = withDefaults(
  defineProps<{
    src?: string
    alt?: string
    fallback?: string
    size?: 'sm' | 'default'
    class?: HTMLAttributes['class']
  }>(),
  {
    alt: '',
    fallback: '?',
    size: 'default',
    class: '',
  }
)

const sizeClass = computed(() => (props.size === 'sm' ? 'size-6 text-[11px]' : 'size-7 text-xs'))
</script>
