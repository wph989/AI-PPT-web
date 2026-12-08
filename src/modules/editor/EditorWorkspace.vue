<template>
  <section class="editor-workspace" aria-labelledby="editor-title">
    <Teleport to="#editor-top-host" defer>
      <EditorHeader
        ref="header"
        :model="heading"
        :panel-open="panelOpen"
        @back="close"
        @save="saving.save"
        @play="enterScreening"
        @toggle-panel="emit('togglePanel')"
        @export="emit('export', $event)"
        @quality-check="emit('qualityCheck', $event)"
      />
      <EditorRibbon
        :disabled="canvasLocked || !doc.view || !doc.editable || !doc.canEdit"
        @panel="emit('panel', $event)"
      />
    </Teleport>
    <div class="editor-feedback">
      <p v-if="doc.error" class="editor-message error" role="alert">{{ doc.error }}</p>
      <p v-if="doc.notice" class="editor-message" role="status">{{ doc.notice }}</p>
    </div>
    <div v-if="doc.loading" class="editor-loading" role="status" aria-busy="true">
      {{ translate('editor.loadingDocument') }}
    </div>
    <EditorConflictPanel
      v-if="saving.conflict && doc.canEdit"
      :conflict="saving.conflict"
      :busy="doc.busy"
      @discard="saving.discardConflict"
    />
    <PptistWorkbench
      v-if="doc.view && doc.editable && doc.canEdit"
      :key="doc.viewEpoch"
      ref="workbench"
      :document="doc.view"
      :disabled="canvasLocked"
      toolbar-target="#editor-object-tools"
      ribbon-target="#editor-ribbon-tools"
      :initial-slide-id="doc.initialSlideId"
      @changed="doc.capture"
      @ready="pageMotion.ready"
      @dirty="dirty"
      @save="saving.save(false)"
      @unsupported="doc.notice = $event"
    />
    <EditorReadonlyPreview
      v-else-if="doc.view && doc.canEdit"
      v-model:index="previewIndex"
      :view="doc.view"
    />
    <div v-else-if="doc.loadError" class="editor-empty">
      <div class="space-y-3">
        <p role="alert" class="text-sm text-destructive">
          {{ translate('editor.documentReadFailed', { reason: doc.loadError }) }}
        </p>
        <Button variant="outline" size="sm" @click="reload">{{ translate('editor.retry') }}</Button>
      </div>
    </div>
    <div v-else-if="!doc.loading" class="editor-empty">
      <p role="status">{{ emptyText }}</p>
    </div>
    <footer class="editor-statusbar">
      <span>{{
        translate('editor.slideCount', {
          current: slideCount ? shownIndex + 1 : 0,
          total: slideCount,
        })
      }}</span>
      <span>{{ canvasNote }}</span>
      <div id="editor-zoom-tools"></div>
    </footer>
  </section>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, provide, reactive, ref, watch } from 'vue'
import { translate } from './messages'
import { storeToRefs } from 'pinia'
import type { WorkspaceSnapshot } from '@aippt/protocol/types'
import { indexElements } from '@aippt/protocol/model'
import { useSlidesStore } from '@/store'
import useScreening from '@/hooks/useScreening'
import Button from '@/components/ui/Button.vue'
import PptistWorkbench from '../../PptistWorkbench.vue'
import { clientRuntime } from '../shared/runtime-protocol'
import { useUnloadGuard } from '../shared/unload-guard'
import { waitUntil } from '../shared/wait-until'
import EditorConflictPanel from './EditorConflictPanel.vue'
import EditorHeader from './EditorHeader.vue'
import EditorReadonlyPreview from './EditorReadonlyPreview.vue'
import EditorRibbon from './EditorRibbon.vue'
import { cloudImageToolsKey } from './pptist-context'
import { useEditorDocument } from './use-editor-document'
import { useEditorSaving } from './use-editor-saving'
import { useEditorSync } from './use-editor-sync'
import { usePageMotion } from './use-page-motion'

type SidePanel = 'AI助手' | '对象' | '资料'

/**
 * 在线编辑器：页头、功能区、画布（正文只读期间换成逐页预览）和状态栏。
 * 这里只做编排——读什么正文、怎么保存、怎么跟上服务器，分别在三个 use-editor-*.ts 里。
 * 嵌在会话页的网格里使用，自身不产生盒子，各区域直接落在会话页的行列上。
 */
const props = defineProps<{
  deckId: string
  /** 打开编辑器的按钮：离开时焦点回到它上面。 */
  trigger: HTMLElement | null
  panelOpen?: boolean
  /** 会话页读到的正文修订：比画布显示的新时核对一次。 */
  serverRevision?: number
  /** 仅消费本次入口已授权的快照，避免正文启动时重复请求；后续仍按事件核对。 */
  initialSnapshot?: WorkspaceSnapshot
  canExport?: boolean
  deckVersionId?: string | null
  /** 只表示内容检查权限；正文是否有未确认编辑由编辑器自己判断。 */
  canQuality?: boolean
}>()
const emit = defineEmits<{
  close: []
  /** 服务器上的正文变了。 */
  changed: []
  /** 正文有没有尚未确认的编辑。 */
  unsettled: [boolean]
  panel: [name: SidePanel]
  togglePanel: []
  export: [trigger: HTMLElement]
  qualityCheck: [trigger: HTMLElement]
  imageTools: [target: { slideId: string; elementId: string; altText: string }]
}>()

