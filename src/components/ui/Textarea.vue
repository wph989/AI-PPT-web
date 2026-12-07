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
    :style="autosizeStyle"
    :class="
      cn(
        'flex w-full rounded-md border border-input bg-card px-3.5 py-2.5 text-control leading-relaxed text-foreground transition-[border-color,box-shadow] duration-[140ms] ease-[var(--ease-apple)] placeholder:text-muted-foreground/85 hover:border-[var(--field-border-hover)] focus:outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/15 disabled:cursor-not-allowed disabled:border-border disabled:bg-[var(--disabled-bg)] disabled:text-[var(--disabled-text)] resize-y',
        autosize && 'textarea-autosize resize-none overflow-y-auto',
        props.class
      )
    "
    @keydown="onKeydown"
    @focus="emit('focus', $event)"
    @blur="emit('blur', $event)"
  />
</template>
<script setup lang="ts">
import { computed, ref, type HTMLAttributes } from 'vue'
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

const autosizeStyle = computed(() => {
  if (!props.autosize) return undefined
  const opts = typeof props.autosize === 'object' ? props.autosize : {}
  const minRows = Math.max(1, opts.minRows ?? props.rows)
  return {
    '--textarea-min-rows': minRows,
    '--textarea-max-rows': Math.max(minRows, opts.maxRows ?? 10),
  }
})

/** 遵循现代 IME 输入法规范：组词阶段按 Enter 不触发误提交。 */
function onKeydown(event: KeyboardEvent) {
  emit('keydown', event)
  if (event.defaultPrevented) return
  if (event.key === 'Enter' && !event.shiftKey) {
    if (event.isComposing || event.keyCode === 229) return
    emit('submit')
  }
}

defineExpose({
  focus: (options?: FocusOptions) => textareaEl.value?.focus(options),
  el: textareaEl,
})
</script>

<style scoped>
/* 固定宽度让浏览器随换行、字体和容器变化计算高度；旧 Chrome 保留 rows 与滚动。 */
@supports (field-sizing: content) {
  .textarea-autosize {
    field-sizing: content;
    height: auto;
    min-block-size: calc(var(--textarea-min-rows) * 1lh);
    max-block-size: calc(var(--textarea-max-rows) * 1lh);
  }
}
</style>
