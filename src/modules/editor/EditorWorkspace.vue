<template>
  <component
    :is="embedded ? 'section' : 'dialog'"
    ref="dialog"
    :class="['editor-workspace', { embedded }]"
    aria-labelledby="editor-title"
    @cancel.prevent="close"
    @keydown.esc="closeFromHeading"
  >
    <header class="editor-heading">
      <button
        v-if="embedded"
        class="editor-brand"
        :disabled="busy || autoSaving"
        aria-label="返回文稿列表"
        @click="close"
      >
        <svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M19 12H5m5-5-5 5 5 5" /></svg
        ><strong>页序</strong>
      </button>
      <div>
        <h2 id="editor-title" ref="heading" :title="title" tabindex="-1">
          {{ title || '文稿编辑' }}
        </h2>
        <p role="status">{{ status }}</p>
      </div>
      <div class="editor-actions">
        <div class="row-actions" role="group" aria-label="文稿保存">
          <button
            class="primary"
            :disabled="busy || autoSaving || historyViewPending || !queue || !canEdit || !editable"
            @click="save(false)"
          >
            {{ pending ? '核对并继续保存' : '保存正文' }}
          </button>
          <button
            ref="saveVersionButton"
            :disabled="busy || autoSaving || historyViewPending || !queue || !canSave || !editable"
            @click="save(true)"
          >
            {{ versionPending ? '核对原历史保存' : '保存历史版本' }}
          </button>
        </div>
        <div class="row-actions" role="group" aria-label="演示与工具">
          <button v-if="embedded" :disabled="busy || !view" @click="enterScreening">播放</button>
          <button
            v-if="embedded"
            id="editor-assistant-trigger"
            aria-label="✧ AI 助手"
            :aria-pressed="panelOpen && activePanel === 'AI助手'"
            @click="emit('panel', 'AI助手')"
          >
            <svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z" /></svg
            >AI 助手
          </button>
          <button
            v-if="embedded"
            :aria-pressed="panelOpen && activePanel === '资料'"
            @click="emit('panel', '资料')"
          >
            资料
          </button>
          <button
            v-if="embedded"
            :disabled="busy || !canExport"
            :title="canExport ? '选择已保存版本，生成或下载 PPTX' : '需要文稿与导出历史读取权限'"
            @click="emit('export', $event.currentTarget as HTMLElement)"
          >
            导出 PPTX
          </button>
          <button
            v-if="embedded && canQuality"
            :disabled="busy || !canQuality || !deckVersionId"
            :title="qualityCheckTitle"
            @click="emit('qualityCheck', $event.currentTarget as HTMLElement)"
          >
            内容检查
          </button>
          <button v-if="!embedded" :disabled="busy" @click="close">返回会话</button>
        </div>
      </div>
    </header>
    <EditorRibbon
      v-if="embedded"
      :disabled="busy || historyPending || historyViewPending || !view || !editable || !canEdit"
      @panel="emit('panel', $event)"
    />
    <div class="editor-feedback" :class="{ 'embedded-feedback': embedded }">
      <p v-if="error" class="editor-message error" role="alert">{{ error }}</p>
      <p v-if="notice" class="editor-message" role="status">{{ notice }}</p>
    </div>
    <div v-if="loading" class="editor-loading" role="status" aria-busy="true">
      正在读取正文与本地草稿…
    </div>
    <EditorConflictPanel
      v-if="conflict && canEdit"
      :conflict="conflict"
      :busy="busy"
      @discard="discardConflict"
    />
    <PptistWorkbench
      v-if="view && editable && canEdit"
      :key="viewEpoch"
      ref="workbench"
      :document="view"
      :disabled="busy || historyPending || historyViewPending"
      :toolbar-target="embedded ? '#editor-object-tools' : undefined"
      :ribbon-target="embedded ? '#editor-ribbon-tools' : undefined"
      :initial-slide-id="initialSlideId"
      @changed="changed"
      @dirty="markDirty"
      @save="save(false)"
      @unsupported="(message) => (notice = message)"
    />
    <section v-else-if="view && canEdit" class="readonly-document" aria-label="只读文稿预览">
      <nav aria-label="只读页面导航">
        <button
          v-for="(slide, index) in view.slides"
          :key="slide.id"
          :aria-pressed="previewIndex === index"
          @click="previewIndex = index"
        >
          第 {{ index + 1 }} 页
        </button>
      </nav>
      <div class="readonly-page">
        <p role="status">生成、暂停或恢复期间正文只读，仍可在右侧继续对话。</p>
        <ProposalPreviewSlide
          v-if="view.slides[previewIndex]"
          :slide="view.slides[previewIndex]"
          :width="view.width"
          :height="view.height"
        />
        <p v-else>正文尚无页面，已保存页面会随任务进度更新。</p>
      </div>
    </section>
    <p v-else-if="!loading" class="editor-message editor-empty">
      {{
        denied
          ? '当前已无此文稿的访问权限，请返回会话重新核对。'
          : editable
            ? '当前没有文稿编辑权限，正文未改动。'
            : '生成、暂停或恢复期间正文只读，请返回会话查看页面和控制任务。'
      }}
    </p>
    <footer v-if="embedded" class="editor-statusbar">
      <span
        >幻灯片 {{ (editable ? slideIndex : previewIndex) + 1 }} / {{ view?.slides.length ?? 0 }} ·
        {{ status }}</span
      >
      <span>备注在画布下方 · {{ view ? `${view.width} × ${view.height}` : '正在读取' }}</span>
      <div id="editor-zoom-tools"></div>
    </footer>
  </component>
