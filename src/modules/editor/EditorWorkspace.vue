<template>
  <dialog
    ref="dialog"
    class="editor-workspace"
    aria-labelledby="editor-title"
    @cancel.prevent="close"
  >
    <header class="editor-heading">
      <div>
        <h2 id="editor-title" ref="heading" tabindex="-1">{{ title || '文稿编辑' }}</h2>
        <p role="status">{{ status }}</p>
      </div>
      <div class="row-actions">
        <button :disabled="busy || !queue || !canEdit || !editable" @click="save(false)">
          {{ pending ? '核对并继续保存' : '保存正文' }}
        </button>
        <button
          class="primary"
          :disabled="busy || !queue || !canSave || !editable"
          @click="save(true)"
        >
          {{ versionPending ? '核对原历史保存' : '保存历史版本' }}
        </button>
        <button :disabled="busy" @click="close">返回会话</button>
      </div>
    </header>
    <p v-if="error" class="editor-message error" role="alert">{{ error }}</p>
    <p v-if="notice" class="editor-message" role="status">{{ notice }}</p>
    <p v-if="loading" class="editor-message" role="status">正在读取正文与本地草稿…</p>
    <p v-if="view && editable && canEdit" class="editor-message">
      可保存文字（含形状内文字）、文字/形状样式、位置、备注及现有图片、表格/图表；配图从会话面板插入。分组、完整右键菜单及新增形状/数据对象暂未开放云端保存。
    </p>
    <PptistWorkbench
      v-if="view && editable && canEdit"
      ref="workbench"
      :document="view"
      :disabled="busy"
      @changed="changed"
      @save="save(false)"
      @unsupported="(message) => (notice = message)"
    />
    <p v-else-if="!loading" class="editor-message">
      {{
        denied
          ? '当前已无此文稿的访问权限，请返回会话重新核对。'
          : editable
            ? '当前没有文稿编辑权限，正文未改动。'
            : '生成、暂停或恢复期间正文只读，请返回会话查看页面和控制任务。'
      }}
    </p>
  </dialog>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import type { DocumentModel, WorkspaceSnapshot } from '@aippt/protocol/types'
import { diffDocumentModels } from '@aippt/protocol/diff'
import { applyDocumentChanges } from '@aippt/protocol/operations'
import { api, ApiError } from '../shared/api'
import { useSession } from '../identity/session'
import PptistWorkbench from '../../PptistWorkbench.vue'
import {
  fromPptistDocument,
  toPptistDocument,
  createPptistIdentityMap,
  type PptistDocument,
} from './pptist-adapter'
import { DocumentSaveQueue, createEditorRecovery, editorTransport } from './save-queue'
import { editorRecoveryStore, readEditorRecovery, removeEditorRecovery } from './editor-recovery'
import { loadEditorImages } from './image-resources'
import { loadDocumentFonts } from './font-resources'
const props = defineProps<{ deckId: string; trigger: HTMLElement | null }>()
const emit = defineEmits<{ close: []; changed: [] }>()
const session = useSession(),
  ownerId = session.me!.user.id
const dialog = ref<HTMLDialogElement>(),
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
const pending = ref(0),
  versionPending = ref(false),
  unsavedView = ref(false),
  revision = ref<number | null>(null)
const canEdit = computed(
  () =>
    !denied.value &&
    session.me?.user.id === ownerId &&
    ['deck.read', 'deck.edit'].every((action) => session.me!.personalActions.includes(action))
)
const canSave = computed(() => canEdit.value && !!session.me?.personalActions.includes('deck.save'))
const status = computed(() =>
  loading.value
    ? '正在恢复…'
    : unsavedView.value || pending.value
      ? `尚有未保存编辑${pending.value ? ` · ${pending.value} 笔待确认` : ''}`
      : `正文修订 ${revision.value ?? '待确认'}`
)
let active = true,
  localWork: Promise<unknown> = Promise.resolve(),
  poll: ReturnType<typeof setTimeout> | undefined
let stream: EventSource | undefined,
  controlChecking = false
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
}
async function changed() {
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
  if (busy.value || !queue.value || !eligible() || !editable.value || (history && !canSave.value))
    return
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
    if (history) {
      const version = await queue.value.saveVersion()
      if (!eligible()) return
      notice.value = `已保存完整历史版本，内容修订 ${version.contentRevision}。`
    } else {
      await queue.value.flush()
      if (!eligible()) return
      notice.value = '正文已由服务器确认。'
    }
    syncState()
    emit('changed')
  } catch (failure) {
    if (!(await authorizationFailed(failure)) && eligible()) {
      syncState()
      error.value = failure instanceof Error ? failure.message : '保存结果尚未确认，请核对原请求。'
    }
  } finally {
    if (active) busy.value = false
  }
}
async function checkControl() {
  if (!eligible() || controlChecking) return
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
    if (snapshot.writeControl.mode !== 'editable' && editable.value) {
      const focused = document.activeElement as HTMLElement | null
      focused?.blur()
      await nextTick()
      await changed()
      editable.value = false
      notice.value = '服务器已将正文设为只读，本地未确认编辑保留为草稿。'
    }
  } catch (failure) {
    if (!(await authorizationFailed(failure)) && eligible())
      error.value =
        failure instanceof Error ? failure.message : '正文状态核对失败，本地草稿已保留。'
  } finally {
    controlChecking = false
    if (eligible()) poll = setTimeout(checkControl, 5000)
  }
}
async function close() {
  if (busy.value) return
  // Esc关闭同样可能发生在富文本输入中，先触发PPTist的失焦冲刷再落本地草稿。
  ;(document.activeElement as HTMLElement | null)?.blur()
  await nextTick()
  await changed()
  // 不能安全映射的活动视图尚未进入离线草稿，关闭会丢失；先留在编辑器明确处理。
  if (unsavedView.value) {
    error.value = '当前编辑尚未保存为本地草稿，请先撤销不支持的动作后返回。'
    return
  }
  dialog.value?.close()
  emit('close')
}
function unloading(event: BeforeUnloadEvent) {
  if (unsavedView.value || pending.value) {
    event.preventDefault()
    event.returnValue = ''
  }
}
onMounted(async () => {
  await nextTick()
  dialog.value?.showModal()
  heading.value?.focus()
  window.addEventListener('beforeunload', unloading)
  try {
    const snapshot = (
      await api.request<WorkspaceSnapshot>(`/decks/${props.deckId}/workspace`, {
        schema: 'WorkspaceSnapshot',
      })
    ).data
    if (!eligible()) return
    if (snapshot.deck.id !== props.deckId || snapshot.deck.ownerId !== ownerId)
      throw new Error('文稿归属不一致')
    title.value = snapshot.deck.title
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
    await loadDocumentFonts(initial.projected, eligible, (release) => fontReleases.add(release))
    const images = await loadEditorImages(initial.projected, eligible, (url) => imageUrls.add(url))
    if (!eligible()) return
    view.value = toPptistDocument(initial.projected, images)
    viewProjection = view.value
    syncState()
    if (initial.edits.length) notice.value = '已恢复未确认编辑，保存时先核对原回执。'
    // SSE只通知；订阅、reset和重连都重新读取权威快照，断线仍保留周期核对。
    stream = new EventSource(`/api/v1/decks/${props.deckId}/events`)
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
  active = false
  clearTimeout(poll)
  stream?.close()
  clearImages()
  window.removeEventListener('beforeunload', unloading)
  dialog.value?.close()
  props.trigger?.focus()
})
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
