<template>
  <div :class="cn('flex flex-col items-center justify-center px-6 py-12 text-center', props.class)">
    <div
      class="mb-4 flex size-12 items-center justify-center rounded-xl border border-border bg-secondary text-[var(--text-secondary)]"
      aria-hidden="true"
    >
      <slot name="icon">
        <Loader2 v-if="visual === 'loading'" class="size-5 animate-spin text-primary" />
        <LockKeyhole v-else-if="visual === 'locked'" class="size-5" />
        <CircleAlert v-else-if="visual === 'error'" class="size-5 text-destructive" />
        <SearchX v-else-if="visual === 'no-match'" class="size-5" />
        <FolderOpen v-else class="size-5" />
      </slot>
    </div>
    <component :is="titleTag" class="text-base font-semibold tracking-[-0.015em] text-foreground">
      {{ title }}
    </component>
    <p
      v-if="description"
      class="mt-1.5 max-w-md text-control leading-relaxed text-muted-foreground"
    >
      {{ description }}
    </p>
    <div v-if="$slots.actions" class="mt-5 flex flex-wrap items-center justify-center gap-2.5">
      <slot name="actions" />
    </div>
  </div>
</template>
<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { CircleAlert, FolderOpen, Loader2, LockKeyhole, SearchX } from '@lucide/vue'
import { cn } from '@/lib/utils'

export type EmptyStateContent = {
  title: string
  description?: string
  visual?: 'tray' | 'loading' | 'locked' | 'error' | 'no-match'
}

const props = withDefaults(
  defineProps<
    EmptyStateContent & {
      titleTag?: 'h2' | 'h3' | 'p'
      class?: HTMLAttributes['class']
    }
  >(),
  {
    titleTag: 'h3',
    class: '',
  }
)
</script>