</template>
<script setup lang="ts">
import { clientRuntime, eventSourceUrl } from '../shared/runtime-protocol'

import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  provide,
  ref,
  shallowRef,
  watch,
} from 'vue'
import type { DocumentModel, WorkspaceSnapshot } from '@aippt/protocol/types'
import { diffDocumentModels } from '@aippt/protocol/diff'
import { applyDocumentChanges } from '@aippt/protocol/operations'
import { indexElements } from '@aippt/protocol/model'
import { api, ApiError } from '../shared/api'
import { useSession } from '../identity/session'
import PptistWorkbench from '../../PptistWorkbench.vue'
import ProposalPreviewSlide from '../authoring/ProposalPreviewSlide.vue'
import EditorRibbon from './EditorRibbon.vue'
import EditorConflictPanel from './EditorConflictPanel.vue'
import { storeToRefs } from 'pinia'
import { useSlidesStore, useSnapshotStore } from '@/store'
import {
  cloudHistoryKey,
  cloudBrandProtectionKey,
  cloudLinkedConnectorKey,
  cloudImageToolsKey,
} from './pptist-context'
import useScreening from '@/hooks/useScreening'
import {
  fromPptistDocument,
  toPptistDocument,
  createPptistIdentityMap,
  type PptistDocument,
} from './pptist-adapter'
import {
  DocumentSaveQueue,
  createEditorRecovery,
  editorTransport,
  type EditorConflict,
} from './save-queue'
import { editorRecoveryStore, readEditorRecovery, removeEditorRecovery } from './editor-recovery'
import { loadEditorImages } from './image-resources'
import { loadDocumentFonts } from './font-resources'
const props = defineProps<{
  deckId: string
  trigger: HTMLElement | null
  /** 嵌入会话工作区时沿用同一套保存与恢复逻辑，不再另起遮罩层。 */
  embedded?: boolean
  panelOpen?: boolean
  activePanel?: 'AI助手' | '对象' | '资料'
  serverRevision?: number
  /** 仅消费本次入口已授权的快照，避免正文启动时重复请求；后续仍按SSE核对。 */
  initialSnapshot?: WorkspaceSnapshot
  canExport?: boolean
  deckVersionId?: string | null
  canQuality?: boolean
}>()
const emit = defineEmits<{
  close: []
  changed: []
  unsettled: [boolean]
  panel: [name: 'AI助手' | '对象' | '资料']
  export: [trigger: HTMLElement]
  qualityCheck: [trigger: HTMLElement]
  imageTools: [target: { slideId: string; elementId: string; altText: string }]
}>()
const { slideIndex } = storeToRefs(useSlidesStore())
const { enterScreening } = useScreening()
const session = useSession(),
  ownerId = session.me!.user.id
const dialog = ref<HTMLElement>(),
  heading = ref<HTMLElement>(),
  workbench = ref<InstanceType<typeof PptistWorkbench>>()
const title = ref(''),
  error = ref(''),
  notice = ref(''),
  loading = ref(true),
  busy = ref(false),
  editable = ref(false),
  denied = ref(false)
const queue = shallowRef<DocumentSaveQueue | null>(null),
  view = shallowRef<PptistDocument | null>(null)
const viewEpoch = ref(0),
  previewIndex = ref(0)
