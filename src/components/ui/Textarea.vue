<template>
  <textarea
    :id="id"
    ref="textareaEl"
    v-model="value"
    :rows="rows"
    :disabled="disabled"
    :readonly="readonly"
    :required="required"
    :maxlength="maxlength"
    :placeholder="placeholder"
    :aria-label="ariaLabel"
    :aria-describedby="ariaDescribedby"
    :aria-invalid="ariaInvalid"
    :autofocus="autofocus"
    :class="
      cn(
        'flex w-full rounded-md border border-input bg-card px-3.5 py-2.5 text-control leading-relaxed text-foreground transition-[border-color,box-shadow] duration-[140ms] ease-[var(--ease-apple)] placeholder:text-muted-foreground/85 hover:border-[var(--field-border-hover)] focus:outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/15 disabled:cursor-not-allowed disabled:border-border disabled:bg-[var(--disabled-bg)] disabled:text-[var(--disabled-text)] resize-y',
        autosize && 'resize-none overflow-hidden',
        props.class
      )
    "
    @keydown="onKeydown"
    @focus="emit('focus', $event)"
    @blur="emit('blur', $event)"
  />
</template>
<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch, type HTMLAttributes } from 'vue'
import { cn } from '@/lib/utils'

const props = withDefaults(
  defineProps<{
    modelValue?: string
    id?: string
    rows?: number
    autosize?: boolean | { minRows?: number; maxRows?: number }
    placeholder?: string
    disabled?: boolean
    readonly?: boolean
    required?: boolean
    maxlength?: number | string
    ariaLabel?: string
    ariaDescribedby?: string
    ariaInvalid?: boolean | 'true' | 'false'
    autofocus?: boolean
    class?: HTMLAttributes['class']
  }>(),
  {
    modelValue: '',
    rows: 3,
    autosize: false,
    disabled: false,
    readonly: false,
    required: false,
    autofocus: false,
    class: '',
  }
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  submit: []
  keydown: [event: KeyboardEvent]
  focus: [event: FocusEvent]
  blur: [event: FocusEvent]
}>()

const textareaEl = ref<HTMLTextAreaElement | null>(null)
const value = computed({
  get: () => props.modelValue ?? '',
  set: (next: string) => emit('update:modelValue', next),
})

function resize() {
  const el = textareaEl.value
  if (!el || !props.autosize) return
  const opts = typeof props.autosize === 'object' ? props.autosize : {}
  const minRows = opts.minRows ?? props.rows ?? 3
  const maxRows = opts.maxRows ?? 10
  const style = getComputedStyle(el)
  const lineHeight = parseFloat(style.lineHeight) || 21
  const padY = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0)
  const minH = minRows * lineHeight + padY
  const maxH = maxRows * lineHeight + padY
  el.style.height = 'auto'
  const nextH = Math.min(maxH, Math.max(minH, el.scrollHeight))
  el.style.height = `${nextH}px`
  el.style.overflowY = el.scrollHeight > maxH ? 'auto' : 'hidden'
}

/** 遵循现代 IME 输入法规范：组词阶段按 Enter 不触发误提交。 */
function onKeydown(event: KeyboardEvent) {
  emit('keydown', event)
  if (event.defaultPrevented) return
  if (event.key === 'Enter' && !event.shiftKey) {
    if (event.isComposing || event.keyCode === 229) return
    emit('submit')
  }
}

watch(
  () => props.modelValue,
  () => nextTick(resize)
)
onMounted(() => nextTick(resize))

defineExpose({
  focus: (options?: FocusOptions) => textareaEl.value?.focus(options),
  el: textareaEl,
})
</script>
