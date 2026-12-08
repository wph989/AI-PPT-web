<template>
  <SwitchRoot
    :id="id"
    :model-value="modelValue"
    :disabled="disabled"
    :aria-label="ariaLabel"
    :class="
      cn(
        'peer inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent bg-[var(--control-off)] transition-colors duration-[180ms] ease-[var(--ease-apple)] focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:border-border disabled:bg-[var(--disabled-bg)] data-[state=checked]:bg-primary',
        props.class
      )
    "
    @update:model-value="onUpdate"
  >
    <SwitchThumb
      class="studio-switch-thumb pointer-events-none block size-4 rounded-full bg-white shadow-sm ring-0 transition-transform data-[state=checked]:translate-x-4 data-[state=unchecked]:translate-x-0"
    />
  </SwitchRoot>
</template>
<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { SwitchRoot, SwitchThumb } from 'reka-ui'
import { cn } from '@/lib/utils'

const props = withDefaults(
  defineProps<{
    id?: string
    modelValue?: boolean
    disabled?: boolean
    ariaLabel?: string
    class?: HTMLAttributes['class']
  }>(),
  {
    modelValue: false,
    disabled: false,
    class: '',
  }
)

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  change: [value: boolean]
}>()

function onUpdate(val: boolean) {
  emit('update:modelValue', val)
  emit('change', val)
}
</script>
