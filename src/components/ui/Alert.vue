<template>
  <div :role="liveRole" :class="cn(alertVariants({ tone }), props.class)">
    <component :is="icon" class="size-4 shrink-0 mt-0.5" aria-hidden="true" />
    <div class="flex-1 min-w-0 space-y-1">
      <strong v-if="title" class="block font-semibold text-control leading-5">{{ title }}</strong>
      <div class="text-control leading-relaxed [&_p]:m-0">
        <slot />
      </div>
    </div>
    <div v-if="$slots.actions" class="flex items-center gap-2 shrink-0 self-center">
      <slot name="actions" />
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed, useAttrs, type HTMLAttributes } from 'vue'
import { cva } from 'class-variance-authority'
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from '@lucide/vue'
import { cn } from '@/lib/utils'

const attrs = useAttrs()

const alertVariants = cva(
  'flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-control my-2',
  {
    variants: {
      tone: {
        info: 'border-[var(--status-brand-border)] bg-[var(--status-brand-bg)] text-[var(--status-brand-fg)]',
        success:
          'border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-fg)]',
        warning:
          'border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]',
        error:
          'border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)]',
      },
    },
    defaultVariants: {
      tone: 'info',
    },
  }
)

export type AlertTone = 'info' | 'success' | 'warning' | 'error'

const props = withDefaults(
  defineProps<{
    tone?: AlertTone
    title?: string
    liveRole?: 'alert' | 'status'
    class?: HTMLAttributes['class']
  }>(),
  {
    tone: 'info',
    class: '',
  }
)

const liveRole = computed(() => {
  if (typeof attrs.role === 'string' && attrs.role) return attrs.role
  if (props.liveRole) return props.liveRole
  return props.tone === 'error' || props.tone === 'warning' ? 'alert' : 'status'
})

const icon = computed(() => {
  switch (props.tone) {
    case 'success':
      return CheckCircle2
    case 'warning':
      return AlertTriangle
    case 'error':
      return AlertCircle
    default:
      return Info
  }
})
</script>