const { slideIndex } = storeToRefs(useSlidesStore())
const { enterScreening } = useScreening()
const workbench = ref<InstanceType<typeof PptistWorkbench>>(),
  header = ref<InstanceType<typeof EditorHeader>>()

const doc = useEditorDocument({
  deckId: props.deckId,
  capture: () => workbench.value?.capture(),
})
const sync = useEditorSync(doc, props.deckId)
const pageMotion = usePageMotion(doc, props.deckId)
const saving = useEditorSaving(doc, sync, () => emit('changed'))

/** 画布暂时不接受操作：一次写入正在进行，或撤销重做的结果还没换进画布。 */
const canvasLocked = computed(() => doc.busy || doc.historyPending || doc.historyViewPending)
/** 画布眼下不能编辑的原因：权限、读取、业务只读分别说明；可以编辑时为空。 */
const unavailable = computed(() => {
  if (!doc.canEdit) return translate('editor.editPermission')
  if (doc.loadError) return translate('editor.contentUnavailable')
  if (!doc.view) return translate('editor.contentLoading')
  return doc.editable ? '' : translate('editor.businessReadonly')
})
const unsettled = computed(
  () => doc.busy || doc.autoSaving || doc.unsavedView || !!doc.pending || doc.versionPending
)
const status = computed(() => {
  if (doc.loading) return translate('editor.restoring')
  if (doc.denied) return translate('editor.accessRevoked')
  if (doc.loadError) return translate('editor.contentUnavailable')
  if (doc.historyViewPending) return translate('editor.syncingHistory')
  if (doc.busy || doc.autoSaving) return translate('editor.saving')
  if (saving.saveFailed) return translate('editor.saveFailed')
  if (doc.unsavedView || doc.pending)
    return `${translate('editor.pendingChanges')}${doc.pending ? translate('editor.pendingCount', { count: doc.pending }) : ''}`
  return translate('editor.saved')
})
const saveReason = computed(() => {
  if (unavailable.value) return unavailable.value
  if (doc.busy) return translate('editor.processing')
  if (doc.autoSaving) return translate('editor.autoSaving')
  return doc.historyViewPending ? translate('editor.syncingCanvas') : ''
})
// 页头只呈现：显示什么、各入口为什么不能用，都在这里算好交给它。
const heading = reactive({
  title: computed(() => doc.title),
  status,
  pending: computed(() => doc.pending > 0),
  versionPending: computed(() => doc.versionPending),
  backReason: computed(() => (doc.busy || doc.autoSaving ? translate('editor.savingBack') : '')),
  saveReason,
  versionReason: computed(
    () => saveReason.value || (doc.canSave ? '' : translate('editor.savedVersionPermission'))
  ),
  playReason: computed(() => {
    if (unavailable.value) return translate('editor.cannotPlay', { reason: unavailable.value })
    if (doc.busy) return translate('editor.processing')
    return doc.historyPending || doc.historyViewPending ? translate('editor.historyPending') : ''
  }),
  exportReason: computed(() => {
    if (!props.canExport) return translate('editor.exportPermission')
    return doc.busy ? translate('editor.processing') : ''
  }),
  quality: computed(() => {
    if (!props.canQuality) return null
    if (!props.deckVersionId) return { reason: translate('editor.saveVersionFirst') }
    return { reason: unsettled.value ? translate('editor.pendingQualityReview') : '' }
  }),
})
const emptyText = computed(() => {
  if (doc.denied) return translate('editor.accessChanged')
  return doc.canEdit ? translate('editor.readingServer') : translate('editor.noEditPermission')
})

const previewIndex = ref(0)
const slideCount = computed(() => doc.view?.slides.length ?? 0)
const shownIndex = computed(() => (doc.editable ? slideIndex.value : previewIndex.value))
const canvasNote = computed(() => {
  if (doc.view)
    return `${translate('editor.notesPosition')} · ${doc.view.width} × ${doc.view.height}`
  return doc.loading ? translate('editor.reading') : ''
})
// 只读预览的页数会随任务进度变化：正在看的页不在了，就停在最后一页。
watch(slideCount, (count) => {
  previewIndex.value = Math.min(previewIndex.value, Math.max(0, count - 1))
})

// 替换图片须经来源与许可流程：画布只交出目标的稳定身份，由会话页接手。
provide(cloudImageToolsKey, (elementId) => {
  const model = doc.queue?.baseline
  if (!model || !doc.canEdit || canvasLocked.value) return
  // 与保存内核使用相同对象索引，使普通组合中的图片也能交接原图身份。
  const entry = indexElements(model).get(elementId)
  if (entry?.element.kind === 'image')
    emit('imageTools', {
      slideId: entry.page.slideId,
      elementId,
      altText: entry.element.content.altText,
    })
})

