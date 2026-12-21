<template>
  <span
    :class="[
      'inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium leading-none tracking-tight select-none',
      toneClasses[tone],
    ]"
  >
    <span v-if="dot" :class="['size-1.5 rounded-full', dotClasses[tone]]" aria-hidden="true" />
    <slot>{{ label }}</slot>
  </span>
</template>

<script setup lang="ts">
export type CapabilityTone =
  'zinc' | 'teal' | 'sky' | 'amber' | 'violet' | 'emerald' | 'rose' | 'orange'

withDefaults(
  defineProps<{
    label?: string
    tone?: CapabilityTone
    dot?: boolean
  }>(),
  {
    label: '',
    tone: 'zinc',
    dot: false,
  }
)

const toneClasses: Record<CapabilityTone, string> = {
  zinc: 'border-zinc-200 bg-zinc-100/90 text-zinc-700 dark:border-zinc-700/80 dark:bg-zinc-800/80 dark:text-zinc-300',
  teal: 'border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-500/30 dark:bg-teal-500/12 dark:text-teal-300',
  sky: 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/12 dark:text-sky-300',
  amber:
    'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/12 dark:text-amber-300',
  violet:
    'border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-500/30 dark:bg-violet-500/12 dark:text-violet-300',
  emerald:
    'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/12 dark:text-emerald-300',
  rose: 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/12 dark:text-rose-300',
  orange:
    'border-orange-200 bg-orange-50 text-orange-800 dark:border-orange-500/30 dark:bg-orange-500/12 dark:text-orange-300',
}

const dotClasses: Record<CapabilityTone, string> = {
  zinc: 'bg-zinc-500',
  teal: 'bg-teal-500',
  sky: 'bg-sky-500',
  amber: 'bg-amber-500',
  violet: 'bg-violet-500',
  emerald: 'bg-emerald-500',
  rose: 'bg-rose-500',
  orange: 'bg-orange-500',
}
</script>
