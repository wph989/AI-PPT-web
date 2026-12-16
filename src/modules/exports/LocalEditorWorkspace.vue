<template>
  <Dialog
    open
    class="local-editor-workspace w-[calc(100vw-48px)] h-[calc(100dvh-48px)] max-w-none max-h-none overflow-hidden"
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
          :disabled="exporting || !ready"
          @click="requestLogin"
        >
          {{ translate('exports.loginToSaveCloud') }}
        </Button>
        <Button
          v-else
          variant="outline"
          size="sm"
          :disabled="!!exportReason || cloudLocked"
          @click="cloudFile ? (cloudFile = null) : prepareCloud()"
        >
          {{ translate(cloudFile ? 'exports.keepEditing' : 'exports.prepareCloud') }}
        </Button>
        <Button
          size="sm"
          :disabled="!!exportReason"
          :title="exportReason || undefined"
          @click="exportPptx"
        >
          {{ translate('exports.exportPptx') }}
        </Button>
        <Button variant="outline" size="sm" :disabled="exporting || cloudLocked" @click="close">
          {{ translate('exports.closeLocal') }}
        </Button>
      </div>
    </header>

    <div class="flex-1 min-h-0 flex flex-col gap-3 py-3">
      <Alert v-if="exportError" tone="error">{{ exportError }}</Alert>
      <div
        class="flex-1 min-h-0 relative rounded-xl border border-border overflow-hidden"
        @pointerdown.capture="markInteraction"
        @keydown.capture="markInteraction"
        @input.capture="markInteraction"
        @drop.capture="markInteraction"
        @paste.capture="markInteraction"
      >
        <PptistWorkbench
          ref="workbench"
          :document="document"
          :disabled="exporting || !!cloudFile || confirming"
          local
          @ready="onReady"
          @dirty="onDirty"
          @changed="dirty && preserve()"
          @unsupported="exportError = $event"
          @save="exportPptx"
        />
        <div v-if="cloudFile" class="absolute inset-0 z-20 overflow-y-auto bg-background p-6">
          <CloudDeckImportPanel
            :file="cloudFile"
            :model-ready="true"
            :capture-normalized-model="captureCloud"
            @locked="cloudLocked = $event"
            @imported="emit('imported', $event)"
          />
        </div>
      </div>
    </div>
    <DiscardLocalDialog
      v-if="confirming"
      @cancel="confirming = false"
      @discard="discard"
      @export="exportBeforeClose"
    />
  </Dialog>
</template>
<script setup lang="ts">
import { DialogTitle } from 'reka-ui'
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import { useSlidesStore } from '@/store'
import PptistWorkbench from '../../PptistWorkbench.vue'
import { documentFromPptistImport, type PptistDocument } from '../editor/pptist-adapter'
import { useSession } from '../identity/session'
import CloudDeckImportPanel from './CloudDeckImportPanel.vue'
import DiscardLocalDialog from './DiscardLocalDialog.vue'
import { clearLocalCanvas, saveLocalCanvas } from './local-canvas'
import { useUnloadGuard } from '../shared/unload-guard'
import { translate } from './messages'

const props = defineProps<{
  document: PptistDocument
  title: string
  trigger: HTMLElement | null
  guest?: boolean
  recovered?: boolean
}>()

const emit = defineEmits<{
  close: []
  imported: [deckId: string]
  requestLogin: [trigger: HTMLElement | null]
}>()

const heading = ref<HTMLElement>()
const workbench = ref<InstanceType<typeof PptistWorkbench>>()
const slides = useSlidesStore()
const session = useSession()
const dirty = ref(!!props.recovered)
const confirming = ref(false)
const cloudFile = shallowRef<File | null>(null)
const cloudLocked = ref(false)
const ready = ref(false)
const escapeHint = ref(false)
const exportError = ref('')
const preparingExport = ref(false)
const loadExporter = async () => (await import('@/hooks/useExport')).default()
const exporter = shallowRef<Awaited<ReturnType<typeof loadExporter>>>()
const exporting = computed(() => preparingExport.value || !!exporter.value?.exporting.value)
let active = true
let interacted = false
function markInteraction() {
  interacted = true
}

async function onReady() {
  // 首帧排版时 PPTist 会规范化文本尺寸，等组件挂载完再开始记录用户修改。
  await nextTick()
  ready.value = true
}
function onDirty() {
  if (interacted || slides.slides.length !== props.document.slides.length) dirty.value = true
}

function preserve() {
  if (!ready.value || !workbench.value) return false
  const saved = saveLocalCanvas(workbench.value.capture(), props.title, session.me?.user.id)
  if (!saved) exportError.value = translate('exports.backupFailed')
  return saved
}
defineExpose({ preserve })
function requestLogin(event: MouseEvent) {
  preserve()
  emit('requestLogin', event.currentTarget as HTMLElement)
}
watch(
  () => props.guest,
  (guest) => {
    if (!guest) preserve()
  }
)
function captureCloud() {
  return documentFromPptistImport(workbench.value!.capture(), crypto.randomUUID())
}
async function prepareCloud() {
  if (exportReason.value || props.guest) return
  preparingExport.value = true
  exportError.value = ''
  try {
    await nextTick()
    const createExporter = (await import('@/hooks/useExport')).default
    const blob = await createExporter().exportPPTX(slides.slides, false, false, true)
    if (!blob) throw new Error(translate('exports.exportLoadFailed'))
    if (active)
      cloudFile.value = new File([blob], `${props.title}.pptx`, {
        type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      })
  } catch (failure) {
    exportError.value =
      failure instanceof Error ? failure.message : translate('exports.exportLoadFailed')
  } finally {
    preparingExport.value = false
  }
}

const status = computed(() => {
  if (!ready.value) return translate('exports.loadingPptx')
  if (escapeHint.value) return translate('exports.localUnsaved')
  return translate(props.guest ? 'exports.localCanvasHint' : 'exports.signedCanvasHint')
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

function exportBeforeClose() {
  confirming.value = false
  void exportPptx()
}
function close() {
  if (exporting.value || cloudLocked.value) return
  if (dirty.value) confirming.value = true
  else discard()
}
function discard() {
  clearLocalCanvas()
  emit('close')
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

useUnloadGuard(() => dirty.value && !preserve())
onBeforeUnmount(() => {
  active = false
})
</script>
<style scoped>
.local-editor-workspace :deep(.cloud-pptist) {
  position: absolute;
  inset: 0;
  min-height: 0;
}
</style>
