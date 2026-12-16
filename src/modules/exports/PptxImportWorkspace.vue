<template>
  <Dialog
    open
    class="pptx-import-workspace w-[min(1280px,calc(100vw-32px))] max-w-none max-h-[92vh]"
    labelledby="pptx-import-title"
    :trigger="trigger"
    @escape-key-down="onEscape"
    @dismiss="close"
  >
    <header class="flex items-start justify-between gap-4 pb-3 border-b border-border shrink-0">
      <div class="min-w-0">
        <DialogTitle
          as="h2"
          id="pptx-import-title"
          ref="heading"
          tabindex="-1"
          class="text-base font-semibold text-foreground truncate focus:outline-none"
        >
          {{ file.name }}
        </DialogTitle>
        <p role="status" class="mt-0.5 text-xs text-muted-foreground">{{ status }}</p>
      </div>
      <div class="flex shrink-0 items-center gap-2">
        <Button
          size="sm"
          :disabled="!!exportReason"
          :title="exportReason || undefined"
          @click="exportPptx"
        >
          {{ translate('exports.exportPptx') }}
        </Button>
        <Button
          variant="outline"
          size="sm"
          :disabled="!!closeReason"
          :title="closeReason || undefined"
          @click="close"
        >
          {{ translate('exports.closeLocal') }}
        </Button>
      </div>
    </header>

    <div class="flex-1 min-h-0 overflow-y-auto py-3 space-y-3">
      <div v-if="error" class="space-y-2">
        <Alert tone="error">{{ error }}</Alert>
        <Button variant="outline" size="sm" @click="reload">{{
          translate('exports.reloadFile')
        }}</Button>
      </div>
      <Alert v-if="exportError" tone="error">{{ exportError }}</Alert>
      <div class="h-[520px] min-h-[420px] rounded-xl border border-border overflow-hidden">
        <PptistWorkbench
          ref="workbench"
          :document="initial"
          :disabled="busy || !!error || exporting || cloudLocked || confirming"
          local
          @ready="load"
          @dirty="dirty = !busy && !error"
          @save="exportPptx"
        />
      </div>
      <CloudDeckImportPanel
        :key="session.me?.user.id ?? 'guest'"
        :file="file"
        :model-ready="!busy && !error && !!slides.slides.length"
        :capture-normalized-model="captureNormalizedModel"
        @locked="cloudLocked = $event"
        @imported="emit('imported', $event)"
        @request-login="emit('requestLogin', $event)"
      />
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
import { translate } from './messages'

import { computed, nextTick, onBeforeUnmount, ref, shallowRef } from 'vue'
import type { DocumentModel } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import { useSlidesStore } from '@/store'
import { createDefaultSlideTheme } from '@/store/slides'
import PptistWorkbench from '../../PptistWorkbench.vue'
import { documentFromPptistImport, type PptistDocument } from '../editor/pptist-adapter'
import { useUnloadGuard } from '../shared/unload-guard'
import CloudDeckImportPanel from './CloudDeckImportPanel.vue'
import DiscardLocalDialog from './DiscardLocalDialog.vue'
import { useSession } from '../identity/session'
import { clearLocalCanvas, saveLocalCanvas } from './local-canvas'

/**
 * 本地 PPTX 工作区：在浏览器里用 PPTist 打开一份外部文件，可以编辑、导出，也可以提交成云端文稿。
 * Esc 留给画布取消编辑，显式关闭时再核对是否放弃修改。
 */
const props = defineProps<{
  file: File
  /** 打开窗口的入口：关闭后焦点回到它上面。 */
  trigger: HTMLElement | null
}>()
const emit = defineEmits<{
  close: []
  /** 云端文稿已建好，用户要打开它。 */
  imported: [deckId: string]
  /** 未登录时请求先登录再保存至云端。 */
  requestLogin: [trigger: HTMLElement | null]
}>()
const heading = ref<HTMLElement>()
const workbench = ref<InstanceType<typeof PptistWorkbench>>()
const busy = ref(true),
  error = ref(''),
  exportError = ref(''),
  /** 云端导入动作进行中：画布和关闭入口暂时锁住。 */
  cloudLocked = ref(false),
  escapeHint = ref(false)
