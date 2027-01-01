<template>
  <DialogRoot :open="isOpen" @update:open="handleOpenChange">
    <DialogPortal :to="portalTo">
      <DialogOverlay
        class="studio-overlay fixed inset-0 z-50 bg-[var(--overlay)] backdrop-blur-[6px]"
      />
      <DialogContent
        v-bind="id ? { id } : {}"
        :role="role"
        aria-modal="true"
        :aria-labelledby="titleId"
        :aria-describedby="undefined"
        :aria-busy="ariaBusy"
        :class="
          cn(
            'studio-dialog fixed left-1/2 top-1/2 z-50 max-h-[min(86vh,780px)] -translate-x-1/2 -translate-y-1/2 flex flex-col overflow-y-auto overscroll-contain rounded-2xl border border-border bg-card p-6 text-card-foreground shadow-[var(--shadow-floating)] focus:outline-none',
            size === 'xl'
              ? 'w-[min(1100px,calc(100vw-48px))]'
              : size === 'lg'
                ? 'w-[min(700px,calc(100vw-48px))]'
                : 'w-[min(560px,calc(100vw-32px))]',
            props.class
          )
        "
        @escape-key-down="onEscapeKeyDown"
        @keydown="emit('keydown', $event)"
        @pointer-down-outside.prevent="closeOnOutside ? requestDismiss() : undefined"
        @open-auto-focus="onOpenAutoFocus"
        @close-auto-focus="onCloseAutoFocus"
      >
        <div
          v-if="title"
          class="sticky -top-6 z-10 -mx-6 -mt-6 mb-4 flex items-start justify-between gap-4 border-b border-border/80 bg-card/90 px-6 pt-5 pb-4 backdrop-blur-md shrink-0"
        >
          <div class="space-y-1 min-w-0">
            <DialogTitle
              :id="titleId"
              tabindex="-1"
              class="text-lg font-semibold leading-snug text-foreground focus:outline-none"
            >
              {{ title }}
            </DialogTitle>
            <DialogDescription v-if="description" class="text-sm text-muted-foreground">
              {{ description }}
            </DialogDescription>
          </div>
          <div class="flex shrink-0 items-center gap-2">
            <slot name="header-actions" />
            <Button
              v-if="showClose"
              variant="ghost"
              size="icon-sm"
              :aria-label="translate('dialog.close')"
              :disabled="closeDisabled"
              @click="requestDismiss"
            >
              <X class="size-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
        <slot />
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onUnmounted, useId, type HTMLAttributes } from 'vue'
import {
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { X } from '@lucide/vue'
import { cn } from '@/lib/utils'
import Button from './Button.vue'
import { useLocale } from '@/modules/i18n'

/**
 * 统一模态窗口：基于 Reka UI Dialog，支持 v-if 挂载即打开或受控 open，
 * 自动隔离底层交互、保留未确认提交锁与焦点恢复。
 */
const props = withDefaults(
  defineProps<{
    id?: string
    open?: boolean
    role?: 'dialog' | 'alertdialog'
    size?: 'md' | 'lg' | 'xl'
    labelledby?: string
    title?: string
    description?: string
    trigger?: HTMLElement | null
    showClose?: boolean
    closeDisabled?: boolean
    closeOnOutside?: boolean
    ariaBusy?: boolean
    portalTo?: string | HTMLElement
    class?: HTMLAttributes['class']
  }>(),
  {
    open: true,
    role: 'dialog',
    size: 'md',
    showClose: false,
    closeDisabled: false,
    closeOnOutside: true,
    portalTo: 'body',
    class: '',
  }
)

const emit = defineEmits<{
  'update:open': [value: boolean]
  escapeKeyDown: [event: KeyboardEvent]
  keydown: [event: KeyboardEvent]
  dismiss: []
}>()
const { translate } = useLocale()

const fallbackId = useId()
const titleId = computed(() => props.labelledby ?? fallbackId)
const isOpen = computed(() => props.open)
let restoreOnUnmount = false

onBeforeUnmount(() => {
  const active = document.activeElement
  restoreOnUnmount =
    !!props.open &&
    !!props.trigger?.isConnected &&
    (active === document.body ||
      active === null ||
      !!active.closest('[role="dialog"], [role="alertdialog"]'))
})

onUnmounted(() => {
  if (!restoreOnUnmount) return
  const active = document.activeElement
  if (props.trigger?.isConnected && (active === document.body || active === null)) {
    props.trigger.focus()
  }
})

function handleOpenChange(next: boolean) {
  if (!next) {
    if (props.closeDisabled) return
    requestDismiss()
    emit('update:open', false)
  } else {
    emit('update:open', true)
  }
}

function requestDismiss() {
  // 写入或核对期间所有用户关闭入口共用同一锁，不能通过 Escape 绕过禁用按钮。
  if (!props.closeDisabled) emit('dismiss')
}

function onEscapeKeyDown(event: KeyboardEvent) {
  // 业务可先消费 Escape（例如退出放映），再决定是否关闭整个工作区。
  emit('escapeKeyDown', event)
  const handled = event.defaultPrevented
  event.preventDefault()
  if (!handled) requestDismiss()
}

function onOpenAutoFocus(event: Event) {
  const active = document.activeElement
  if (active?.hasAttribute('autofocus')) return
  const content = event.currentTarget as HTMLElement | null
  const autoTarget = content?.querySelector<HTMLElement>('[autofocus]:not([disabled])')
  const focusTarget = autoTarget
    ? autoTarget.matches('input, textarea, select, button, [tabindex]')
      ? autoTarget
      : (autoTarget.querySelector<HTMLElement>('input, textarea, select') ?? autoTarget)
    : null
  if (focusTarget) {
    event.preventDefault()
    focusTarget.focus()
    return
  }
  const heading = document.getElementById(titleId.value)
  if (heading) {
    event.preventDefault()
    heading.focus()
  }
}

function onCloseAutoFocus(event: Event) {
  if (props.trigger?.isConnected) {
    event.preventDefault()
    props.trigger.focus()
  }
}
</script>
