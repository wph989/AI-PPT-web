<template>
  <section class="editor-workspace" aria-labelledby="editor-title">
    <Teleport to="#studio-topbar-host" defer>
      <EditorHeader
        ref="header"
        :model="heading"
        :panel-open="panelOpen"
        :stage-view="stageView"
        :slide-count="slideCount"
        :knowledge-count="knowledgeCount"
        :show-template-action="true"
        :template-disabled-reason="templateDisabledReason"
        @back="close"
        @save="saving.save"
        @play="play"
        @toggle-panel="emit('togglePanel')"
        @export="emit('export', $event)"
        @quality-check="emit('qualityCheck', $event)"
        @change-stage="emit('changeStage', $event)"
        @change-template="emit('changeTemplate', $event)"
      />
      <!-- 保存入口在所有视图可用，错误和冲突处理也须始终可见。 -->
      <div class="max-h-[50dvh] overflow-y-auto">
        <div class="editor-feedback">
          <p v-if="doc.error" class="editor-message error" role="alert">{{ doc.error }}</p>
          <p v-if="doc.notice" class="editor-message" role="status">{{ doc.notice }}</p>
        </div>

        <EditorConflictPanel
          v-if="saving.conflict && doc.canEdit"
          :conflict="saving.conflict"
          :busy="doc.busy"
          @discard="saving.discardConflict"
        />
      </div>
    </Teleport>

    <EditorRibbon
      :disabled="canvasLocked || !doc.view || !doc.editable || !doc.canEdit"
      :inspector-open="inspectorOpen"
      @toggle-inspector="toggleInspector"
    />
    <div class="editor-canvas-body flex flex-1 min-w-0 min-h-0 overflow-hidden">
      <div class="flex flex-col flex-1 min-w-0 min-h-0">
        <div v-if="doc.loading" class="editor-loading flex-1" role="status" aria-busy="true">
          {{ translate('editor.loadingDocument') }}
        </div>
        <PptistWorkbench
          v-else-if="doc.view && doc.editable && doc.canEdit"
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
        <div v-else-if="doc.loadError" class="editor-empty flex-1">
          <div class="space-y-3">
            <p role="alert" class="text-sm text-destructive">
              {{ translate('editor.documentReadFailed', { reason: doc.loadError }) }}
            </p>
            <Button variant="outline" size="sm" @click="reload">{{
              translate('editor.retry')
            }}</Button>
          </div>
        </div>
        <div v-else class="editor-empty flex-1">
          <p role="status">{{ emptyText }}</p>
        </div>
      </div>

      <!-- 画布对象上下文属性检查器：选中元素或手动点击「对象属性」时在画布右侧按需滑出，不侵占右侧 AI 助手 -->
      <aside
        v-show="inspectorOpen && doc.view && doc.canEdit"
        class="editor-inspector flex w-[264px] shrink-0 flex-col min-h-0 border-l border-border bg-card"
        :aria-label="translate('editor.objectProperties')"
      >
        <div
          class="flex h-9 shrink-0 items-center justify-between border-b border-border px-3 bg-[var(--surface-panel)]"
        >
          <span class="text-xs font-semibold text-foreground">
            {{ translate('editor.objectProperties') }}
          </span>
          <button
            type="button"
            class="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors cursor-pointer"
            :aria-label="translate('editor.closeInspector')"
            :title="translate('editor.closeInspector')"
            @click="closeInspector"
          >
            <X class="size-3.5" aria-hidden="true" />
          </button>
        </div>
        <div class="editor-inspector-scroll flex-1 min-h-0 overflow-y-auto">
          <div id="editor-object-tools" class="[&>.toolbar]:w-full [&>.toolbar]:border-l-0" />
          <p v-if="!doc.editable" role="status" class="p-4 text-xs text-muted-foreground">
            {{ translate('editor.businessReadonly') }}
          </p>
        </div>
      </aside>
    </div>

    <footer class="editor-statusbar shrink-0">
      <span>{{
        translate('editor.slideCount', {
          current: slideCount ? shownIndex + 1 : 0,
          total: slideCount,
        })
      }}</span>
      <div id="editor-note-tools"></div>
      <div id="editor-zoom-tools"></div>
    </footer>
  </section>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, provide, reactive, ref, watch } from 'vue'
