<template>
  <div class="popover" :class="{ 'center': center }" ref="triggerRef">
    <div class="popover-content" :style="contentStyle" ref="contentRef" @keydown.esc="closeFromKeyboard">
      <slot name="content" v-if="contentVisible"></slot>
    </div>
    <slot></slot>
  </div>
</template>

<script lang="ts" setup>
import { type CSSProperties, onMounted, onUnmounted, ref, shallowRef, watch, computed, useTemplateRef, inject, nextTick } from 'vue'
import { cloudOverlayKey } from '@/modules/editor/pptist-context'

const overlayTarget = inject(cloudOverlayKey, () => document.body)
import tippy, { type Instance } from 'tippy.js'

// 弹层公开位置属于组件输入，使用明确的值域，避免导出第三方包内部的推导类型。
type PopoverPlacement =
  | 'auto' | 'top' | 'bottom' | 'left' | 'right'
  | `${'auto' | 'top' | 'bottom' | 'left' | 'right'}-${'start' | 'end'}`

import 'tippy.js/animations/scale.css'

const props = withDefaults(defineProps<{
  value?: boolean
  trigger?: 'click' | 'mouseenter' | 'manual'
  placement?: PopoverPlacement
  appendTo?: HTMLElement | 'parent'
  contentStyle?: CSSProperties
  center?: boolean
  offset?: number
  focusContent?: boolean
}>(), {
  value: false,
  trigger: 'click',
  placement: 'bottom',
  center: false,
  offset: 8,
})

const emit = defineEmits<{
  (event: 'update:value', payload: boolean): void
  (event: 'show'): void
  (event: 'hide'): void
}>()

// 第三方弹层实例保留原始对象身份，避免深层响应式展开其内部Popper类型。
const instance = shallowRef<Instance>()
const contentVisible = ref(false)
const triggerRef = useTemplateRef<HTMLElement>('triggerRef')
const contentRef = useTemplateRef<HTMLElement>('contentRef')
let returnFocus: HTMLElement | null = null
const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)')
const motionOptions = () => ({
  duration: motionPreference.matches ? 0 : 200,
})
const updateMotion = () => instance.value?.setProps(motionOptions())

const closeFromKeyboard = (event: KeyboardEvent) => {
  if (!props.focusContent) return
  event.preventDefault()
  event.stopPropagation()
  instance.value?.hide()
  returnFocus?.focus()
}

const contentStyle = computed(() => {
  return props.contentStyle || {}
})

watch(() => props.value, () => {
  if (!instance.value) return
  if (props.value) instance.value.show()
  else instance.value.hide()
})

onUnmounted(() => {
  motionPreference.removeEventListener('change', updateMotion)
  if (instance.value) instance.value.destroy()
})

onMounted(() => {
  instance.value = tippy(triggerRef.value!, {
    content: contentRef.value!,
    allowHTML: true,
    trigger: props.trigger,
    placement: props.placement,
    interactive: true,
    // 文字样式中的字体、字号下拉必须留在父弹层内，否则聚焦搜索框会被判作移出并关闭父层。
    appendTo: props.appendTo || (reference => reference.closest('.studio-popover') || overlayTarget()),
    maxWidth: 'none',
    offset: [0, props.offset],
    // 静态路径不等待 transitionend，否则快速关闭可能留下不可见的属性内容。
    ...motionOptions(),
    animation: 'scale',
    theme: 'popover',
    onShow() {
      if (props.focusContent) returnFocus = triggerRef.value?.querySelector<HTMLElement>('button') || null
      contentVisible.value = true
      // 显示动画结束前也允许菜单项关闭弹层；否则初值仍为false，点击选择不会触发关闭。
      emit('update:value', true)
    },
    onShown() {
      // 属性弹层进入时将键盘交给真实输入项；不改变选择器自身维护的组合框焦点。
      if (props.focusContent) {
        nextTick(() => {
          if (instance.value?.state.isVisible) {
            contentRef.value?.querySelector<HTMLElement>('input:not(:disabled), button:not(:disabled), [tabindex="0"]')?.focus()
          }
        })
      }
      emit('show')
    },
    onHide() {
      emit('update:value', false)
    },
    onHidden() {
      emit('hide')
      contentVisible.value = false
    },
  })
  motionPreference.addEventListener('change', updateMotion)
})
</script>

<style lang="scss" scoped>
.popover.center {
  display: flex;
  justify-content: center;
  align-items: center;
}
.popover-content {
  background-color: #fff;
  padding: 10px;
  border: 1px solid $borderColor;
  box-shadow: $boxShadow;
  border-radius: $borderRadius;
  font-size: 13px;
}
</style>

<style lang="scss">
.tippy-box[data-theme~='popover'] {
  border: 0;
  outline: 0;
}
</style>
