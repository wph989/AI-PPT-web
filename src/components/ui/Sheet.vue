<template>
  <DialogRoot :open="visible" @update:open="handleOpenChange">
    <DialogPortal force-mount>
      <DialogOverlay
        class="studio-overlay fixed inset-0 z-50 bg-[var(--overlay)] backdrop-blur-[4px]"
      />
      <DialogContent
        v-bind="id ? { id } : {}"
        data-slot="sheet"
        aria-modal="true"
        :aria-labelledby="resolvedTitleId"
        :aria-describedby="undefined"
        :aria-busy="ariaBusy"
        :class="
          cn(
            'studio-sheet fixed inset-y-0 right-0 z-50 flex flex-col w-full max-w-[min(740px,calc(100vw-64px))] rounded-none border-l border-border bg-card text-card-foreground shadow-[0_16px_48px_rgba(0,0,0,0.10)] focus:outline-none',
            props.class
          )
        "
        @escape-key-down.prevent="requestDismiss"
        @pointer-down-outside.prevent="closeOnOutside ? requestDismiss() : undefined"
        @open-auto-focus="onOpenAutoFocus"
        @close-auto-focus="onCloseAutoFocus"
      >
        <slot name="header">
          <div
            v-if="title"
            class="flex items-center justify-between gap-4 border-b border-border px-6 py-4 shrink-0"
          >
            <DialogTitle
              :id="resolvedTitleId"
              tabindex="-1"
              class="text-base font-semibold text-foreground"
            >
              {{ title }}
            </DialogTitle>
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
        </slot>
        <div class="flex-1 overflow-y-auto overscroll-contain px-6 py-5 min-h-0">
          <slot />
        </div>
        <div v-if="$slots.footer" class="shrink-0 border-t border-border bg-card px-6 py-3.5">
          <slot name="footer" />
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
<script setup lang="ts">
import {
  computed,
  nextTick,
  onActivated,
  onDeactivated,
  ref,
  useId,
  watch,
  type HTMLAttributes,
} from 'vue'
import { DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { X } from '@lucide/vue'
import { cn } from '@/lib/utils'
import Button from './Button.vue'
import { useLocale } from '@/modules/i18n'

const props = withDefaults(
  defineProps<{
    id?: string
    open?: boolean
    collapsed?: boolean
    title?: string
    labelledby?: string
    trigger?: HTMLElement | null
    showClose?: boolean
    closeDisabled?: boolean
    closeOnOutside?: boolean
    ariaBusy?: boolean
    class?: HTMLAttributes['class']
  }>(),
  {
    open: true,
    collapsed: false,
    showClose: true,
    closeDisabled: false,
    closeOnOutside: false,
    class: '',
  }
)

const emit = defineEmits<{
  'update:open': [value: boolean]
  dismiss: []
  closed: []
}>()
const { translate } = useLocale()

const fallbackId = useId()
const resolvedTitleId = computed(() => props.labelledby ?? fallbackId)
const activated = ref(true)
const visible = computed(() => props.open && !props.collapsed && activated.value)

watch(visible, async (next, prev) => {
  if (prev && !next) {
    await nextTick()
    emit('closed')
  }
})

onDeactivated(() => {
  activated.value = false
})
onActivated(() => {
  activated.value = true
})

function requestDismiss() {
  // 关闭锁同时约束按钮、Escape 和外部点击，保留未确认写入的核对入口。
  if (props.closeDisabled) return
  emit('dismiss')
  emit('update:open', false)
}

function handleOpenChange(next: boolean) {
  if (!next) requestDismiss()
  else emit('update:open', true)
}

function onOpenAutoFocus(event: Event) {
  const active = document.activeElement
  if (active?.hasAttribute('autofocus')) return
  const heading = document.getElementById(resolvedTitleId.value)
  if (heading) {
    event.preventDefault()
    heading.focus({ preventScroll: true })
  }
}

function onCloseAutoFocus(event: Event) {
  if (props.trigger?.isConnected) {
    event.preventDefault()
    props.trigger.focus()
  }
}
</script>
