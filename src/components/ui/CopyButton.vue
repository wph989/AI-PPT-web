<template>
  <span :class="cn('copy-control relative inline-flex items-center gap-1', props.class)">
    <button
      type="button"
      :aria-label="resolvedLabel"
      :title="resolvedLabel"
      :data-copied="state === 'copied' ? '' : undefined"
      :data-failed="state === 'failed' ? '' : undefined"
      :class="
        cn(
          'copy-button inline-flex min-h-7 min-w-7 items-center justify-center rounded-md border border-transparent px-1.5 text-muted-foreground transition-[opacity,color,background-color,border-color] duration-[150ms] ease-[var(--ease-apple)] hover:border-border hover:bg-accent hover:text-foreground cursor-pointer focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2',
          revealOnHover && 'copy-reveal',
          state === 'copied' &&
            'border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-fg)]',
          state === 'failed' &&
            'border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)]'
        )
      "
      @focus="armLiveRegion"
      @pointerenter="armLiveRegion"
      @click="copy"
    >
      <Check v-if="state === 'copied'" class="size-3.5" aria-hidden="true" />
      <AlertCircle v-else-if="state === 'failed'" class="size-3.5" aria-hidden="true" />
      <Copy v-else class="size-3.5" aria-hidden="true" />
    </button>
    <!-- 确认气泡同时充当 role="status" 实时播报区：交互前预先挂载、用 opacity 显隐且留在按钮外，避免列表静默时污染无障碍树。 -->
    <span
      :role="liveReady ? 'status' : undefined"
      :class="
        cn(
          'copy-tip pointer-events-none select-none whitespace-nowrap rounded-md text-[12px] font-medium transition-opacity duration-[150ms]',
          statusText
            ? 'border px-1.5 py-0.5 opacity-100'
            : 'w-0 overflow-hidden border-0 p-0 opacity-0',
          state === 'failed'
            ? 'border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)]'
            : 'border-border bg-popover text-popover-foreground shadow-xs'
        )
      "
    >
      {{ statusText }}
    </span>
  </span>
</template>
<script lang="ts">
let lastAnnouncement = ''
</script>
<script setup lang="ts">
import { computed, onBeforeUnmount, ref, type HTMLAttributes } from 'vue'
import { AlertCircle, Check, Copy } from '@lucide/vue'
import { cn } from '@/lib/utils'
import { useLocale } from '@/modules/i18n'

const props = withDefaults(
  defineProps<{
    text: string
    target?: string
    label?: string
    revealOnHover?: boolean
    class?: HTMLAttributes['class']
  }>(),
  {
    revealOnHover: false,
    class: '',
  }
)

const { translate } = useLocale()
const resolvedLabel = computed(
  () =>
    props.label ||
    translate('copy.action', { target: props.target ?? translate('copy.defaultTarget') })
)
const state = ref<'idle' | 'copied' | 'failed'>('idle')
const statusText = ref('')
const liveReady = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined
let rafId: number | undefined

function armLiveRegion() {
  liveReady.value = true
}

function report(ok: boolean) {
  clearTimeout(timer)
  if (rafId !== undefined) cancelAnimationFrame(rafId)
  liveReady.value = true
  state.value = ok ? 'copied' : 'failed'
  let message = translate(ok ? 'copy.copied' : 'copy.failed')
  // 连续点击同一操作时，附加不间断空格使读屏重新播报状态。
  if (message === lastAnnouncement) message += '\u00A0'
  lastAnnouncement = message
  statusText.value = ''
  rafId = requestAnimationFrame(() => {
    rafId = undefined
    statusText.value = message
  })
  timer = setTimeout(() => {
    state.value = 'idle'
    statusText.value = ''
    liveReady.value = false
  }, 2000)
}

async function copy() {
  if (!props.text) return
  liveReady.value = true
  try {
    await navigator.clipboard.writeText(props.text)
    report(true)
  } catch {
    report(false)
  }
}

onBeforeUnmount(() => {
  clearTimeout(timer)
  if (rafId !== undefined) cancelAnimationFrame(rafId)
})
</script>
<style scoped>
/* 仅在支持悬停的设备静默隐藏，始终用 opacity 而非 display:none 保持键盘和读屏可达。 */
@media (hover: hover) {
  .copy-reveal {
    opacity: 0;
  }
  :global(.copy-host:hover) .copy-reveal,
  :global(.copy-host:focus-within) .copy-reveal,
  .copy-control:hover .copy-reveal,
  .copy-control:focus-within .copy-reveal,
  .copy-reveal:focus-visible,
  .copy-reveal[data-copied],
  .copy-reveal[data-failed] {
    opacity: 1;
  }
}
</style>
