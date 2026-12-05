<template>
  <div role="group" :aria-label="ariaLabel" :class="cn('flex flex-col gap-2.5', props.class)">
    <Checkbox
      v-for="item in options"
      :key="item.value"
      :model-value="modelValue.includes(item.value)"
      :disabled="disabled || item.disabled"
      @update:model-value="toggle(item.value, $event)"
    >
      <span class="font-medium text-foreground">{{ item.label }}</span>
      <span v-if="item.description" class="ml-1.5 text-supporting text-muted-foreground">
        {{ item.description }}
      </span>
    </Checkbox>
    <slot />
  </div>
</template>
<script lang="ts">
export interface CheckboxOption {
  label: string
  value: string
  description?: string
  disabled?: boolean
}
</script>
<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@/lib/utils'
import Checkbox from './Checkbox.vue'

const props = withDefaults(
  defineProps<{
    modelValue: string[]
    options?: CheckboxOption[]
    disabled?: boolean
    ariaLabel?: string
    class?: HTMLAttributes['class']
  }>(),
  {
    options: () => [],
    disabled: false,
    class: '',
  }
)

const emit = defineEmits<{ 'update:modelValue': [value: string[]] }>()

function toggle(value: string, checked: boolean) {
  const next = new Set(props.modelValue)
  if (checked) next.add(value)
  else next.delete(value)
  emit('update:modelValue', [...next])
}
</script>
