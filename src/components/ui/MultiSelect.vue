<template>
  <PopoverRoot v-model:open="open">
    <PopoverTrigger as-child>
      <button
        v-bind="$attrs"
        :id="id"
        type="button"
        role="combobox"
        :aria-expanded="open"
        :aria-label="ariaLabel"
        :disabled="disabled"
        :class="
          cn(
            'flex min-h-10 w-full items-center justify-between gap-2 rounded-md border border-input bg-card px-3 py-1.5 text-left text-control text-foreground transition-[border-color,box-shadow] duration-[140ms] ease-[var(--ease-apple)] hover:border-[var(--field-border-hover)] focus:not(:focus-visible):outline-none focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/15 disabled:cursor-not-allowed disabled:border-border disabled:bg-[var(--disabled-bg)] disabled:text-[var(--disabled-text)] cursor-pointer',
            props.class
          )
        "
      >
        <span v-if="!selectedOptions.length" class="truncate text-muted-foreground">
          {{ placeholder ?? translate('select.placeholder') }}
        </span>
        <span v-else class="flex flex-wrap gap-1">
          <span
            v-for="item in selectedOptions"
            :key="item.value"
            class="inline-flex items-center rounded-sm bg-secondary px-1.5 py-0.5 text-supporting font-medium text-secondary-foreground"
          >
            {{ item.label }}
          </span>
        </span>
        <ChevronDown class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      </button>
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent
        align="start"
        :side-offset="6"
        class="z-[60] min-w-[var(--reka-popover-trigger-width)] max-h-64 overflow-y-auto rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-[0_4px_20px_rgba(0,0,0,0.06),0_1px_3px_rgba(0,0,0,0.04)] focus:outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0"
      >
        <p v-if="!options.length" class="px-2.5 py-2 text-supporting text-muted-foreground">
          {{ translate('select.empty') }}
        </p>
        <div v-else class="space-y-0.5">
          <Checkbox
            v-for="opt in options"
            :key="opt.value"
            :model-value="modelValue.includes(opt.value)"
            :disabled="disabled || opt.disabled"
            class="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-control hover:bg-accent cursor-pointer"
            @update:model-value="toggle(opt.value, $event)"
          >
            <span>{{ opt.label }}</span>
          </Checkbox>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>
<script lang="ts">
export interface MultiSelectOption {
  label: string
  value: string
  disabled?: boolean
}
</script>
<script setup lang="ts">
import { computed, ref, type HTMLAttributes } from 'vue'
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'
import { ChevronDown } from '@lucide/vue'
import { cn } from '@/lib/utils'
import { useLocale } from '@/modules/i18n'
import Checkbox from './Checkbox.vue'

// 浮层和触发器共用组件根，辅助属性只属于接收焦点的按钮；选项标签由 Checkbox 提供。
defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    id?: string
    modelValue: string[]
    options: MultiSelectOption[]
    placeholder?: string
    disabled?: boolean
    ariaLabel?: string
    class?: HTMLAttributes['class']
  }>(),
  {
    placeholder: undefined,
    disabled: false,
    class: '',
  }
)

const emit = defineEmits<{ 'update:modelValue': [value: string[]] }>()
const open = ref(false)
const { translate } = useLocale()
const selectedOptions = computed(() =>
  props.options.filter((opt) => props.modelValue.includes(opt.value))
)

function toggle(value: string, checked: boolean) {
  const next = new Set(props.modelValue)
  if (checked) next.add(value)
  else next.delete(value)
  emit('update:modelValue', [...next])
}
</script>
