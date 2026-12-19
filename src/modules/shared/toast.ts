import { reactive } from 'vue'

export type ToastTone = 'info' | 'success' | 'warning' | 'error'

export interface ToastItem {
  id: string
  title: string
  description?: string
  tone: ToastTone
  actionLabel?: string
  onAction?: () => void
}

const state = reactive<{ items: ToastItem[] }>({
  items: [],
})

let counter = 0

export function pushToast(input: Omit<ToastItem, 'id'> & { durationMs?: number }): string {
  const id = `toast-${++counter}-${Date.now()}`
  const item: ToastItem = {
    id,
    title: input.title,
    description: input.description,
    tone: input.tone,
    actionLabel: input.actionLabel,
    onAction: input.onAction,
  }
  state.items.push(item)
  if (state.items.length > 4) state.items.shift()

  const duration = input.durationMs ?? (input.tone === 'error' ? 6000 : 3800)
  if (duration > 0 && typeof window !== 'undefined') {
    window.setTimeout(() => dismissToast(id), duration)
  }
  return id
}

export function dismissToast(id: string) {
  const index = state.items.findIndex((item) => item.id === id)
  if (index >= 0) state.items.splice(index, 1)
}

export function useToasts() {
  return {
    toasts: state.items,
    pushToast,
    dismissToast,
  }
}
