<template>
  <div
    v-if="toasts.length"
    aria-live="polite"
    aria-atomic="false"
    class="pointer-events-none fixed bottom-4 right-4 z-[80] flex w-[min(360px,calc(100vw-32px))] flex-col gap-2"
  >
    <div
      v-for="item in toasts"
      :key="item.id"
      :role="item.tone === 'error' ? 'alert' : 'status'"
      class="pointer-events-auto flex items-start gap-2.5 rounded-xl border border-border bg-popover px-3.5 py-2.5 text-popover-foreground shadow-[var(--shadow-floating)]"
    >
      <CheckCircle2
        v-if="item.tone === 'success'"
        class="mt-0.5 size-4 shrink-0 text-[var(--status-success-fg)]"
        aria-hidden="true"
      />
      <AlertTriangle
        v-else-if="item.tone === 'warning'"
        class="mt-0.5 size-4 shrink-0 text-[var(--status-warning-fg)]"
        aria-hidden="true"
      />
      <AlertCircle
        v-else-if="item.tone === 'error'"
        class="mt-0.5 size-4 shrink-0 text-[var(--status-danger-fg)]"
        aria-hidden="true"
      />
      <Info v-else class="mt-0.5 size-4 shrink-0 text-[var(--accent-teal)]" aria-hidden="true" />

      <div class="min-w-0 flex-1 space-y-0.5">
        <p class="m-0 text-control font-medium text-foreground">{{ item.title }}</p>
        <p v-if="item.description" class="m-0 text-supporting text-muted-foreground">
          {{ item.description }}
        </p>
        <button
          v-if="item.actionLabel && item.onAction"
          type="button"
          class="mt-1 inline-flex cursor-pointer text-supporting font-semibold text-[var(--accent-teal)] hover:underline"
          @click="runAction(item)"
        >
          {{ item.actionLabel }}
        </button>
      </div>

      <button
        type="button"
        class="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"
        aria-label="关闭通知"
        @click="dismissToast(item.id)"
      >
        <X class="size-3.5" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>
<script setup lang="ts">
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from '@lucide/vue'
import { dismissToast, useToasts, type ToastItem } from '@/modules/shared/toast'

const { toasts } = useToasts()

function runAction(item: ToastItem) {
  item.onAction?.()
  dismissToast(item.id)
}
</script>
