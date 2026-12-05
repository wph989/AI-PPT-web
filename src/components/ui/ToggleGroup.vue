<template>
  <ToggleGroupRoot
    :model-value="modelValue"
    type="single"
    :aria-label="label"
    :class="
      cn(
        'inline-flex items-center gap-0.5 rounded-lg border border-black/[0.04] bg-black/[0.05] p-[3px]',
        props.class
      )
    "
    @update:model-value="handleUpdate"
  >
    <ToggleGroupItem
      v-for="item in items"
      :key="item.value"
      :value="item.value"
      :disabled="item.disabled"
      class="inline-flex items-center gap-1.5 rounded-sm px-2.5 py-1 text-control font-medium text-[var(--text-secondary)] transition-[background-color,color,box-shadow] duration-[180ms] ease-[var(--ease-apple)] cursor-pointer hover:not(:disabled):text-foreground data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:shadow-[0_1px_3px_rgba(0,0,0,0.08)] disabled:pointer-events-none disabled:text-[var(--disabled-text)]"
    >
      <slot name="item" :item="item">
        {{ item.label }}
      </slot>
    </ToggleGroupItem>
  </ToggleGroupRoot>
</template>
<script setup lang="ts">
import { ToggleGroupItem, ToggleGroupRoot, type AcceptableValue } from 'reka-ui'
import { cn } from '@/lib/utils'

export interface ToggleOption {
  value: string
  label: string
  icon?: string
  disabled?: boolean
}

const props = withDefaults(
  defineProps<{
    modelValue: string
    items: ToggleOption[]
    label?: string
    class?: string
  }>(),
  {
    class: '',
  }
)

const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

function handleUpdate(val: AcceptableValue | AcceptableValue[] | undefined) {
  if (typeof val === 'string' && val) emit('update:modelValue', val)
}
</script>
