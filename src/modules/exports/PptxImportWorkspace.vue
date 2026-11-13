<template>
  <dialog
    ref="dialog"
    class="pptx-import-workspace"
    aria-labelledby="pptx-import-title"
    @cancel.prevent="close"
  >
    <header>
      <div>
        <h2 id="pptx-import-title" ref="heading" tabindex="-1">{{ file.name }}</h2>
        <p role="status">
          {{ busy ? 'PPTist 正在读取 PPTX…' : 'PPTist 本地文稿 · 关闭前请导出文件' }}
        </p>
      </div>
      <div class="row-actions">
        <ElButton
          class="primary"
          :disabled="busy || !!error || exporting"
          @click="exportPptx"
          native-type="button"
          type="primary"
        >
          导出 PPTX
        </ElButton>
        <ElButton :disabled="busy || exporting || cloudLocked" @click="close" native-type="button"
          >关闭本地文稿</ElButton
        >
      </div>
    </header>
    <p class="import-note">
      外部文件默认在浏览器中独立打开，不覆盖原稿。编辑及本地导出由 PPTist
      完成；如需创建云端独立文稿，请在下方显式提交。
    </p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <PptistWorkbench
      ref="workbench"
      :document="initial"
      :disabled="busy || !!error || exporting || cloudLocked"
      local
      @ready="load"
      @save="exportPptx"
    />
    <CloudDeckImportPanel
      :file="file"
      :model-ready="!busy && !error && !!slides.slides.length"
      :capture-normalized-model="captureNormalizedModel"
      @locked="cloudLocked = $event"
      @imported="emit('imported', $event)"
    />
  </dialog>
</template>
<script setup lang="ts">
import { ElButton } from 'element-plus'

import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import type { DocumentModel } from '@aippt/protocol/types'
import { useSlidesStore } from '@/store'
import useExport from '@/hooks/useExport'
import PptistWorkbench from '../../PptistWorkbench.vue'
import { documentFromPptistImport, type PptistDocument } from '../editor/pptist-adapter'
import CloudDeckImportPanel from './CloudDeckImportPanel.vue'

const props = defineProps<{ file: File; trigger: HTMLElement | null }>()
const emit = defineEmits<{ close: []; imported: [string] }>()
const dialog = ref<HTMLDialogElement>()
const heading = ref<HTMLElement>()
const workbench = ref<InstanceType<typeof PptistWorkbench>>()
const busy = ref(true),
  error = ref(''),
  cloudLocked = ref(false)
const slides = useSlidesStore()
const { exportPPTX, exporting } = useExport()
// 初始画布只用于挂载原生工作台；没有上传或重新转换任何外部文件。
const initial: PptistDocument = {
  width: 1000,
  height: 562.5,
  slides: [],
  theme: JSON.parse(JSON.stringify(slides.theme)),
}
let active = true
async function load() {
  try {
    if (!props.file.name.toLowerCase().endsWith('.pptx')) throw new Error('仅支持 .pptx 文件。')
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
async function exportPptx() {
  if (busy.value || error.value || exporting.value) return
  ;(document.activeElement as HTMLElement | null)?.blur()
  await nextTick()
  exportPPTX(slides.slides, false, false)
}
function captureNormalizedModel(): DocumentModel {
  if (busy.value || error.value || !workbench.value)
    throw new Error('PPTist 尚未完成读取，暂不能提交云端文稿。')
  // 在用户主动提交时抓取当前画布，生成后立即随导入状态持久化，避免刷新后重算出另一份模型。
  return documentFromPptistImport(workbench.value.capture(), crypto.randomUUID())
}
function close() {
  if (busy.value || exporting.value || cloudLocked.value) return
  dialog.value?.close()
  emit('close')
}
function beforeUnload(event: BeforeUnloadEvent) {
  event.preventDefault()
  event.returnValue = ''
}
onMounted(async () => {
  await nextTick()
  dialog.value?.showModal()
  heading.value?.focus()
  window.addEventListener('beforeunload', beforeUnload)
})
onBeforeUnmount(() => {
  active = false
  dialog.value?.close()
  window.removeEventListener('beforeunload', beforeUnload)
  props.trigger?.focus()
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
  border: 1px solid #cbd6e8;
  border-radius: 12px;
  color: #172949;
}
.pptx-import-workspace::backdrop {
  background: #17294966;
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
  font-size: 21px;
  overflow-wrap: anywhere;
}
header p,
.import-note {
  color: #52647d;
  font-size: 15px;
}
header p {
  margin: 6px 0 0;
}
.import-note,
.error {
  margin: 0;
  padding: 8px 24px;
}
.pptx-import-workspace :deep(.cloud-pptist) {
  height: calc(100% - 140px);
  min-height: 520px;
}
</style>