const slides = useSlidesStore()
const session = useSession()
const dirty = ref(false)
const confirming = ref(false)
function preserve() {
  return (
    !!workbench.value &&
    !busy.value &&
    !error.value &&
    saveLocalCanvas(
      workbench.value.capture(),
      props.file.name.replace(/\.pptx$/i, ''),
      session.me?.user.id
    )
  )
}
defineExpose({ preserve })
// 导出库只在导出时加载；本地查看和云端导入都不需要它。
const loadExporter = async () => (await import('@/hooks/useExport')).default()
const exporter = shallowRef<Awaited<ReturnType<typeof loadExporter>>>()
const preparingExport = ref(false)
const exporting = computed(() => preparingExport.value || !!exporter.value?.exporting.value)
// 初始画布只用于挂载原生工作台；没有上传或重新转换任何外部文件。
const initial: PptistDocument = {
  width: 1000,
  height: 562.5,
  slides: [],
  theme: createDefaultSlideTheme(),
}
let active = true

const status = computed(() => {
  if (busy.value) return translate('exports.loadingPptx')
  return escapeHint.value ? translate('exports.localUnsaved') : translate('exports.localTitle')
})
const exportReason = computed(() => {
  if (busy.value) return translate('exports.waitForPptx')
  if (error.value) return translate('exports.fileNotLoaded')
  return exporting.value ? translate('exports.waitForExport') : ''
})
const closeReason = computed(() => {
  if (busy.value) return translate('exports.waitForPptx')
  if (exporting.value) return translate('exports.waitForExport')
  return cloudLocked.value ? translate('exports.waitForCloud') : ''
})

async function load() {
  busy.value = true
  error.value = ''
  try {
    const result = await workbench.value!.importPptx(props.file)
    if (!active) return
    if (!result || !slides.slides.length) throw new Error(translate('exports.invalidLocalPptx'))
    slides.setTitle(props.file.name.replace(/\.pptx$/i, ''))
  } catch (failure) {
    if (active)
      error.value =
        failure instanceof Error ? failure.message : translate('exports.checkImportFile')
  } finally {
    if (active) busy.value = false
  }
}
function reload() {
  // 重试按钮随错误提示一起消失，先把焦点交回标题，键盘用户不会落到页面之外。
  heading.value?.focus()
  void load()
}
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
function captureNormalizedModel(): DocumentModel {
  if (busy.value || error.value || !workbench.value)
    throw new Error(translate('exports.cloudNotReady'))
  // 在用户主动提交时抓取当前画布，生成后立即随导入状态持久化，避免刷新后重算出另一份模型。
  return documentFromPptistImport(workbench.value.capture(), crypto.randomUUID())
}
function exportBeforeClose() {
  confirming.value = false
  void exportPptx()
}
function close() {
  if (closeReason.value) return
  if (dirty.value) confirming.value = true
  else discard()
}
function discard() {
  clearLocalCanvas()
  emit('close')
}
// 画布里常用 Esc 退出文字编辑或取消选中，读取成功后不能因此关掉整个窗口并丢掉本地修改。
// 拦在按键上，浏览器就不会发起关闭请求；只有读取失败、没有内容可丢时才让 Esc 照常关闭。
function onEscape(event: KeyboardEvent) {
  // Reka 只交接顶层弹窗的 Escape；退出放映时事件目标可能已经卸载，不能再靠它判断层级。
  const idle = !closeReason.value
  if (idle && error.value) return
  event.preventDefault()
  escapeHint.value = idle
}
// 读取失败时窗口里没有可丢的内容，离开页面不必询问。
useUnloadGuard(() => cloudLocked.value || (dirty.value && !preserve()))
onBeforeUnmount(() => {
  active = false
})
</script>
<style scoped>
.pptx-import-workspace :deep(.cloud-pptist) {
  height: 100%;
  min-height: 420px;
}
</style>
