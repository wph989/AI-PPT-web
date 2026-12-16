<template>
  <div :class="cn('flex flex-col items-center justify-center px-6 py-10 text-center', props.class)">
    <img
      v-if="visual === 'tray' || visual === 'no-match'"
      :src="visual === 'tray' ? tray : noMatch"
      class="pointer-events-none mb-3 select-none"
      width="174"
      height="104"
      alt=""
      draggable="false"
    />
    <div
      v-else
      class="mb-3 flex size-11 items-center justify-center rounded-xl bg-secondary text-muted-foreground"
      aria-hidden="true"
    >
      <slot name="icon">
        <Loader2 v-if="visual === 'loading'" class="size-5 animate-spin" />
        <LockKeyhole v-else-if="visual === 'locked'" class="size-5" />
        <CircleAlert v-else-if="visual === 'error'" class="size-5 text-destructive" />
        <FolderOpen v-else class="size-5" />
      </slot>
    </div>
    <component :is="titleTag" class="text-base font-semibold text-foreground">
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
import { CircleAlert, FolderOpen, Loader2, LockKeyhole } from '@lucide/vue'
import tray from '@/assets/studio/empty-tray.svg'
import noMatch from '@/assets/studio/empty-search.svg'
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
