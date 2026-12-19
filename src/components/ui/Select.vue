<template>
  <SelectRoot :model-value="internalValue" :disabled="disabled" @update:model-value="handleChange">
    <SelectTrigger
      v-bind="$attrs"
      :id="id"
      ref="triggerRef"
      :title="title"
      :aria-label="ariaLabel"
      :class="
        cn(
          'inline-flex min-h-9 items-center justify-between gap-2 rounded-lg border border-input bg-card px-3 text-control text-foreground shadow-[var(--shadow-xs)] transition-[border-color,box-shadow] duration-[140ms] ease-[var(--ease-apple)] hover:border-[var(--field-border-hover)] focus:not(:focus-visible):outline-none focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/12 disabled:cursor-not-allowed disabled:border-border disabled:bg-[var(--disabled-bg)] disabled:text-[var(--disabled-text)] disabled:shadow-none cursor-pointer data-[placeholder]:text-muted-foreground',
          size === 'sm' && 'min-h-8 text-supporting px-2.5',
          props.class
        )
      "
    >
      <SelectValue
        :placeholder="placeholder ?? translate('select.placeholder')"
        class="truncate text-left"
        >{{ selectedLabel ?? placeholder ?? translate('select.placeholder') }}</SelectValue
      >
      <ChevronDown class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
    </SelectTrigger>

    <SelectPortal>
      <SelectContent
        position="popper"
        :side-offset="6"
        class="select-content studio-popover z-[60] max-h-72 overflow-hidden rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-[0_4px_20px_rgba(0,0,0,0.06),0_1px_3px_rgba(0,0,0,0.04)]"
      >
        <SelectViewport class="p-0.5">
          <SelectItem
            v-for="item in normalizedOptions"
            :key="item.internalValue"
            :value="item.internalValue"
            :disabled="item.disabled"
            class="relative flex w-full cursor-pointer select-none items-center justify-between gap-2 rounded-md py-1.5 pl-2.5 pr-8 text-control outline-none data-[highlighted]:bg-accent data-[highlighted]:text-foreground data-[state=checked]:font-medium data-[disabled]:pointer-events-none data-[disabled]:bg-[var(--disabled-bg)] data-[disabled]:text-[var(--disabled-text)]"
          >
            <SelectItemText>{{ item.label }}</SelectItemText>
            <SelectItemIndicator class="absolute right-2 flex items-center text-primary">
              <Check class="size-3.5" aria-hidden="true" />
            </SelectItemIndicator>
          </SelectItem>
        </SelectViewport>
      </SelectContent>
    </SelectPortal>
  </SelectRoot>
</template>
<script lang="ts">
export interface SelectOption<V extends string | number = string | number> {
  label: string
  value: V
  disabled?: boolean
}
</script>
<script setup lang="ts" generic="T extends string | number = string | number">
import { computed, ref, type ComponentPublicInstance, type HTMLAttributes } from 'vue'
import {
  SelectContent,
  SelectItem,
  SelectItemIndicator,
  SelectItemText,
  SelectPortal,
  SelectRoot,
  SelectTrigger,
  SelectValue,
  SelectViewport,
  type AcceptableValue,
} from 'reka-ui'
import { Check, ChevronDown } from '@lucide/vue'
import { cn } from '@/lib/utils'
import { useLocale } from '@/modules/i18n'

const EMPTY_SENTINEL = '__aippt_select_empty__'

// Reka 根组件同时渲染触发器和浮层，字段说明与焦点属性只交给实际接收焦点的触发器。
defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    id?: string
    modelValue?: T | null
    options: SelectOption<T>[]
    placeholder?: string
    disabled?: boolean
    size?: 'sm' | 'default'
    ariaLabel?: string
    title?: string
    class?: HTMLAttributes['class']
  }>(),
  {
    modelValue: undefined,
    placeholder: undefined,
    disabled: false,
    size: 'default',
    class: '',
  }
)

const emit = defineEmits<{
  'update:modelValue': [value: T]
  change: [value: T]
}>()

const triggerRef = ref<ComponentPublicInstance | null>(null)
const { translate } = useLocale()

const normalizedOptions = computed(() =>
  props.options.map((opt) => ({
    ...opt,
    raw: String(opt.value),
    internalValue: String(opt.value) === '' ? EMPTY_SENTINEL : String(opt.value),
  }))
)

const internalValue = computed(() => {
  if (props.modelValue === undefined || props.modelValue === null) return undefined
  const raw = String(props.modelValue)
  return raw === '' ? EMPTY_SENTINEL : raw
})

// 下拉关闭时 Reka 保存的是挂载时的文本快照；直接读取选项可同步语言和服务端名称变化。
const selectedLabel = computed(
  () =>
    normalizedOptions.value.find((option) => option.internalValue === internalValue.value)?.label
)

function handleChange(next: AcceptableValue) {
  const str = String(next ?? '')
  const raw = str === EMPTY_SENTINEL ? '' : str
  const matched = normalizedOptions.value.find((opt) => opt.raw === raw)
  const resolved = (matched ? matched.value : raw) as T
  emit('update:modelValue', resolved)
  emit('change', resolved)
}

defineExpose({
  focus: () => {
    const el = triggerRef.value?.$el
    if (el instanceof HTMLElement) el.focus()
  },
})
</script>
<style scoped>
.select-content {
  /* 浮层定位会反复测量自身宽度，向上取整可消除亚像素抖动并保持下拉不窄于触发器。 */
  min-width: round(up, var(--reka-select-trigger-width), 1px);
}
</style>
