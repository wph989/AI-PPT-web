<template>
  <button
    ref="buttonEl"
    :type="type"
    :disabled="disabled || loading"
    :aria-busy="loading || undefined"
    :class="
      cn('studio-button', buttonVariants({ variant, size }), pill && 'rounded-full', props.class)
    "
  >
    <Loader2 v-if="loading" class="size-3.5 shrink-0 animate-spin" aria-hidden="true" />
    <slot />
  </button>
</template>
<script setup lang="ts">
import { ref, type HTMLAttributes } from 'vue'
import { cva, type VariantProps } from 'class-variance-authority'
import { Loader2 } from '@lucide/vue'
import { cn } from '@/lib/utils'

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 font-medium whitespace-nowrap transition-[color,background-color,border-color,box-shadow,transform] duration-[var(--motion-fast)] ease-[var(--ease-apple)] select-none cursor-pointer disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0 active:not(:disabled):scale-[0.985]',
  {
    variants: {
      variant: {
        default:
          'bg-primary text-primary-foreground shadow-[var(--shadow-xs)] hover:not(:disabled):bg-primary-hover active:not(:disabled):bg-[var(--primary-active)] disabled:bg-[var(--disabled-bg)] disabled:text-[var(--disabled-text)] disabled:shadow-none',
        teal: 'bg-[var(--accent-teal)] text-primary-foreground shadow-[var(--shadow-xs)] hover:enabled:bg-[var(--accent-teal-hover)] disabled:bg-[var(--disabled-bg)] disabled:text-[var(--disabled-text)] disabled:shadow-none',
        secondary:
          'bg-secondary text-foreground hover:not(:disabled):bg-accent disabled:bg-[var(--disabled-bg)] disabled:text-[var(--disabled-text)]',
        outline:
          'border border-[var(--outline-border)] bg-card text-foreground shadow-[var(--shadow-xs)] hover:not(:disabled):bg-secondary/75 hover:not(:disabled):border-[var(--outline-hover-border)] disabled:border-border disabled:bg-secondary/60 disabled:text-[var(--disabled-text)] disabled:shadow-none',
        ghost:
          'text-[var(--text-secondary)] hover:not(:disabled):bg-secondary hover:not(:disabled):text-foreground disabled:text-[var(--disabled-text)]',
        destructive:
          'bg-destructive text-destructive-foreground hover:not(:disabled):bg-[var(--destructive-hover)] disabled:bg-[var(--disabled-bg)] disabled:text-[var(--disabled-text)]',
        'destructive-outline':
          'border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)] hover:not(:disabled):bg-[var(--status-danger-hover-bg)] hover:not(:disabled):border-[var(--status-danger-border)] disabled:border-border disabled:bg-[var(--disabled-bg)] disabled:text-[var(--disabled-text)]',
        link: 'text-[var(--accent-teal)] underline-offset-4 hover:not(:disabled):underline disabled:text-[var(--disabled-text)] !px-1',
      },
      size: {
        xs: 'min-h-[26px] px-2 py-0.5 text-supporting rounded-md',
        sm: 'min-h-[30px] px-2.5 py-1 text-control rounded-lg',
        default: 'min-h-[34px] px-3.5 py-1.5 text-control rounded-lg',
        lg: 'min-h-10 px-5 py-2 text-control rounded-xl font-semibold',
        icon: 'size-8 p-0 rounded-lg',
        'icon-sm': 'size-7 p-0 rounded-md',
        'icon-xs': 'size-6 p-0 rounded-md',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
)

type ButtonVariants = VariantProps<typeof buttonVariants>

const props = withDefaults(
  defineProps<{
    variant?: ButtonVariants['variant']
    size?: ButtonVariants['size']
    type?: 'button' | 'submit' | 'reset'
    disabled?: boolean
    loading?: boolean
    pill?: boolean
    class?: HTMLAttributes['class']
  }>(),
  {
    variant: 'default',
    size: 'default',
    type: 'button',
    disabled: false,
    loading: false,
    pill: false,
    class: '',
  }
)

const buttonEl = ref<HTMLButtonElement | null>(null)
defineExpose({
  focus: (options?: FocusOptions) => buttonEl.value?.focus(options),
  el: buttonEl,
})
</script>
