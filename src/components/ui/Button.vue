<template>
  <button
    ref="buttonEl"
    :type="type"
    :disabled="disabled || loading"
    :aria-busy="loading || undefined"
    :class="cn(buttonVariants({ variant, size }), props.class)"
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
  'inline-flex items-center justify-center gap-1.5 font-medium whitespace-nowrap transition-[color,background-color,border-color,box-shadow,transform] select-none cursor-pointer disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 active:scale-[0.99]',
  {
    variants: {
      variant: {
        default:
          'bg-primary text-primary-foreground shadow-xs hover:bg-primary-hover focus-visible:ring-2 focus-visible:ring-ring/30',
        secondary: 'bg-secondary text-secondary-foreground hover:bg-[#e8e4dc]',
        outline:
          'border border-input bg-card text-foreground shadow-2xs hover:bg-accent/80 hover:border-stone-300',
        ghost: 'text-foreground/80 hover:bg-accent hover:text-foreground',
        destructive:
          'bg-destructive text-destructive-foreground shadow-xs hover:bg-red-700 focus-visible:ring-2 focus-visible:ring-red-500/30',
        'destructive-outline':
          'border border-red-200 bg-red-50/70 text-red-700 hover:bg-red-100/80 hover:border-red-300',
        link: 'text-primary underline-offset-4 hover:underline !px-1',
      },
      size: {
        sm: 'min-h-8 px-3 py-1 text-xs rounded-lg',
        default: 'min-h-9 px-3.5 py-1.5 text-sm rounded-lg',
        lg: 'min-h-10 px-5 py-2 text-sm rounded-xl font-semibold',
        icon: 'size-8 p-0 rounded-lg',
        'icon-sm': 'size-7 p-0 rounded-md',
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
    class?: HTMLAttributes['class']
  }>(),
  {
    variant: 'default',
    size: 'default',
    type: 'button',
    disabled: false,
    loading: false,
    class: '',
  }
)

const buttonEl = ref<HTMLButtonElement | null>(null)
defineExpose({
  focus: (options?: FocusOptions) => buttonEl.value?.focus(options),
  el: buttonEl,
})
</script>
