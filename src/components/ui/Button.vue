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
    <Loader2 v-if="loading" class="size-4 shrink-0 animate-spin" aria-hidden="true" />
    <slot />
  </button>
</template>
<script setup lang="ts">
import { ref, type HTMLAttributes } from 'vue'
import { cva, type VariantProps } from 'class-variance-authority'
import { Loader2 } from '@lucide/vue'
import { cn } from '@/lib/utils'

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 font-medium whitespace-nowrap transition-[color,background-color,border-color,box-shadow,transform] duration-[180ms] ease-[var(--ease-apple)] select-none cursor-pointer disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0 active:not(:disabled):scale-[0.99]',
  {
    variants: {
      variant: {
        default:
          'bg-primary text-primary-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_1px_2px_rgba(37,99,235,0.22)] hover:not(:disabled):bg-primary-hover active:not(:disabled):bg-[var(--primary-active)] disabled:bg-[var(--disabled-bg)] disabled:text-[var(--disabled-text)] disabled:shadow-none',
        secondary:
          'bg-secondary text-foreground hover:not(:disabled):bg-accent disabled:bg-[var(--disabled-bg)] disabled:text-[var(--disabled-text)]',
        outline:
          'border border-[var(--outline-border)] bg-card text-foreground hover:not(:disabled):bg-accent hover:not(:disabled):border-[var(--outline-hover-border)] disabled:border-border disabled:bg-secondary/75 disabled:text-[var(--disabled-text)]',
        ghost:
          'text-[var(--text-secondary)] hover:not(:disabled):bg-accent hover:not(:disabled):text-foreground disabled:text-[var(--disabled-text)]',
        destructive:
          'bg-destructive text-destructive-foreground hover:not(:disabled):bg-[var(--destructive-hover)] disabled:bg-[var(--disabled-bg)] disabled:text-[var(--disabled-text)]',
        'destructive-outline':
          'border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)] hover:not(:disabled):bg-[var(--status-danger-hover-bg)] hover:not(:disabled):border-[var(--status-danger-border)] disabled:border-border disabled:bg-[var(--disabled-bg)] disabled:text-[var(--disabled-text)]',
        link: 'text-primary underline-offset-4 hover:not(:disabled):underline disabled:text-[var(--disabled-text)] !px-1',
      },
      size: {
        sm: 'min-h-8 px-3 py-1 text-control rounded-md',
        default: 'min-h-9 px-3.5 py-1.5 text-control rounded-md',
        lg: 'min-h-10 px-5 py-2 text-control rounded-md font-semibold',
        icon: 'size-8 p-0 rounded-md',
        'icon-sm': 'size-7 p-0 rounded-sm',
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
