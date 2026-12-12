<template>
  <Dialog
    open
    class="local-editor-workspace w-[min(1280px,calc(100vw-32px))] max-w-none max-h-[92vh]"
    labelledby="local-editor-title"
    :trigger="trigger"
    @escape-key-down="onEscape"
    @dismiss="close"
  >
    <header class="flex items-start justify-between gap-4 pb-3 border-b border-border shrink-0">
      <div class="min-w-0">
        <DialogTitle
          as="h2"
          id="local-editor-title"
          ref="heading"
          tabindex="-1"
          class="text-base font-semibold text-foreground truncate focus:outline-none"
        >
          {{ title }}
        </DialogTitle>
        <p role="status" class="mt-0.5 text-xs text-muted-foreground">{{ status }}</p>
      </div>
      <div class="flex shrink-0 flex-wrap items-center gap-2">
        <Button
          v-if="guest"
          variant="outline"
          size="sm"
          :disabled="exporting"
          @click="emit('requestLogin', $event.currentTarget as HTMLElement)"
        >
          {{ translate('exports.loginToSaveCloud') }}
        </Button>
        <Button
          size="sm"
          :disabled="!!exportReason"
          :title="exportReason || undefined"
          @click="exportPptx"
        >
          {{ translate('exports.exportPptx') }}
        </Button>
        <Button variant="outline" size="sm" :disabled="exporting" @click="close">
          {{ translate('exports.closeLocal') }}
        </Button>
      </div>
    </header>

    <div class="flex-1 min-h-0 flex flex-col gap-3 py-3">
      <Alert v-if="exportError" tone="error">{{ exportError }}</Alert>
      <div class="flex-1 min-h-[520px] rounded-xl border border-border overflow-hidden">
        <PptistWorkbench
          ref="workbench"
          :document="document"
          :disabled="exporting"
          local
          @ready="ready = true"
          @save="exportPptx"
        />
      </div>
    </div>
  </Dialog>
</template>
<script setup lang="ts">
import { DialogTitle } from 'reka-ui'
import { computed, nextTick, onBeforeUnmount, ref, shallowRef } from 'vue'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import { useSlidesStore } from '@/store'
import PptistWorkbench from '../../PptistWorkbench.vue'
import type { PptistDocument } from '../editor/pptist-adapter'
import { useUnloadGuard } from '../shared/unload-guard'
import { translate } from './messages'

defineProps<{
  document: PptistDocument
  title: string
  trigger: HTMLElement | null
  guest?: boolean
}>()

const emit = defineEmits<{
  close: []
  requestLogin: [trigger: HTMLElement | null]
}>()

const heading = ref<HTMLElement>()
const workbench = ref<InstanceType<typeof PptistWorkbench>>()
const slides = useSlidesStore()
const ready = ref(false)
const escapeHint = ref(false)
const exportError = ref('')
const preparingExport = ref(false)
const loadExporter = async () => (await import('@/hooks/useExport')).default()
const exporter = shallowRef<Awaited<ReturnType<typeof loadExporter>>>()
const exporting = computed(() => preparingExport.value || !!exporter.value?.exporting.value)
let active = true

const status = computed(() => {
  if (!ready.value) return translate('exports.loadingPptx')
  return escapeHint.value ? translate('exports.localUnsaved') : translate('exports.localCanvasHint')
})

const exportReason = computed(() => {
  if (!ready.value || !slides.slides.length) return translate('exports.editorLoading')
  return exporting.value ? translate('exports.waitForExport') : ''
})

async function exportPptx() {
  if (exportReason.value) return
  ;(document.activeElement as HTMLElement | null)?.blur()
  await nextTick()
  preparingExport.value = true
  exportError.value = ''
  try {
    exporter.value ??= await loadExporter()
    if (active) exporter.value.exportPPTX(slides.slides, false, false)
  } catch {
    if (active) exportError.value = translate('exports.exportLoadFailed')
  } finally {
    preparingExport.value = false
  }
}

function close() {
  if (!exporting.value) emit('close')
}

function onEscape(event: KeyboardEvent) {
  if (exporting.value) {
    event.preventDefault()
    return
  }
  if (!ready.value) return
  event.preventDefault()
  escapeHint.value = true
}

useUnloadGuard(() => ready.value)
onBeforeUnmount(() => {
  active = false
})
</script>
<style scoped>
.local-editor-workspace :deep(.cloud-pptist) {
  height: 100%;
  min-height: 520px;
}
</style>
