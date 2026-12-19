<template>
  <span :class="cn(badgeVariants({ tone, effect }), props.class)">
    <slot />
  </span>
</template>
<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[0.75rem] leading-4 font-medium whitespace-nowrap transition-colors',
  {
    variants: {
      tone: {
        neutral: 'border-border bg-secondary/90 text-[var(--text-secondary)]',
        brand:
          'border-[var(--status-brand-border)] bg-[var(--status-brand-bg)] text-[var(--status-brand-fg)]',
        success:
          'border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-fg)]',
        warning:
          'border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]',
        danger:
          'border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)]',
      },
      effect: {
        soft: '',
        outline: 'bg-card',
      },
    },
    defaultVariants: {
      tone: 'neutral',
      effect: 'soft',
    },
  }
)

export type BadgeTone = VariantProps<typeof badgeVariants>['tone']

const props = withDefaults(
  defineProps<{
    tone?: BadgeTone
    effect?: VariantProps<typeof badgeVariants>['effect']
    class?: HTMLAttributes['class']
  }>(),
  {
    tone: 'neutral',
    effect: 'soft',
    class: '',
  }
)
</script>
