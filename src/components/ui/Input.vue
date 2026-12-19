<template>
  <div
    :style="props.style"
    :class="
      cn(
        'relative flex min-h-9 items-center w-full rounded-lg border border-input bg-card text-control text-foreground shadow-[var(--shadow-xs)] transition-[border-color,box-shadow] duration-[140ms] ease-[var(--ease-apple)] hover:border-[var(--field-border-hover)] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/12',
        disabled &&
          'bg-[var(--disabled-bg)] text-[var(--disabled-text)] hover:border-input cursor-not-allowed shadow-none',
        size === 'sm' && 'min-h-8',
        props.class
      )
    "
  >
    <span v-if="$slots.prefix" class="flex items-center pl-2.5 text-muted-foreground shrink-0">
      <slot name="prefix" />
    </span>
    <input
      v-bind="$attrs"
      :id="id"
      ref="inputEl"
      v-model="value"
      :type="effectiveType"
      :name="name"
      :disabled="disabled"
      :readonly="readonly"
      :required="required"
      :maxlength="maxlength"
      :minlength="minlength"
      :min="min"
      :max="max"
      :step="step"
      :pattern="pattern"
      :spellcheck="spellcheck"
      :autocapitalize="autocapitalize"
      :autocorrect="autocorrect"
      :autocomplete="autocomplete"
      :placeholder="placeholder"
      :aria-label="ariaLabel"
      :aria-describedby="ariaDescribedby"
      :aria-invalid="ariaInvalid"
      :autofocus="autofocus"
      :class="
        cn(
          'w-full min-w-0 bg-transparent px-3 py-1.5 text-control placeholder:text-muted-foreground focus:outline-none disabled:cursor-not-allowed',
          $slots.prefix && 'pl-2',
          $slots.action
            ? 'pr-1.5'
            : (clearable && value) || (showPassword && type === 'password') || $slots.suffix
              ? 'pr-8'
              : ''
        )
      "
      @focus="emit('focus', $event)"
      @blur="emit('blur', $event)"
      @keydown="onKeydown"
    />
    <button
      v-if="showPassword && type === 'password' && !disabled"
      type="button"
      :aria-label="
        passwordVisible ? translate('input.hidePassword') : translate('input.showPassword')
      "
      :aria-pressed="passwordVisible"
      class="absolute right-1.5 inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
      @click="passwordVisible = !passwordVisible"
    >
      <EyeOff v-if="passwordVisible" class="size-3.5" aria-hidden="true" />
      <Eye v-else class="size-3.5" aria-hidden="true" />
    </button>
    <button
      v-else-if="clearable && value && !disabled && !readonly"
      type="button"
      :aria-label="clearLabel || translate('input.clear')"
      class="inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
      :class="$slots.action ? 'mr-1' : 'absolute right-1.5'"
      @click="clear"
    >
      <X class="size-3.5" aria-hidden="true" />
    </button>
    <span v-else-if="$slots.suffix" class="flex items-center pr-2.5 text-muted-foreground shrink-0">
      <slot name="suffix" />
    </span>
    <slot name="action" />
  </div>
</template>
<script setup lang="ts">
import { computed, ref, type HTMLAttributes } from 'vue'
import { Eye, EyeOff, X } from '@lucide/vue'
import { cn } from '@/lib/utils'
import { useLocale } from '@/modules/i18n'

// 原生属性和事件必须落到输入元素，避免表单关联、辅助说明或输入监听误绑外层容器。
defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    modelValue?: string | number
    id?: string
    name?: string
    type?: string
    size?: 'sm' | 'default'
    placeholder?: string
    disabled?: boolean
    readonly?: boolean
    required?: boolean
    clearable?: boolean
    clearLabel?: string
    showPassword?: boolean
    maxlength?: number | string
    minlength?: number | string
    min?: number | string
    max?: number | string
    step?: number | string
    pattern?: string
    spellcheck?: boolean
    autocapitalize?: string
    autocorrect?: string
    autocomplete?: string
    ariaLabel?: string
    ariaDescribedby?: string
    ariaInvalid?: boolean | 'true' | 'false'
    autofocus?: boolean
    class?: HTMLAttributes['class']
    style?: HTMLAttributes['style']
  }>(),
  {
    modelValue: '',
    type: 'text',
    size: 'default',
    disabled: false,
    readonly: false,
    required: false,
    clearable: false,
    showPassword: false,
    autofocus: false,
    class: '',
  }
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  clear: []
  focus: [event: FocusEvent]
  blur: [event: FocusEvent]
  keydown: [event: KeyboardEvent]
}>()

const inputEl = ref<HTMLInputElement | null>(null)
const passwordVisible = ref(false)
const { translate } = useLocale()
const effectiveType = computed(() =>
  props.type === 'password' && props.showPassword && passwordVisible.value ? 'text' : props.type
)
const value = computed({
  get: () => String(props.modelValue ?? ''),
  set: (next: string) => emit('update:modelValue', next),
})

function clear() {
  emit('update:modelValue', '')
  emit('clear')
  inputEl.value?.focus()
}

function onKeydown(event: KeyboardEvent) {
  emit('keydown', event)
  if (
    !event.defaultPrevented &&
    !event.isComposing &&
    event.key === 'Escape' &&
    props.clearable &&
    value.value &&
    !props.disabled &&
    !props.readonly &&
    !inputEl.value?.closest('[role="dialog"], dialog')
  ) {
    event.preventDefault()
    event.stopPropagation()
    clear()
  }
}

defineExpose({
  focus: (options?: FocusOptions) => inputEl.value?.focus(options),
  select: () => inputEl.value?.select(),
  el: inputEl,
})
</script>