function dirty() {
  if (doc.markDirty()) saving.scheduleAutosave()
}
const focusTitle = () => document.getElementById('editor-title')?.focus()
async function open(initial?: WorkspaceSnapshot) {
  if (await doc.load(initial)) sync.start()
}
function reload() {
  // 重试按钮随失败提示一起消失：先把焦点交回标题，键盘用户不会落到页面之外。
  focusTitle()
  void open()
}
async function close() {
  if (await doc.prepareClose()) emit('close')
}

async function requestLogout() {
  if (!(await doc.prepareClose())) return false
  // 普通返回允许本地草稿；登出会删除草稿，所以须先沿原队列确认正文和未知历史请求。
  if (doc.pending || doc.versionPending) await saving.save(doc.versionPending)
  const confirmed = !unsettled.value && !doc.historyViewPending
  if (!confirmed && !doc.error) doc.notice = translate('editor.saveBeforeLogout')
  return confirmed
}

/** 打开编辑器后把焦点交给“保存历史版本”；首次进入要等正文和画布就绪。 */
async function focusSaveVersion() {
  await waitUntil(() => !heading.versionReason || !doc.canSave, 5000)
  if (heading.versionReason) return false
  await nextTick()
  header.value?.focusSaveVersion()
  return true
}
/** 定位到指定页面和对象，不改变正文。等画布挂载或只读预览就绪；读取失败、失去权限或超时都算没找到。 */
async function locate(pageId: string, objectIds: string[]) {
  const readonlyReady = () => !doc.loading && !!doc.view && !doc.editable
  await waitUntil(
    () => !!workbench.value || readonlyReady() || !doc.canEdit || !!doc.loadError,
    5000
  )
  if (!doc.canEdit || doc.loadError) return false
  if (workbench.value) return workbench.value.locate(pageId, objectIds)
  const view = doc.view
  if (!view || !readonlyReady()) return false
  const index = view.slides.findIndex((slide) => slide.id === pageId)
  // 找不到目标页时停留在当前页。
  if (index >= 0) previewIndex.value = index
  return index >= 0
}

watch(unsettled, (value) => emit('unsettled', value), { immediate: true })
watch(
  () => props.serverRevision,
  (value) => {
    // 画布已显示到这个修订时不必再读一遍整稿；自己保存后会话页刷新带来的变化属于这种情况。
    if (value !== undefined && value > doc.shownRevision()) void sync.check()
  }
)
useUnloadGuard(() => doc.unsavedView || !!doc.pending)
// 页面版本或数据环境变化时网络先被关闭：停下自动保存和跟进，等活动的输入和在途的落盘都进了本地草稿。
const stopPreserving = clientRuntime.preserve(async () => {
  saving.cancelAutosave()
  sync.stop()
  await doc.settleInput()
  await doc.settled()
  if (doc.unsavedView) throw new Error(translate('editor.unsavedLocalDraft'))
})
onMounted(async () => {
  await nextTick()
  focusTitle()
  await open(props.initialSnapshot)
})
onBeforeUnmount(() => {
  stopPreserving()
  props.trigger?.focus()
})
defineExpose({ requestClose: doc.prepareClose, requestLogout, locate, focusSaveVersion })
</script>
<style scoped>
.editor-workspace {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: auto auto minmax(0, 1fr) 28px;
  flex: 1;
  min-width: 0;
  min-height: 0;
  height: 100%;
  color: var(--foreground);
  background: var(--editor-stage);
}
.editor-feedback {
  grid-row: 1;
  background: var(--card);
  border-bottom: 1px solid var(--border);
}
.editor-feedback:empty {
  display: none;
}
.editor-feedback .editor-message {
  margin: 6px 16px;
  font-size: 13px;
}
.editor-feedback .editor-message.error {
  padding: 8px 12px;
  border: 1px solid var(--status-danger-border);
  border-radius: 8px;
  background: var(--status-danger-bg);
  color: var(--status-danger-fg);
}
.editor-workspace :deep(.editor-conflict) {
  grid-row: 2;
}
.editor-workspace :deep(.cloud-pptist),
.editor-workspace :deep(.readonly-document) {
  grid-column: 1;
  grid-row: 3;
  min-width: 0;
  min-height: 0;
  height: 100%;
}
.editor-loading,
.editor-empty {
  grid-column: 1;
  grid-row: 3;
  display: grid;
  place-items: center;
  padding: 32px;
  background: var(--secondary);
  color: var(--muted-foreground);
  text-align: center;
}
.editor-empty p {
  max-width: 560px;
}
.editor-empty p:last-child {
  margin-bottom: 0;
}
.editor-statusbar {
  grid-column: 1;
  grid-row: 4;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 16px;
  background: var(--card);
  border-top: 1px solid var(--border);
  color: var(--muted-foreground);
  font-size: var(--text-supporting);
  font-variant-numeric: tabular-nums;
}
.editor-statusbar div {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--foreground);
}
</style>
