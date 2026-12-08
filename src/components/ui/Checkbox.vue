<template>
  <label
    :style="props.style"
    :class="
      cn(
        'inline-flex items-center gap-2 text-control text-foreground select-none cursor-pointer',
        disabled && 'cursor-not-allowed text-[var(--disabled-text)]',
        props.class
      )
    "
  >
    <CheckboxRoot
      v-bind="$attrs"
      :id="id"
      :model-value="indeterminate ? 'indeterminate' : modelValue"
      :disabled="disabled"
      class="peer inline-flex size-4 shrink-0 items-center justify-center rounded-[5px] border border-[var(--field-border-hover)] bg-card transition-colors focus-visible:outline-2 focus-visible:outline-ring data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground data-[state=indeterminate]:border-primary data-[state=indeterminate]:bg-primary data-[state=indeterminate]:text-primary-foreground cursor-pointer disabled:cursor-not-allowed disabled:border-border disabled:bg-[var(--disabled-bg)] disabled:text-[var(--disabled-text)]"
      @update:model-value="emit('update:modelValue', $event === true)"
    >
      <CheckboxIndicator class="flex items-center justify-center text-current">
        <Minus v-if="indeterminate" class="size-3 stroke-[2.5]" aria-hidden="true" />
        <Check v-else class="size-3 stroke-[2.5]" aria-hidden="true" />
      </CheckboxIndicator>
    </CheckboxRoot>
    <span v-if="label || $slots.default" class="leading-snug">
      <slot>{{ label }}</slot>
    </span>
  </label>
</template>
<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { CheckboxIndicator, CheckboxRoot } from 'reka-ui'
import { Check, Minus } from '@lucide/vue'
import { cn } from '@/lib/utils'

// 标签负责扩大点击区域，字段名称、说明和原生表单属性仍须绑定复选控件。
defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    id?: string
    modelValue?: boolean
    indeterminate?: boolean
    disabled?: boolean
    label?: string
    class?: HTMLAttributes['class']
    style?: HTMLAttributes['style']
  }>(),
  {
    modelValue: false,
    indeterminate: false,
    disabled: false,
    class: '',
  }
)

const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>()
</script>
