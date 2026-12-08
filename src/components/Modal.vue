<template>
  <Teleport :to="overlayTarget()">
    <Transition name="modal-fade">
      <div class="modal" ref="modalRef" v-show="visible" :style="wrapStyle || {}" role="dialog" aria-modal="true" :aria-label="title || '编辑工具'" tabindex="-1" @keydown.tab="trapFocus" @keydown.esc.stop.prevent @keyup.esc.stop.prevent="onEsc()">
        <div class="mask" @click="onClickMask()"></div>
        <Transition name="modal-zoom"
          @afterLeave="contentVisible = false"
          @before-enter="contentVisible = true"
        >
          <div class="modal-content" v-show="visible" :style="contentStyle">
            <button type="button" class="close-btn" v-if="closeButton" aria-label="关闭" @click="close()"><i-icon-park-outline:close /></button>
            <slot v-if="contentVisible"></slot>
          </div>
        </Transition>
      </div>
    </Transition>
  </Teleport>
</template>

<script lang="ts" setup>
import { computed, nextTick, ref, watch, useTemplateRef, type CSSProperties, inject } from 'vue'
import { cloudOverlayKey } from '@/modules/editor/pptist-context'

const overlayTarget = inject(cloudOverlayKey, () => document.body)

const props = withDefaults(defineProps<{
  visible: boolean
  title?: string
  width?: number
  closeButton?: boolean
  closeOnClickMask?: boolean
  closeOnEsc?: boolean
  contentStyle?: CSSProperties
  wrapStyle?: CSSProperties
}>(), {
  width: 480,
  closeButton: false,
  closeOnClickMask: true,
  closeOnEsc: true,
})

const modalRef = useTemplateRef<HTMLDivElement>('modalRef')

const emit = defineEmits<{
  (event: 'update:visible', payload: boolean): void
  (event: 'closed'): void
}>()

const contentVisible = ref(false)
let returnFocus: HTMLElement | null = null

const contentStyle = computed(() => {
  return {
    width: props.width + 'px',
    ...(props.contentStyle || {})
  }
})

watch(() => props.visible, () => {
  if (props.visible) {
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    nextTick(() => modalRef.value!.focus())
  }
  else if (modalRef.value?.contains(document.activeElement)) {
    // 只恢复仍在弹窗中的焦点，避免覆盖插入对象后主动交接到画布的焦点。
    if (returnFocus?.isConnected) returnFocus.focus()
  }
})

const trapFocus = (event: KeyboardEvent) => {
  const focusable = [...(modalRef.value?.querySelectorAll<HTMLElement>('button, input, select, textarea, a[href], [tabindex="0"]') || [])]
    .filter(element => !element.matches(':disabled') && !element.closest('[inert]') && element.getClientRects().length)
  const first = focusable[0]
  const last = focusable[focusable.length - 1]
  if (!first) {
    event.preventDefault()
    return
  }
  if (document.activeElement === modalRef.value || (event.shiftKey && document.activeElement === first)) {
    event.preventDefault()
    const target = event.shiftKey ? last : first
    target.focus()
  }
  else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}

const close = () => {
  emit('update:visible', false)
  emit('closed')
}

const onEsc = () => {
  if (props.visible && props.closeOnEsc) close()
}

const onClickMask = () => {
  if (props.closeOnClickMask) close()
}
</script>

<style lang="scss" scoped>
.modal, .mask {
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  z-index: 5000;
}

.modal {
  position: fixed;
  display: flex;
  justify-content: center;
  align-items: center;
  outline: 0;
  border: 0;
}

.mask {
  position: absolute;
  background: rgba(0, 0, 0, .25);
}

.modal-content {
  z-index: 5001;
  padding: 20px;
  background: #fff;
  border-radius: $borderRadius;
  overflow: hidden;
  box-shadow: 0 1px 3px rgba(0, 0, 0, .2);
  position: relative;
}

.close-btn {
  width: 20px;
  height: 20px;
  display: flex;
  justify-content: center;
  align-items: center;
  position: absolute;
  top: 16px;
  right: 16px;
  cursor: pointer;
}

.modal-fade-enter-active {
  animation: modal-fade-enter .25s both ease-in;
}
.modal-fade-leave-active {
  animation: modal-fade-leave .25s both ease-out;
}
// 缩放仅在系统允许时启用，关闭后的内容清理由 Vue 在静态路径中照常完成。
@media (prefers-reduced-motion: no-preference) {
  .modal-zoom-enter-active {
    animation: modal-zoom-enter .25s both cubic-bezier(.4, 0, 0, 1.5);
  }
  .modal-zoom-leave-active {
    animation: modal-zoom-leave .25s both;
  }
}

@keyframes modal-fade-enter {
  from {
    opacity: 0;
  }
}
@keyframes modal-fade-leave {
  to {
    opacity: 0;
  }
}
@keyframes modal-zoom-enter {
  from {
    transform: scale3d(.3, .3, .3);
  }
}
@keyframes modal-zoom-leave {
  to {
    transform: scale3d(.3, .3, .3);
  }
}
</style>
