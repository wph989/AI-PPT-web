<template>
  <Dialog
    open
    class="pptx-import-workspace w-[min(1280px,calc(100vw-32px))] max-w-none max-h-[92vh]"
    labelledby="pptx-import-title"
    :trigger="trigger"
    @keydown.esc="onEscape"
    @dismiss="close"
  >
    <header class="flex items-start justify-between gap-4 pb-3 border-b border-border shrink-0">
      <div class="min-w-0">
        <h2
          id="pptx-import-title"
          ref="heading"
          tabindex="-1"
          class="text-base font-semibold text-foreground truncate focus:outline-none"
        >
          {{ file.name }}
        </h2>
        <p role="status" class="mt-0.5 text-xs text-muted-foreground">{{ status }}</p>
      </div>
      <div class="flex shrink-0 items-center gap-2">
        <Button
          size="sm"
          :disabled="!!exportReason"
          :title="exportReason || undefined"
          @click="exportPptx"
        >
          导出 PPTX
        </Button>
        <Button
          variant="outline"
          size="sm"
          :disabled="!!closeReason"
          :title="closeReason || undefined"
          @click="close"
        >
          关闭本地文稿
        </Button>
      </div>
    </header>

    <div class="flex-1 min-h-0 overflow-y-auto py-3 space-y-3">
      <p class="text-xs text-muted-foreground">
        外部文件默认在浏览器中独立打开，不覆盖原稿。编辑及本地导出由 PPTist
        完成；如需创建云端独立文稿，请在下方显式提交。
      </p>
      <div v-if="error" class="space-y-2">
        <Alert tone="error">{{ error }}</Alert>
        <Button variant="outline" size="sm" @click="reload">重新读取文件</Button>
      </div>
      <Alert v-if="exportError" tone="error">{{ exportError }}</Alert>
      <div class="h-[520px] min-h-[420px] rounded-xl border border-border overflow-hidden">
        <PptistWorkbench
          ref="workbench"
          :document="initial"
          :disabled="busy || !!error || exporting || cloudLocked"
          local
          @ready="load"
          @save="exportPptx"
        />
      </div>
      <CloudDeckImportPanel
        :file="file"
        :model-ready="!busy && !error && !!slides.slides.length"
        :capture-normalized-model="captureNormalizedModel"
        @locked="cloudLocked = $event"
        @imported="emit('imported', $event)"
      />
    </div>
  </Dialog>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef } from 'vue'
import type { DocumentModel } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import { useSlidesStore } from '@/store'
import PptistWorkbench from '../../PptistWorkbench.vue'
import { documentFromPptistImport, type PptistDocument } from '../editor/pptist-adapter'
import { useUnloadGuard } from '../shared/unload-guard'
import CloudDeckImportPanel from './CloudDeckImportPanel.vue'

/**
 * 本地 PPTX 工作区：在浏览器里用 PPTist 打开一份外部文件，可以编辑、导出，也可以提交成云端文稿。
 * 内容只在这个窗口里，关掉就没有了——所以读取成功后 Esc 不关窗口，离开页面前浏览器会先询问。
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
  theme: JSON.parse(JSON.stringify(slides.theme)),
}
let active = true

const status = computed(() => {
  if (busy.value) return 'PPTist 正在读取 PPTX…'
  return escapeHint.value
    ? '未导出的修改只保存在这个窗口里；确认不需要后请点“关闭本地文稿”。'
    : 'PPTist 本地文稿 · 关闭前请导出文件'
})
const exportReason = computed(() => {
  if (busy.value) return 'PPTist 正在读取 PPTX，请稍候'
  if (error.value) return '文件没有读取成功'
  return exporting.value ? '正在导出，请稍候' : ''
})
const closeReason = computed(() => {
  if (busy.value) return 'PPTist 正在读取 PPTX，请稍候'
  if (exporting.value) return '正在导出，请稍候'
  return cloudLocked.value ? '云端导入正在处理，请稍候' : ''
})

async function load() {
  busy.value = true
  error.value = ''
  try {
    const result = await workbench.value!.importPptx(props.file)
    if (!active) return
    if (!result || !slides.slides.length)
      throw new Error('PPTist 无法读取此 PPTX，请检查文件后重试。')
    slides.setTitle(props.file.name.replace(/\.pptx$/i, ''))
  } catch (failure) {
    if (active) error.value = failure instanceof Error ? failure.message : '导入失败，请检查文件。'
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
    if (active) exportError.value = '导出组件加载失败，请检查网络后再次导出。'
  } finally {
    preparingExport.value = false
  }
}
function captureNormalizedModel(): DocumentModel {
  if (busy.value || error.value || !workbench.value)
    throw new Error('PPTist 尚未完成读取，暂不能提交云端文稿。')
  // 在用户主动提交时抓取当前画布，生成后立即随导入状态持久化，避免刷新后重算出另一份模型。
  return documentFromPptistImport(workbench.value.capture(), crypto.randomUUID())
}
function close() {
  if (!closeReason.value) emit('close')
}
// 画布里常用 Esc 退出文字编辑或取消选中，读取成功后不能因此关掉整个窗口并丢掉本地修改。
// 拦在按键上，浏览器就不会发起关闭请求；只有读取失败、没有内容可丢时才让 Esc 照常关闭。
function onEscape(event: KeyboardEvent) {
  // 画布内嵌的窗口自己处理 Esc。
  if ((event.target as Element).closest('dialog') !== event.currentTarget) return
  const idle = !closeReason.value
  if (idle && error.value) return
  event.preventDefault()
  escapeHint.value = idle
}
// 读取失败时窗口里没有可丢的内容，离开页面不必询问。
useUnloadGuard(() => !error.value)
onBeforeUnmount(() => {
  active = false
})
</script>
<style scoped>
.pptx-import-workspace {
  width: calc(100vw - 48px);
  height: calc(100vh - 48px);
  max-width: none;
  max-height: none;
  padding: 0;
  overflow-y: auto;
  scroll-padding-block: 16px;
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius-dialog);
  color: var(--ui-text);
  background: var(--ui-white);
}
.pptx-import-workspace::backdrop {
  background: var(--ui-backdrop);
}
header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 24px;
  padding: 16px 24px;
}
h2 {
  margin: 0;
  font-size: var(--ui-text-title);
  overflow-wrap: anywhere;
}
header p,
.import-note {
  color: var(--ui-muted);
  font-size: var(--ui-text-control);
}
header p {
  margin: 6px 0 0;
}
.import-note,
.error {
  margin: 0;
  padding: 8px 24px;
}
.read-failure {
  display: flex;
  align-items: center;
  gap: 4px;
}
.read-failure .error {
  padding-right: 8px;
}
.pptx-import-workspace :deep(.cloud-pptist) {
  height: calc(100% - 140px);
  min-height: 520px;
}
</style>