const initialSlideId = ref<string>()
const serverHistory = shallowRef<WorkspaceSnapshot['operationHistory']>()
const nativeHistory = useSnapshotStore()
const conflict = shallowRef<EditorConflict | null>(null)
const pending = ref(0),
  versionPending = ref(false),
  unsavedView = ref(false),
  autoSaving = ref(false),
  historyViewPending = ref(false),
  saveFailed = ref(false),
  revision = ref<number | null>(null)
const canEdit = computed(
  () =>
    !denied.value &&
    session.me?.user.id === ownerId &&
    ['deck.read', 'deck.edit'].every((action) => session.me!.personalActions.includes(action))
)
const canSave = computed(() => canEdit.value && !!session.me?.personalActions.includes('deck.save'))
const historyPending = computed(
  () => pending.value > 0 && !!queue.value?.snapshot.edits[0]?.command.undoRelation
)
const localHistory = computed(
  () => !serverHistory.value || unsavedView.value || (!!pending.value && !historyPending.value)
)
const canUndo = computed(
  () =>
    !busy.value &&
    !autoSaving.value &&
    !historyViewPending.value &&
    editable.value &&
    canEdit.value &&
    !historyPending.value &&
    (localHistory.value ? nativeHistory.canUndo : !!serverHistory.value?.undo)
)
const canRedo = computed(
  () =>
    !busy.value &&
    !autoSaving.value &&
    !historyViewPending.value &&
    editable.value &&
    canEdit.value &&
    !historyPending.value &&
    (localHistory.value ? nativeHistory.canRedo : !!serverHistory.value?.redo)
)
provide(cloudHistoryKey, {
  canUndo,
  canRedo,
  undo: () => {
    void applyHistory('undo')
  },
  redo: () => {
    void applyHistory('redo')
  },
})
provide(
  cloudBrandProtectionKey,
  computed(() => {
    // 队列是隔离的非响应式对象，确认修订变化时重新读取，避免沿用已失效的保护资格。
    void revision.value
    return new Set(
      queue.value?.snapshot.baseline.pages.flatMap((page) =>
        page.elements
          .filter((element) => element.protection.brandPolicyRef)
          .map((element) => element.elementId)
      ) ?? []
    )
  })
)
provide(
  cloudLinkedConnectorKey,
  computed(() => {
    void revision.value
    return new Set(
      queue.value?.snapshot.baseline.pages.flatMap((page) =>
        page.elements
          .filter(
            (element) =>
              element.kind === 'connector' &&
              [element.content.start, element.content.end].some(
                (endpoint) => endpoint.kind === 'elementAnchor'
              )
          )
          .map((element) => element.elementId)
      ) ?? []
    )
  })
)
const canQuality = computed(() => props.canQuality !== false)
provide(cloudImageToolsKey, (elementId) => {
  if (!canEdit.value || busy.value || historyPending.value || historyViewPending.value) return
  const model = queue.value?.snapshot.baseline
  // 与保存内核使用相同对象索引，使普通组合中的图片也能交接原图身份。
  const entry = model && indexElements(model).get(elementId)
  if (entry?.element.kind === 'image')
    emit('imageTools', {
      slideId: entry.page.slideId,
      elementId,
      altText: entry.element.content.altText,
    })
})
const qualityCheckTitle = computed(() =>
  !props.deckVersionId
    ? '请先保存历史版本'
    : !canQuality.value
      ? '当前账号没有内容检查权限，或正文尚有未确认编辑'
      : '检查当前已保存版本的叙事、术语、证据与全稿一致性'
)
const status = computed(() =>
  loading.value
    ? '正在恢复…'
    : historyViewPending.value
      ? '正在同步历史操作后的画布…'
      : autoSaving.value
        ? '保存中…'
        : saveFailed.value
          ? '保存失败 · 本地草稿已保留'
          : unsavedView.value || pending.value
            ? `尚有未保存编辑${pending.value ? ` · ${pending.value} 笔待确认` : ''}`
            : `已保存 · 正文修订 ${revision.value ?? '待确认'}`
)
watch(
  () =>
    busy.value || autoSaving.value || unsavedView.value || !!pending.value || versionPending.value,
  (value) => emit('unsettled', value),
  { immediate: true }
)
let active = true,
  localWork: Promise<unknown> = Promise.resolve(),
  poll: ReturnType<typeof setTimeout> | undefined
let stream: EventSource | undefined,
  controlChecking = false
