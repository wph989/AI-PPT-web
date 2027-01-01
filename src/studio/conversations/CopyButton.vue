<template>
  <button
    type="button"
    class="inline-flex min-h-7 min-w-7 shrink-0 cursor-pointer items-center justify-center gap-1 rounded-lg px-1.5 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
    :title="title"
    :aria-label="title"
    @click="copy"
  >
    <Check v-if="status === 'done'" class="size-3.5" aria-hidden="true" />
    <Copy v-else class="size-3.5" aria-hidden="true" />
    <span v-if="status" role="status">{{
      status === 'done'
        ? isEn
          ? 'Copied'
          : '已复制'
        : isEn
          ? 'Select text to copy'
          : '请选中文字复制'
    }}</span>
    <span v-else-if="showLabel">{{ title }}</span>
  </button>
</template>
<script setup lang="ts">
import { ref, onBeforeUnmount } from 'vue'
import { Check, Copy } from '@lucide/vue'
const props = defineProps<{ text: string; title: string; isEn: boolean; showLabel?: boolean }>()
const status = ref<'done' | 'error' | ''>('')
let timer: number | undefined
async function copy() {
  try {
    await navigator.clipboard.writeText(props.text)
    status.value = 'done'
  } catch {
    status.value = 'error'
  }
  window.clearTimeout(timer)
  timer = window.setTimeout(() => {
    status.value = ''
  }, 2000)
}
onBeforeUnmount(() => window.clearTimeout(timer))
</script>
