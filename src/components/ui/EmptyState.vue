<template>
  <div
    :class="
      cn(
        'flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card/60 px-6 py-12 text-center',
        props.class
      )
    "
  >
    <div
      class="mb-3 flex size-11 items-center justify-center rounded-xl bg-secondary text-muted-foreground"
      aria-hidden="true"
    >
      <FolderOpen class="size-5" />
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
import { FolderOpen } from '@lucide/vue'
import { cn } from '@/lib/utils'

const props = withDefaults(
  defineProps<{
    title: string
    description?: string
    titleTag?: 'h2' | 'h3' | 'p'
    class?: HTMLAttributes['class']
  }>(),
  {
    titleTag: 'h3',
    class: '',
  }
)
</script>