let autosaveIdle: ReturnType<typeof setTimeout> | undefined,
  autosaveDeadline: ReturnType<typeof setTimeout> | undefined
function clearAutosave() {
  clearTimeout(autosaveIdle)
  clearTimeout(autosaveDeadline)
  autosaveIdle = undefined
  autosaveDeadline = undefined
}
function markDirty() {
  if (historyViewPending.value) return
  unsavedView.value = true
  if (!eligible() || !editable.value || saveFailed.value) return
  // 合并短时间连续编辑，但持续输入仍在10秒内提交已落盘意图；自动保存不抢焦点。
  clearTimeout(autosaveIdle)
  autosaveIdle = setTimeout(autosave, 3000)
  autosaveDeadline ??= setTimeout(autosave, 10000)
}
async function autosave() {
  clearAutosave()
  if (
    !eligible() ||
    !editable.value ||
    !queue.value ||
    saveFailed.value ||
    historyPending.value ||
    historyViewPending.value
  )
    return
  if (busy.value || loading.value || controlChecking || autoSaving.value) {
    autosaveIdle = setTimeout(autosave, 500)
    return
  }
  autoSaving.value = true
  const saving = queue.value
  try {
    await changed()
    if (unsavedView.value)
      throw new Error(error.value || '当前编辑尚未完成安全映射，请保留本地视图。')
    if (!saving.snapshot.edits.length) return
    await saving.flush()
    if (!eligible()) return
    syncState()
    conflict.value = null
    error.value = ''
    notice.value = ''
    emit('changed')
  } catch (failure) {
    if (!(await authorizationFailed(failure)) && eligible()) {
      syncState()
      saveFailed.value = true
      conflict.value = saving.conflict
      error.value = failure instanceof Error ? failure.message : '自动保存失败，请核对原保存请求。'
    }
  } finally {
    if (active) autoSaving.value = false
  }
  await checkControl()
}
let viewBasis: DocumentModel | null = null
let viewProjection: PptistDocument | undefined
const identities = createPptistIdentityMap()
const imageUrls = new Set<string>()
const fontReleases = new Set<() => void>()
function clearImages() {
  for (const url of imageUrls) URL.revokeObjectURL(url)
  imageUrls.clear()
  for (const release of fontReleases) release()
  fontReleases.clear()
}
const eligible = () => active && canEdit.value
async function authorizationFailed(failure: unknown): Promise<boolean> {
  if (!(failure instanceof ApiError) || ![401, 403].includes(failure.status)) return false
  // 不能将撤权当网络离线继续显示私密正文；先失效资格，迟到落盘事务随之回滚。
  denied.value = true
  clearAutosave()
  clearTimeout(poll)
  stream?.close()
  editable.value = false
  view.value = null
  clearImages()
  viewBasis = null
  viewProjection = undefined
  queue.value = null
  title.value = ''
  pending.value = 0
  revision.value = null
  unsavedView.value = false
  notice.value = ''
  error.value = failure.message
  conflict.value = null
  serverHistory.value = undefined
  await removeEditorRecovery(ownerId, props.deckId).catch(() => {
    error.value += '；本地缓存清理失败，请清除本站浏览器数据。'
  })
  return true
}
function syncState() {
  if (!queue.value) return
  const state = queue.value.snapshot
  pending.value = state.edits.length
  versionPending.value = !!state.saveRequest
  revision.value = state.baseline.contentRevision
  if (queue.value.history) serverHistory.value = queue.value.history
}
async function applyHistory(kind: 'undo' | 'redo') {
  if (!(kind === 'undo' ? canUndo.value : canRedo.value) || !queue.value) return
  ;(document.activeElement as HTMLElement | null)?.blur()
  await nextTick()
  await changed()
  if (!eligible() || busy.value || !editable.value) return
  if (localHistory.value) {
    // 尚未确认的本地动作仍使用PPTist历史；同步新后台正文时已重建栈，不能混入旧后台结果。
    if (kind === 'undo') await nativeHistory.unDo()
    else await nativeHistory.reDo()
    await nextTick()
    await changed()
    return
  }
  const operationId = serverHistory.value?.[kind]
  if (!operationId) return
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    await localWork
    await queue.value.enqueueHistory(kind, operationId)
    syncState()
    const model = await queue.value.flush()
    if (!eligible()) return
    syncState()
    // 历史回执会改变对象修订，必须在重新显示权威画布后才允许下一次编辑。
    historyViewPending.value = true
    await replaceCleanView(model, () => eligible() && !pending.value && !unsavedView.value)
    notice.value = kind === 'undo' ? '已撤销原操作，范围外内容保持。' : '已重做原操作。'
    emit('changed')
  } catch (failure) {
    if (!(await authorizationFailed(failure)) && eligible()) {
      syncState()
      error.value =
        failure instanceof Error ? failure.message : '操作结果尚未确认，请核对原保存请求。'
    }
  } finally {
    if (active) busy.value = false
  }
  await checkControl()
}
async function changed() {
  if (historyViewPending.value) return
  const captured = workbench.value?.capture()
  if (!captured || !queue.value || !eligible() || !editable.value) return
  unsavedView.value = true
  const saving = queue.value
  const task = localWork.then(async () => {
    if (!eligible()) return
    if (!viewBasis) return
    const normalized = fromPptistDocument(viewBasis, captured, identities, viewProjection)
    const delta = diffDocumentModels(viewBasis, normalized, {
      completeSlideIds: viewBasis.slideOrder,
    })
    if (delta.changes.length) {
      // 回执读取可能包含其他窗口的无关手改；只将可见编辑意图合并到最新投影，不能用旧整稿反向覆盖。
      await saving.enqueueChanges(delta)
      viewBasis = applyDocumentChanges(viewBasis, delta.basis, delta.changes).model
    }
    viewProjection = captured
    if (!eligible()) return
    unsavedView.value = false
    syncState()
  })
  localWork = task.catch((failure) => {
    if (eligible()) error.value = failure instanceof Error ? failure.message : '本地草稿保存失败'
  })
  await localWork
}
async function save(history: boolean) {
  if (
    busy.value ||
    autoSaving.value ||
    historyViewPending.value ||
    !queue.value ||
    !eligible() ||
    !editable.value ||
    (history && !canSave.value)
  )
    return
  clearAutosave()
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    // 结束富文本动作后捕获完整视图；手工保存与自动落盘只共用一个队列，不重复提交。
    const focused = document.activeElement as HTMLElement | null
    focused?.blur()
    await nextTick()
    await changed()
    if (unsavedView.value) throw new Error('当前编辑尚未完成安全映射，请保留本地视图。')
    const recoveringHistory = historyPending.value
    let confirmedModel: DocumentModel
    if (history) {
      const version = await queue.value.saveVersion()
      if (!eligible()) return
      confirmedModel = version.snapshot.model
      notice.value = `已保存完整历史版本，内容修订 ${version.contentRevision}。`
    } else {
      confirmedModel = await queue.value.flush()
      if (!eligible()) return
      notice.value = '正文已由服务器确认。'
    }
    syncState()
    if (recoveringHistory) {
      // 丢回执后从保存入口恢复历史动作，也必须完成权威画布同步再交还编辑资格。
      historyViewPending.value = true
      await replaceCleanView(
        confirmedModel,
        () => eligible() && !pending.value && !unsavedView.value
      )
    }
    saveFailed.value = false
    conflict.value = null
    emit('changed')
  } catch (failure) {
    if (!(await authorizationFailed(failure)) && eligible()) {
      syncState()
      saveFailed.value = true
      conflict.value = queue.value?.conflict ?? null
      error.value = failure instanceof Error ? failure.message : '保存结果尚未确认，请核对原请求。'
    }
  } finally {
    if (active) busy.value = false
  }
  await checkControl()
}
async function discardConflict(comparedLocal: DocumentModel) {
  if (!queue.value || !conflict.value || busy.value || !eligible()) return
  busy.value = true
  error.value = ''
  try {
    await localWork
    // 比较后又发生的输入须重新比较；队列只允许放弃明确未发送或已拒绝的操作。
    if (unsavedView.value) throw new Error('草稿已变化，请重新保存并比较冲突内容。')
    await queue.value.discardConflict(comparedLocal)
    if (!eligible()) return
    conflict.value = null
    saveFailed.value = false
    view.value = null
    viewBasis = null
    viewProjection = undefined
    syncState()
    notice.value = '本地未保存修改已放弃，正在读取服务器内容。'
  } catch (failure) {
    if (!(await authorizationFailed(failure)) && eligible())
      error.value = failure instanceof Error ? failure.message : '冲突恢复失败，原草稿已保留。'
  } finally {
    if (active) busy.value = false
  }
  await nextTick()
  if (eligible() && !conflict.value) await checkControl()
}
async function checkControl() {
  if (!eligible() || loading.value || busy.value || autoSaving.value || controlChecking) return
  controlChecking = true
  clearTimeout(poll)
  try {
    const snapshot = (
      await api.request<WorkspaceSnapshot>(`/decks/${props.deckId}/workspace`, {
        schema: 'WorkspaceSnapshot',
      })
    ).data
    if (!eligible()) return
    if (snapshot.deck.ownerId !== ownerId || snapshot.deck.id !== props.deckId)
      throw new Error('文稿归属发生变化')
    // 读取途中可能完成一次本地保存，旧快照不能把已确认的新修订回退。
    if (snapshot.documentModel.contentRevision < (revision.value ?? 0)) return
    serverHistory.value = snapshot.operationHistory
    if (snapshot.writeControl.mode !== 'editable' && editable.value) {
      const focused = document.activeElement as HTMLElement | null
      focused?.blur()
      await nextTick()
      await changed()
      editable.value = false
      notice.value = '服务器已将正文设为只读，本地未确认编辑保留为草稿。'
    }
    await changed()
    await localWork
    const clean = () =>
      eligible() &&
      !busy.value &&
      !autoSaving.value &&
      !pending.value &&
      !versionPending.value &&
      !unsavedView.value
    // 保存回执可能已合并其他窗口的修改；队列修订已更新不代表画布已显示这些内容。
    const differs = snapshot.documentModel.contentRevision !== viewBasis?.contentRevision
    if (clean() && (differs || (!editable.value && snapshot.writeControl.mode === 'editable'))) {
      await replaceCleanView(snapshot.documentModel, clean)
    }
    if (clean()) editable.value = snapshot.writeControl.mode === 'editable'
  } catch (failure) {
    if (!(await authorizationFailed(failure)) && eligible())
      error.value =
        failure instanceof Error ? failure.message : '正文状态核对失败，本地草稿已保留。'
  } finally {
    controlChecking = false
    if (eligible()) poll = setTimeout(checkControl, 5000)
  }
}
async function replaceCleanView(model: DocumentModel, valid: () => boolean) {
  const nextFontReleases: (() => void)[] = [],
    nextImages: string[] = []
  try {
    // 仅承接无未确认编辑的权威结果；历史同步和外部采用共用资源生命周期及当前页恢复。
    await loadDocumentFonts(model, valid, (release) => nextFontReleases.push(release))
    const images = await loadEditorImages(model, valid, (url) => nextImages.push(url))
    await changed()
    if (!valid() || model.contentRevision < (revision.value ?? 0)) return
    const nextView = toPptistDocument(model, images)
    const selectedId = useSlidesStore().currentSlide?.id
    initialSlideId.value = nextView.slides.some((slide) => slide.id === selectedId)
      ? selectedId
      : nextView.slides[Math.min(slideIndex.value, Math.max(0, nextView.slides.length - 1))]?.id
    clearImages()
    nextFontReleases.splice(0).forEach((release) => fontReleases.add(release))
    nextImages.splice(0).forEach((url) => imageUrls.add(url))
    queue.value = new DocumentSaveQueue(
      createEditorRecovery(ownerId, model),
      editorRecoveryStore(ownerId, props.deckId, eligible),
      editorTransport(props.deckId),
      eligible
    )
    viewBasis = model
    viewProjection = nextView
    view.value = nextView
    viewEpoch.value++
    previewIndex.value = Math.min(previewIndex.value, Math.max(0, nextView.slides.length - 1))
    syncState()
    await nextTick()
    historyViewPending.value = false
  } finally {
    nextFontReleases.forEach((release) => release())
    nextImages.forEach((url) => URL.revokeObjectURL(url))
  }
}
watch(
  () => props.serverRevision,
  () => {
    void checkControl()
  }
)
async function prepareClose() {
  if (busy.value || autoSaving.value) return false
  // Esc关闭同样可能发生在富文本输入中，先触发PPTist的失焦冲刷再落本地草稿。
  ;(document.activeElement as HTMLElement | null)?.blur()
  await nextTick()
  await changed()
  // 不能安全映射的活动视图尚未进入离线草稿，关闭会丢失；先留在编辑器明确处理。
  if (unsavedView.value) {
    // 落盘失败的具体原因比映射提示更有用，返回保护不能覆盖存储错误的恢复说明。
    error.value ||= '当前编辑尚未保存为本地草稿，请先撤销不支持的动作后返回。'
    return false
  }
  return true
}
const removeProtocolPreserver = clientRuntime.preserve(async () => {
  clearAutosave()
  clearTimeout(poll)
  stream?.close()
  // 网络门禁先关闭，编辑资格保留到活动富文本和原保存队列完成本地落盘。
  ;(document.activeElement as HTMLElement | null)?.blur()
  await nextTick()
  await changed()
  await localWork
  if (unsavedView.value) throw new Error('当前编辑尚未保存为本地草稿')
})
async function close() {
  if (!(await prepareClose())) return false
  if (!props.embedded) (dialog.value as HTMLDialogElement | undefined)?.close()
  emit('close')
  return true
}
function closeFromHeading(event: KeyboardEvent) {
  // 嵌入区没有 dialog 的 cancel 事件；只在标题获焦时退出，保留原生画布 Esc 取消选择的含义。
  if (props.embedded && event.target === heading.value) {
    event.preventDefault()
    void close()
  }
}
function unloading(event: BeforeUnloadEvent) {
  if (unsavedView.value || pending.value) {
    event.preventDefault()
    event.returnValue = ''
  }
}
onMounted(async () => {
  await nextTick()
  if (!props.embedded) (dialog.value as HTMLDialogElement | undefined)?.showModal()
  heading.value?.focus()
  window.addEventListener('beforeunload', unloading)
  try {
    const snapshot =
      props.initialSnapshot ??
      (
        await api.request<WorkspaceSnapshot>(`/decks/${props.deckId}/workspace`, {
          schema: 'WorkspaceSnapshot',
        })
      ).data
    if (!eligible()) return
    if (snapshot.deck.id !== props.deckId || snapshot.deck.ownerId !== ownerId)
      throw new Error('文稿归属不一致')
    title.value = snapshot.deck.title
    serverHistory.value = snapshot.operationHistory
    editable.value = snapshot.writeControl.mode === 'editable'
    const recovery = await readEditorRecovery(ownerId, props.deckId)
    if (!eligible()) return
    const initial =
      recovery?.edits.length || recovery?.saveRequest
        ? recovery
        : createEditorRecovery(ownerId, snapshot.documentModel)
    queue.value = new DocumentSaveQueue(
      initial,
      editorRecoveryStore(ownerId, props.deckId, eligible),
      editorTransport(props.deckId),
      eligible
    )
    viewBasis = initial.projected
    // 字体与图片没有先后依赖；两组都收束后再处理失败，确保迟到资源也能完整释放。
    const resources = await Promise.allSettled([
      loadDocumentFonts(initial.projected, eligible, (release) => fontReleases.add(release)),
      loadEditorImages(initial.projected, eligible, (url) => imageUrls.add(url)),
    ])
    if (resources[0].status === 'rejected') throw resources[0].reason
    if (resources[1].status === 'rejected') throw resources[1].reason
    const images = resources[1].value
    if (!eligible()) return
    view.value = toPptistDocument(initial.projected, images)
    viewProjection = view.value
    syncState()
    if (initial.edits.length) notice.value = '已恢复未确认编辑，保存时先核对原回执。'
    // SSE只通知；订阅、reset和重连都重新读取权威快照，断线仍保留周期核对。
    stream = new EventSource(eventSourceUrl(`/api/v1/decks/${props.deckId}/events`))
    stream.addEventListener('resource.changed', checkControl)
    stream.addEventListener('stream.reset', checkControl)
    stream.addEventListener('open', checkControl)
    stream.addEventListener('error', checkControl)
    poll = setTimeout(checkControl, 5000)
  } catch (failure) {
    if (!(await authorizationFailed(failure)) && active) {
      clearImages()
      error.value = failure instanceof Error ? failure.message : '文稿编辑恢复失败'
    }
  } finally {
    if (active) loading.value = false
  }
})
onBeforeUnmount(() => {
  removeProtocolPreserver()
  active = false
  clearAutosave()
  clearTimeout(poll)
  stream?.close()
  clearImages()
  window.removeEventListener('beforeunload', unloading)
  if (!props.embedded) (dialog.value as HTMLDialogElement | undefined)?.close()
  props.trigger?.focus()
})
const saveVersionButton = ref<HTMLButtonElement>()
async function focusSaveVersion() {
  // 首次进入需等待正文与异步画布就绪，避免把焦点交给仍禁用的保存按钮。
  for (let attempt = 0; attempt < 100 && active && canSave.value; attempt++) {
    if (saveVersionButton.value && !saveVersionButton.value.disabled) {
      saveVersionButton.value.focus()
      return true
    }
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  return false
}
async function locate(pageId: string, objectIds: string[]) {
  // 等待工作区授权读取及原生画布挂载后定位，不改变正文或创建保存操作。
  for (let attempt = 0; attempt < 100 && active && canEdit.value; attempt++) {
    if (workbench.value) return workbench.value.locate(pageId, objectIds)
    if (!loading.value && view.value && !editable.value) {
      previewIndex.value = view.value.slides.findIndex((slide) => slide.id === pageId)
      return previewIndex.value >= 0
    }
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  return false
}
defineExpose({ requestClose: prepareClose, locate, focusSaveVersion })
</script>
<style scoped>
.editor-workspace {
  display: flex;
  flex-direction: column;
  width: calc(100vw - 40px);
  height: calc(100vh - 40px);
  max-width: none;
  max-height: none;
  padding: 0;
  border: 1px solid #dbe3f1;
  border-radius: 12px;
  color: #172949;
  overflow: auto;
}
.editor-workspace.embedded {
  /* 与会话共享三行网格，使标题和功能区横跨画布及唯一右侧面板。 */
  display: contents;
}
.editor-workspace.embedded .editor-heading {
  grid-column: 1 / -1;
  grid-row: 1;
  min-height: 64px;
  padding: 10px 20px;
  background: #fff;
  gap: 18px;
}
.editor-heading > div:first-of-type {
  min-width: 0;
  flex: 1;
}
.editor-heading h2 {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.editor-brand {
  border: 0;
  background: transparent;
  font-size: 18px;
  white-space: nowrap;
}
.embedded-feedback {
  position: absolute;
  z-index: 3;
  top: 202px;
  left: 190px;
  max-width: calc(100% - 550px);
  background: #fff;
  box-shadow: 0 3px 12px #17294918;
}
.embedded-feedback:empty {
  display: none;
}
.editor-workspace.embedded :deep(.cloud-pptist),
.editor-workspace.embedded .readonly-document {
  grid-row: 3;
  grid-column: 1;
  min-width: 0;
  height: 100%;
}
.editor-workspace.embedded .editor-empty {
  grid-column: 1;
  grid-row: 3;
}
.editor-loading {
  display: grid;
  place-items: center;
  flex: 1;
  padding: 32px;
  background: #edf0f6;
  color: #52647d;
}
.editor-workspace.embedded .editor-loading {
  grid-column: 1;
  grid-row: 3;
}
.editor-statusbar {
  grid-column: 1 / -1;
  grid-row: 4;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 18px;
  background: #fff;
  border-top: 1px solid #dbe3f1;
  font-size: 13px;
}
.editor-statusbar div {
  display: flex;
  align-items: center;
  gap: 12px;
}
.editor-statusbar button {
  min-height: 24px;
  padding: 0 6px;
  border: 0;
  background: transparent;
  font-size: 13px;
}
.editor-workspace.embedded .editor-heading h2 {
  font-size: 18px;
}
.editor-workspace.embedded .editor-heading p {
  font-size: 13px;
}
.editor-actions {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 16px;
}
.editor-actions > .row-actions + .row-actions {
  /* 区分保存与演示工具，让高频正文保存更容易定位。 */
  border-left: 1px solid #dbe3f1;
  padding-left: 16px;
}
.editor-actions .row-actions {
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}
.editor-workspace.embedded .editor-message {
  margin: 8px 18px;
  font-size: 13px;
}
.readonly-document {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 178px minmax(0, 1fr);
  overflow-y: auto;
  background: #f4f6fb;
}
.readonly-document nav {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 18px;
  background: #fff;
  border-right: 1px solid #dbe3f1;
}
.readonly-page {
  min-width: 0;
  padding: 32px;
}
.editor-workspace::backdrop {
  background: #17294966;
}
.editor-heading {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  min-height: 90px;
  padding: 16px 24px;
  border-bottom: 1px solid #dbe3f1;
}
.editor-heading h2 {
  margin: 0;
  font-size: 21px;
}
.editor-heading p {
  margin: 0;
  font-size: 15px;
  color: #52647d;
}
.editor-message {
  flex-shrink: 0;
  margin: 12px 24px;
}
.editor-workspace :deep(.cloud-pptist) {
  flex: 1;
  min-height: 0;
  height: auto;
}
</style>
