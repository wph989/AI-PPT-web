<template>
  <DropdownMenuRoot :modal="false">
    <DropdownMenuTrigger as-child>
      <button
        ref="triggerEl"
        type="button"
        :disabled="disabled"
        :aria-label="label"
        :title="label"
        class="row-menu-trigger inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-45"
      >
        <MoreHorizontal class="size-4" aria-hidden="true" />
      </button>
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        align="end"
        :side-offset="5"
        class="studio-menu z-[65] min-w-40 rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-[var(--shadow-floating)]"
      >
        <template v-for="(item, idx) in visibleItems" :key="item.key">
          <DropdownMenuSeparator
            v-if="item.separatorBefore && idx > 0"
            class="my-1 h-px bg-border"
          />
          <DropdownMenuItem
            :disabled="item.disabled"
            :title="item.title"
            :class="
              cn(
                'flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-control outline-none select-none transition-colors data-[disabled]:pointer-events-none data-[disabled]:opacity-45',
                item.danger
                  ? 'text-[var(--status-danger-fg)] data-[highlighted]:bg-[var(--status-danger-bg)]'
                  : 'text-foreground data-[highlighted]:bg-secondary'
              )
            "
            @select="emit('select', item.key, triggerEl)"
          >
            <component
              :is="item.icon"
              v-if="item.icon"
              class="size-3.5 shrink-0 opacity-80"
              aria-hidden="true"
            />
            <span class="truncate">{{ item.label }}</span>
          </DropdownMenuItem>
        </template>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
<script setup lang="ts">
import { computed, ref, type Component } from 'vue'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import { MoreHorizontal } from '@lucide/vue'
import { cn } from '@/lib/utils'

export interface RowActionItem {
  key: string
  label: string
  icon?: Component
  disabled?: boolean
  danger?: boolean
  hidden?: boolean
  separatorBefore?: boolean
  title?: string
}

const props = withDefaults(
  defineProps<{
    items: RowActionItem[]
    label?: string
    disabled?: boolean
  }>(),
  {
    label: '更多操作',
    disabled: false,
  }
)

const emit = defineEmits<{
  select: [key: string, trigger: HTMLElement | null]
}>()

const triggerEl = ref<HTMLElement | null>(null)
const visibleItems = computed(() => props.items.filter((item) => !item.hidden))

defineExpose({
  el: triggerEl,
  focus: () => triggerEl.value?.focus(),
})
</script>