import { translate } from './messages'
import { storeToRefs } from 'pinia'
import { X } from '@lucide/vue'
import type { WorkspaceSnapshot } from '@aippt/protocol/types'
import { indexElements } from '@aippt/protocol/model'
import { useMainStore, useSlidesStore } from '@/store'
import useScreening from '@/hooks/useScreening'
import Button from '@/components/ui/Button.vue'
import PptistWorkbench from '../../PptistWorkbench.vue'
import { clientRuntime } from '../shared/runtime-protocol'
import { useUnloadGuard } from '../shared/unload-guard'
import { waitUntil } from '../shared/wait-until'
import EditorConflictPanel from './EditorConflictPanel.vue'
import EditorHeader, { type StudioStageView } from './EditorHeader.vue'
import EditorReadonlyPreview from './EditorReadonlyPreview.vue'
import EditorRibbon from './EditorRibbon.vue'
import { canvasActiveKey, cloudImageToolsKey } from './pptist-context'
import { useEditorDocument } from './use-editor-document'
import { useEditorSaving } from './use-editor-saving'
import { useEditorSync } from './use-editor-sync'
import { usePageMotion } from './use-page-motion'

const props = defineProps<{
  deckId: string
  trigger: HTMLElement | null
  panelOpen?: boolean
  stageView?: StudioStageView
  knowledgeCount?: number
  templateDisabledReason?: string
  serverRevision?: number
  initialSnapshot?: WorkspaceSnapshot
  readWorkspace: () => Promise<WorkspaceSnapshot>
  canExport?: boolean
  deckVersionId?: string | null
  canQuality?: boolean
}>()
const emit = defineEmits<{
  close: []
  changed: []
  unsettled: [boolean]
  togglePanel: []
  export: [trigger: HTMLElement]
  qualityCheck: [trigger: HTMLElement]
  changeStage: [stage: StudioStageView]
  changeTemplate: [trigger: HTMLElement]
  headerReady: [ready: boolean]
  imageTools: [target: { slideId: string; elementId: string; altText: string }]
}>()

const { slideIndex } = storeToRefs(useSlidesStore())
const { activeElementIdList } = storeToRefs(useMainStore())
const { enterScreening } = useScreening()
const workbench = ref<InstanceType<typeof PptistWorkbench>>(),
  header = ref<InstanceType<typeof EditorHeader>>()

provide(
  canvasActiveKey,
  computed(() => !props.stageView || props.stageView === 'canvas')
)
const inspectorOpen = ref(false)
const inspectorPinned = ref(false)

watch(
  () => activeElementIdList.value.length,
  (count) => {
    if (count > 0) {
      inspectorOpen.value = true
    } else if (!inspectorPinned.value) {
      inspectorOpen.value = false
    }
  }
)

watch(inspectorOpen, () => {
  void nextTick(() => window.dispatchEvent(new Event('resize')))
})

function toggleInspector() {
  if (inspectorOpen.value) {
    inspectorOpen.value = false
    inspectorPinned.value = false
  } else {
    inspectorOpen.value = true
    inspectorPinned.value = activeElementIdList.value.length === 0
  }
}

function closeInspector() {
  inspectorOpen.value = false
  inspectorPinned.value = false
}

function openObjectInspector() {
  inspectorOpen.value = true
  inspectorPinned.value = true
}

const doc = useEditorDocument({
  deckId: props.deckId,
  readWorkspace: props.readWorkspace,
  capture: () => workbench.value?.capture(),
})
const sync = useEditorSync(doc, props.deckId)
const pageMotion = usePageMotion(doc, props.deckId)
const saving = useEditorSaving(doc, sync, () => emit('changed'))

