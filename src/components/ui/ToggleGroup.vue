<template>
  <ToggleGroupRoot
    :model-value="modelValue"
    type="single"
    :aria-label="label"
    :class="
      cn(
        'relative isolate inline-grid grid-flow-col auto-cols-fr items-center rounded-lg border border-border bg-secondary p-[3px]',
        props.class
      )
    "
    :style="{
      '--segment-count': items.length,
      '--segment-index': items.findIndex((item) => item.value === modelValue),
    }"
    @update:model-value="handleUpdate"
  >
    <span
      v-if="items.some((item) => item.value === modelValue)"
      class="studio-segment-indicator"
      aria-hidden="true"
    />
    <ToggleGroupItem
      v-for="item in items"
      :key="item.value"
      :value="item.value"
      :disabled="item.disabled"
      class="relative z-10 inline-flex items-center justify-center gap-1.5 rounded-sm px-2.5 py-1 text-control font-medium text-[var(--text-secondary)] transition-colors duration-[var(--motion-fast)] cursor-pointer hover:not(:disabled):text-foreground data-[state=on]:text-primary data-[state=on]:font-semibold disabled:pointer-events-none disabled:text-[var(--disabled-text)]"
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
