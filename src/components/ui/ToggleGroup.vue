<template>
  <ToggleGroupRoot
    :model-value="modelValue"
    type="single"
    :aria-label="label"
    :class="
      cn(
        'inline-flex items-center rounded-lg border border-input bg-secondary/75 p-0.5 gap-0.5',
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
      class="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-muted-foreground transition-all cursor-pointer hover:text-foreground data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:shadow-2xs disabled:pointer-events-none disabled:opacity-45"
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
