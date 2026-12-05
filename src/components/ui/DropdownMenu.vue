<template>
  <DropdownMenuRoot :modal="false">
    <DropdownMenuTrigger as-child>
      <slot name="trigger">
        <button
          ref="defaultTriggerEl"
          type="button"
          :aria-label="label"
          :class="
            cn(
              'row-menu-trigger inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer transition-colors duration-[160ms] ease-[var(--ease-apple)] focus-visible:outline-2 focus-visible:outline-ring',
              triggerClass
            )
          "
        >
          <MoreHorizontal class="size-4" aria-hidden="true" />
        </button>
      </slot>
    </DropdownMenuTrigger>

    <DropdownMenuPortal>
      <DropdownMenuContent
        :align="align"
        :side-offset="6"
        class="z-[65] min-w-40 overflow-hidden rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-[0_4px_20px_rgba(0,0,0,0.06),0_1px_3px_rgba(0,0,0,0.04)] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95"
      >
        <slot>
          <DropdownMenuItem
            v-for="item in items"
            :key="item.key"
            :disabled="item.disabled"
            :class="
              cn(
                'relative flex cursor-pointer select-none items-center gap-2 rounded-md px-2.5 py-1.5 text-control outline-none transition-colors data-[highlighted]:bg-accent data-[highlighted]:text-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-45',
                item.danger &&
                  'danger-action text-[var(--status-danger-fg)] data-[highlighted]:bg-[var(--status-danger-bg)] data-[highlighted]:text-[var(--status-danger-fg)]'
              )
            "
            @select="onSelect(item.key)"
          >
            {{ item.label }}
          </DropdownMenuItem>
        </slot>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { MoreHorizontal } from '@lucide/vue'
import { cn } from '@/lib/utils'

export type MenuAction = {
  key: string
  label: string
  disabled?: boolean
  danger?: boolean
}

withDefaults(
  defineProps<{
    label?: string
    items?: MenuAction[]
    align?: 'start' | 'center' | 'end'
    triggerClass?: string
  }>(),
  {
    items: () => [],
    align: 'end',
    triggerClass: '',
  }
)

const emit = defineEmits<{
  select: [key: string, trigger: HTMLElement]
}>()

const defaultTriggerEl = ref<HTMLButtonElement | null>(null)

function onSelect(key: string) {
  const target =
    defaultTriggerEl.value ??
    (document.activeElement instanceof HTMLElement ? document.activeElement : document.body)
  emit('select', key, target)
}
</script>