const canvasLocked = computed(() => doc.busy || doc.historyPending || doc.historyViewPending)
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
    if (!slideCount.value) return translate('editor.noSlides')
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

async function play() {
  // 放映组件与画布共用容器，须等 v-show 恢复布局后再进入全屏。
  if (props.stageView !== 'canvas') {
    emit('changeStage', 'canvas')
    await nextTick()
  }
  if (workbench.value && !heading.playReason) enterScreening()
}

watch(slideCount, (count) => {
  previewIndex.value = Math.min(previewIndex.value, Math.max(0, count - 1))
})

provide(cloudImageToolsKey, (elementId) => {
  const model = doc.queue?.baseline
  if (!model || !doc.canEdit || canvasLocked.value) return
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
  focusTitle()
  void open()
}
async function close() {
  if (await doc.prepareClose()) emit('close')
}

async function requestLogout() {
  if (!(await doc.prepareClose())) return false
  if (doc.pending || doc.versionPending) await saving.save(doc.versionPending)
  const confirmed = !unsettled.value && !doc.historyViewPending
  if (!confirmed && !doc.error) doc.notice = translate('editor.saveBeforeLogout')
  return confirmed
}

async function focusSaveVersion() {
  await waitUntil(() => !heading.versionReason || !doc.canSave, 5000)
  if (heading.versionReason) return false
  await nextTick()
  header.value?.focusSaveVersion()
  return true
}

async function locate(pageId: string, objectIds: string[]) {
  const readonlyReady = () => !doc.loading && !!doc.view && !doc.editable
  await waitUntil(
    () => !!workbench.value || readonlyReady() || !doc.canEdit || !!doc.loadError,
    5000
  )
  if (!doc.canEdit || doc.loadError) return false
  if (workbench.value) {
    if (objectIds.length) openObjectInspector()
    return workbench.value.locate(pageId, objectIds)
  }
  const view = doc.view
  if (!view || !readonlyReady()) return false
  const index = view.slides.findIndex((slide) => slide.id === pageId)
  if (index >= 0) previewIndex.value = index
  return index >= 0
}

watch(unsettled, (value) => emit('unsettled', value), { immediate: true })
watch(
  () => props.serverRevision,
  (value) => {
    if (value !== undefined && value > doc.shownRevision()) void sync.check()
  }
)
useUnloadGuard(() => doc.unsavedView || !!doc.pending)

const stopPreserving = clientRuntime.preserve(async () => {
  saving.cancelAutosave()
  sync.stop()
  await doc.settleInput()
  await doc.settled()
  if (doc.unsavedView) throw new Error(translate('editor.unsavedLocalDraft'))
})

onMounted(async () => {
  emit('headerReady', true)
  await nextTick()
  // 画布异步加载期间用户可能已在助手输入或操作大纲，只在页面尚无焦点时接管。
  if (document.activeElement === document.body) focusTitle()
  await open(props.initialSnapshot)
})
onBeforeUnmount(() => {
  emit('headerReady', false)
  stopPreserving()
  props.trigger?.focus()
})
defineExpose({
  requestClose: doc.prepareClose,
  requestLogout,
  locate,
  focusSaveVersion,
  openObjectInspector,
})
</script>
<style scoped>
.editor-workspace {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  min-height: 0;
  height: 100%;
  color: var(--foreground);
  background: var(--editor-stage);
}
.editor-feedback {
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
.editor-workspace :deep(.cloud-pptist),
.editor-workspace :deep(.readonly-document) {
  flex: 1;
  min-width: 0;
  min-height: 0;
  height: 100%;
}
.editor-loading,
.editor-empty {
  display: grid;
  place-items: center;
  padding: 32px;
  background: var(--editor-stage);
  color: var(--muted-foreground);
  text-align: center;
}
.editor-empty p {
  max-width: 560px;
}
.editor-empty p:last-child {
  margin-bottom: 0;
}
.editor-inspector-scroll :deep([aria-disabled='true']) {
  opacity: 0.45;
  cursor: not-allowed;
}
.editor-statusbar {
  height: 28px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 14px;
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
