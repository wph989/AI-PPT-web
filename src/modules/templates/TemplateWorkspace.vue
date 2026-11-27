<template>
  <component
    :is="embedded ? 'section' : 'dialog'"
    ref="dialog"
    class="template-workspace"
    :class="{ 'embedded-workspace': embedded }"
    aria-labelledby="template-workspace-title"
    @cancel.prevent="close"
    @keydown.esc="closeFromHeading"
  >
    <header class="workspace-heading">
      <div class="workspace-title">
        <component
          :is="embedded ? 'h1' : 'h2'"
          id="template-workspace-title"
          ref="heading"
          tabindex="-1"
          >{{ template.name }}</component
        >
        <p role="status">{{ editing ? '编辑模板' : '模板预览' }} · {{ status }}</p>
      </div>
      <div class="row-actions">
        <ElButton
          v-if="!editing && !state"
          class="primary"
          :disabled="loading || !view || !canSave"
          :title="editReason"
          @click="edit"
          native-type="button"
          type="primary"
        >
          编辑模板
        </ElButton>
        <ElButton
          v-if="!canReset && (editing || (state && !state.accepted))"
          class="primary"
          :disabled="busy || loading || !canSave || (!state && !dirty)"
          @click="save"
          native-type="button"
          type="primary"
        >
          {{ state ? '核对保存进度' : '保存为新版本' }}
        </ElButton>
        <ElButton :disabled="busy || dirty" @click="versions" native-type="button"
          >查看版本与发布</ElButton
        >
        <ElButton :disabled="busy" @click="close" native-type="button">{{
          embedded ? '返回模板列表' : '关闭'
        }}</ElButton>
      </div>
    </header>
    <div v-if="error || notice || confirmClose || state" class="workspace-feedback">
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <p v-if="notice" role="status">{{ notice }}</p>
      <p v-if="canReset && !error" role="status">
        保存未完成，已保留本次调整，可继续编辑后重新保存。
      </p>
      <p v-if="state && !state.accepted && !canReset" class="muted">
        本次文件已保留，重新打开后可以继续核对保存进度。
      </p>
      <div v-if="state?.accepted" class="row-actions">
        <p role="status">新版本已保存，正在解析。完成布局确认与验证后即可发布使用。</p>
        <ElButton @click="versions" native-type="button">查看新版本</ElButton>
      </div>
      <ElButton
        v-if="canReset"
        :disabled="busy || !view || !canSave"
        @click="resetSave"
        native-type="button"
      >
        结束本次保存并继续调整
      </ElButton>
      <div v-if="confirmClose" class="row-actions" role="alert">
        <p>模板有未保存的调整，是否放弃并关闭？</p>
        <ElButton class="primary" @click="confirmClose = false" native-type="button" type="primary"
          >继续编辑</ElButton
        >
        <ElButton @click="finishClose" native-type="button">放弃调整并关闭</ElButton>
      </div>
    </div>
    <div v-if="loading" class="workspace-empty" role="status">正在读取模板原件…</div>
    <div v-else-if="!view" class="workspace-empty">
      <p>模板预览暂不可用。</p>
      <ElButton :disabled="busy" @click="load" native-type="button">重新读取</ElButton>
    </div>
    <template v-else>
      <PptistWorkbench
        v-if="editing"
        ref="workbench"
        :document="view"
        :disabled="busy || !!state || !canSave"
        local
        @changed="changed"
        @save="save"
      />
      <section
        v-else
        class="template-stage"
        aria-label="模板逐页预览"
        @keydown.left.prevent="select(index - 1)"
        @keydown.right.prevent="select(index + 1)"
      >
        <nav class="template-thumbnails" aria-label="模板页面">
          <ElButton
            v-for="(slide, pageIndex) in view.slides"
            :key="slide.id"
            :aria-label="`预览第 ${pageIndex + 1} 页`"
            :aria-pressed="index === pageIndex"
            @click="select(pageIndex)"
            native-type="button"
          >
            <ProposalPreviewSlide :slide="slide" :width="view.width" :height="view.height" />
            <span>第 {{ pageIndex + 1 }} 页</span>
          </ElButton>
        </nav>
        <div class="template-preview-area">
          <div
            class="template-preview-canvas"
            :style="{ width: `min(100%, calc((100cqh - 68px) * ${view.width / view.height}))` }"
          >
            <ProposalPreviewSlide
              :key="view.slides[index].id"
              :slide="view.slides[index]"
              :width="view.width"
              :height="view.height"
            />
          </div>
          <nav class="template-page-controls" aria-label="预览翻页">
            <ElButton :disabled="index === 0" @click="select(index - 1)" native-type="button"
              >上一页</ElButton
            >
            <span>{{ index + 1 }} / {{ view.slides.length }}</span>
            <ElButton
              :disabled="index === view.slides.length - 1"
              @click="select(index + 1)"
              native-type="button"
            >
              下一页
            </ElButton>
          </nav>
        </div>
      </section>
    </template>
    <footer class="workspace-footer">
      <span>{{
        view
          ? `${view.slides.length} 页 · ${Math.round(view.width)} × ${Math.round(view.height)}`
          : '等待模板内容'
      }}</span>
      <span>{{
        editing
          ? '调整后保存为新的模板版本'
          : canSave
            ? '可在线编辑文字、配色与页面布局'
            : editReason
      }}</span>
    </footer>
  </component>
</template>
<script setup lang="ts">
import { clientRuntime } from '../shared/runtime-protocol'
import { ElButton } from 'element-plus'

import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  triggerRef,
  watch,
} from 'vue'
import type {
  Accepted,
  Template,
  TemplateVersion,
  TemplatePreviewBundle,
} from '@aippt/protocol/types'
import useImport from '@/hooks/useImport'
import useExport from '@/hooks/useExport'
import PptistWorkbench from '../../PptistWorkbench.vue'
import ProposalPreviewSlide from '../authoring/ProposalPreviewSlide.vue'
import type { PptistDocument } from '../editor/pptist-adapter'
import { loadDocumentFonts } from '../editor/font-resources'
import { templatePreviewView } from './template-preview-view'
import { useSession } from '../identity/session'
import { api, ApiError } from '../shared/api'
import { readTemplateFile, readTemplateVersion } from './template-content'
import { fileSha256 } from '../shared/asset-upload'
import { templateMime } from './template-import'
import {
  readTemplateEdit,
  removeTemplateEdit,
  resumeTemplateEdit,
  saveTemplateEdit,
  canResetTemplateEdit,
  type TemplateEditSave,
} from './template-edit-save'

const props = defineProps<{
  template: Template
  workspaceId?: string
  canManage: boolean
  actions: string[]
  trigger: HTMLElement | null
  embedded?: boolean
}>()
const emit = defineEmits<{ close: []; versions: []; saved: [Accepted]; denied: [] }>()
const session = useSession(),
  ownerId = session.me!.user.id
const { readPPTXFile } = useImport()
const dialog = ref<HTMLDialogElement>(),
  heading = ref<HTMLElement>(),
  workbench = ref<InstanceType<typeof PptistWorkbench>>()
const view = shallowRef<PptistDocument>(),
  version = shallowRef<TemplateVersion>(),
  state = shallowRef<TemplateEditSave | null>(null)
const loading = ref(true),
  busy = ref(false),
  editing = ref(false),
  dirty = ref(false),
  denied = ref(false),
  confirmClose = ref(false)
const error = ref(''),
  notice = ref(''),
  index = ref(0)
const canReset = computed(() => canResetTemplateEdit(state.value))
let active = true,
  generation = 0,
  poll: ReturnType<typeof setTimeout> | undefined,
  baseline = '',
  sourceSha256 = ''
const fontReleases: Array<() => void> = []
const canRead = computed(
  () => !denied.value && session.me?.user.id === ownerId && props.actions.includes('template.read')
)
const canSave = computed(
  () =>
    canRead.value &&
    props.canManage &&
    props.template.ownerId === ownerId &&
    ['asset.read', 'asset.create', 'asset.owner'].every((action) => props.actions.includes(action))
)
const editReason = computed(() =>
  props.template.ownerId !== ownerId
    ? '需要模板所有者保存新的原件版本'
    : canSave.value
      ? '在线调整模板并保存为新版本'
      : '需要模板管理、原件读取与上传权限'
)
const valid = () => active && canRead.value
const writable = () => valid() && canSave.value
const status = computed(() =>
  loading.value
    ? '正在读取'
    : busy.value
      ? '正在处理…'
      : state.value?.accepted
        ? '新版本已保存'
        : canReset.value
          ? '保存未完成'
          : state.value
            ? '保存请求待核对'
            : dirty.value
              ? '有未保存的调整'
              : `${view.value?.slides.length ?? 0} 页 · ${version.value?.status === 'published' ? '已发布版本' : '草稿版本'}`
)
function select(value: number) {
  if (view.value && value >= 0 && value < view.value.slides.length) index.value = value
}
function changed() {
  if (workbench.value && !state.value)
    dirty.value = JSON.stringify(workbench.value.capture()) !== baseline
}
async function failure(value: unknown) {
  if (!active) return
  if (value instanceof ApiError && [401, 403, 404].includes(value.status)) {
    denied.value = true
    generation++
    clearTimeout(poll)
    view.value = undefined
    state.value = null
    editing.value = false
    dirty.value = false
    await removeTemplateEdit(ownerId, props.template.id)
    emit('denied')
  }
  if (active) error.value = value instanceof Error ? value.message : '模板操作失败，请重试。'
}
async function load() {
  const current = ++generation
  loading.value = true
  error.value = ''
  try {
    state.value = await readTemplateEdit(ownerId, props.template.id)
    if (!valid() || current !== generation) return
    if (state.value && (state.value.input.workspaceId ?? undefined) !== props.workspaceId)
      throw new Error('上次保存的模板范围已变化，请在原范围核对。')
    const selected = state.value
      ? (
          await api.request<TemplateVersion>(`/template-versions/${state.value.sourceVersionId}`, {
            schema: 'TemplateVersion',
            workspaceId: props.workspaceId,
          })
        ).data
      : await readTemplateVersion(props.template, props.workspaceId)
    if (!valid() || current !== generation) return
    if (selected.templateId !== props.template.id) throw new Error('模板版本归属不一致。')
    let document: PptistDocument
    if (props.actions.includes('asset.read')) {
      const file = state.value
        ? new File([state.value.blob], state.value.input.filename, { type: templateMime })
        : await readTemplateFile(
            selected,
            props.workspaceId,
            () => valid() && current === generation
          )
      document = await readPPTXFile(file)
      sourceSha256 = await fileSha256(file)
    } else {
      // 模板读取权限已经允许浏览实际样本；原件下载权限单独控制，不能因此取消既有只读预览。
      const { data } = await api.request<TemplatePreviewBundle>(
        `/template-versions/${selected.id}/preview`,
        { schema: 'TemplatePreviewBundle', workspaceId: props.workspaceId }
      )
      if (data.templateVersionId !== selected.id) throw new Error('模板预览版本不一致。')
      const originals = data.samples.filter((sample) => sample.kind === 'original')
      if (!originals.length) throw new Error('模板尚无实际预览，请等待解析完成。')
      const documents: PptistDocument[] = []
      for (const sample of originals) {
        await loadDocumentFonts(
          sample.model,
          () => valid() && current === generation,
          (release) => {
            if (valid() && current === generation) fontReleases.push(release)
            else release()
          },
          props.workspaceId
        )
        documents.push(templatePreviewView(sample.model))
      }
      document = { ...documents[0], slides: documents.flatMap((item) => item.slides) }
    }
    if (!valid() || current !== generation) return
    version.value = selected
    view.value = document
    index.value = 0
  } catch (value) {
    await failure(value)
  } finally {
    if (active && current === generation) loading.value = false
  }
}
async function edit() {
  if (!canSave.value || !view.value || state.value) return
  baseline = JSON.stringify(view.value)
  editing.value = true
  await nextTick()
}
async function persist() {
  if (!state.value) throw new Error('缺少模板保存请求。')
  await saveTemplateEdit(state.value, writable)
  triggerRef(state)
}
async function prepareLocalSave() {
  if (!view.value || !version.value) return
  if (!state.value) {
    const focused = document.activeElement as HTMLElement | null
    focused?.blur()
    await nextTick()
    const captured = workbench.value?.capture()
    if (!captured) throw new Error('模板编辑器尚未就绪，请稍后重试。')
    notice.value = '正在生成新的模板文件…'
    const exporter = useExport({
      kind: 'template',
      ...captured,
      title: props.template.name,
      viewportSize: captured.width,
      pageSizePt: { width: (captured.width * 72) / 96, height: (captured.height * 72) / 96 },
      sourceSha256,
    })
    const blob = await exporter.exportPPTX(captured.slides, false, false)
    if (!(blob instanceof Blob)) throw new Error('PPTist 未返回实际模板文件。')
    if (!writable()) return
    state.value = {
      ownerId,
      templateId: props.template.id,
      sourceVersionId: version.value.id,
      blob,
      input: {
        purpose: 'template',
        filename: `${props.template.name}.pptx`,
        mimeType: templateMime,
        sizeBytes: blob.size,
        sha256: await fileSha256(blob),
        visibility: props.template.visibility,
        workspaceId: props.workspaceId ?? null,
      },
      createKey: crypto.randomUUID(),
      completeKey: crypto.randomUUID(),
      versionKey: crypto.randomUUID(),
    }
    await persist()
    dirty.value = false
  }
}
let saveWork: Promise<void> | undefined
function save() {
  if (saveWork) return saveWork
  saveWork = performSave().finally(() => {
    saveWork = undefined
  })
  return saveWork
}
const removeProtocolPreserver = clientRuntime.preserve(async () => {
  clearTimeout(poll)
  await saveWork
  if (editing.value && !state.value) await prepareLocalSave()
  if (state.value) await persist()
})
async function performSave() {
  if (
    busy.value ||
    !writable() ||
    !view.value ||
    !version.value ||
    state.value?.accepted ||
    canReset.value
  )
    return
  busy.value = true
  error.value = ''
  clearTimeout(poll)
  try {
    await prepareLocalSave()
    if (!state.value || clientRuntime.state.blocked) return
    const accepted = await resumeTemplateEdit(state.value, persist, writable, (message) => {
      notice.value = message
    })
    if (!writable()) return
    if (accepted) {
      notice.value = ''
      emit('saved', accepted)
    } else
      poll = setTimeout(() => {
        if (writable()) void save()
      }, 1800)
  } catch (value) {
    await failure(value)
  } finally {
    if (active) busy.value = false
  }
}
async function resetSave() {
  if (busy.value || !canReset.value || !writable() || !view.value) return
  await removeTemplateEdit(ownerId, props.template.id)
  if (!writable() || !view.value) return
  clearTimeout(poll)
  state.value = null
  // 刷新恢复时view来自冻结的新原件，继续编辑该文件并允许原样重新保存。
  if (!editing.value) baseline = ''
  editing.value = true
  dirty.value = true
  error.value = ''
  notice.value = ''
  await nextTick()
  heading.value?.focus()
}
function close() {
  if (busy.value) return false
  changed()
  if (dirty.value) {
    confirmClose.value = true
    return false
  }
  finishClose()
  return true
}
function closeFromHeading(event: KeyboardEvent) {
  // 编辑画布会使用 Escape 取消对象选择，仅在详情页头处理返回，避免打断原生编辑。
  if (props.embedded && (event.target as HTMLElement).closest('.workspace-heading')) close()
}
function finishClose() {
  if (!props.embedded) dialog.value?.close()
  emit('close')
}
function versions() {
  changed()
  if (busy.value || dirty.value) return
  emit('versions')
}
function beforeUnload(event: BeforeUnloadEvent) {
  changed()
  if (dirty.value || busy.value) event.preventDefault()
}
watch(canRead, (value) => {
  if (!value && !denied.value)
    void failure(new ApiError(403, 'PERMISSION_DENIED', '模板访问资格已变化。', null))
})
onMounted(async () => {
  if (!props.embedded) dialog.value?.showModal()
  heading.value?.focus()
  window.addEventListener('beforeunload', beforeUnload)
  await load()
})
onBeforeUnmount(() => {
  removeProtocolPreserver()
  active = false
  generation++
  clearTimeout(poll)
  fontReleases.splice(0).forEach((release) => release())
  if (!props.embedded) dialog.value?.close()
  window.removeEventListener('beforeunload', beforeUnload)
  if (state.value?.accepted) void removeTemplateEdit(ownerId, props.template.id)
  if (!props.embedded) props.trigger?.focus()
})
defineExpose({ requestClose: close })
</script>
<style scoped>
.template-workspace {
  flex-direction: column;
  width: calc(100vw - 48px);
  height: calc(100vh - 48px);
  max-width: none;
  max-height: none;
  padding: 0;
  overflow: hidden;
  border: 1px solid #cbd6e8;
  border-radius: 12px;
  color: #172949;
  background: #fff;
}
.template-workspace[open] {
  display: flex;
}
/* 目录详情沿用主区；只有独立调用才需要模态隔离，减少预览与版本之间的上下文跳转。 */
.template-workspace.embedded-workspace {
  display: flex;
  width: 100%;
  height: calc(100dvh - 128px);
  min-height: 560px;
  border-color: var(--ui-border);
  border-radius: 8px;
  color: var(--ui-text);
}
.template-workspace::backdrop {
  background: #17294966;
}
.workspace-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding: 20px 28px;
  border-bottom: 1px solid #dbe3f1;
}
.workspace-title {
  min-width: 0;
}
h1,
h2 {
  margin: 0;
  font-size: 21px;
  overflow-wrap: anywhere;
}
.workspace-heading p {
  margin: 6px 0 0;
  color: #52647d;
  font-size: 15px;
}
.workspace-heading .row-actions {
  flex-shrink: 0;
}
.workspace-feedback {
  flex-shrink: 0;
  padding: 12px 28px;
  border-bottom: 1px solid #dbe3f1;
}
.workspace-feedback p {
  margin: 4px 0;
}
.workspace-empty {
  display: grid;
  place-content: center;
  flex: 1;
  gap: 16px;
  text-align: center;
}
.template-stage {
  display: grid;
  grid-template-columns: 208px minmax(0, 1fr);
  flex: 1;
  min-height: 0;
}
.template-thumbnails {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 20px 16px;
  overflow-y: auto;
  border-right: 1px solid #dbe3f1;
  background: #f7f9fc;
}
.template-thumbnails > button {
  display: block;
  flex-shrink: 0;
  width: 100%;
  height: auto;
  margin-left: 0;
  padding: 6px;
  border: 2px solid transparent;
  background: transparent;
}
.template-thumbnails > button[aria-pressed='true'] {
  border-color: #3157d5;
  background: #eaf0ff;
}
.template-thumbnails > button :deep(> span) {
  /* Element Plus 默认横向包装会收窄原生预览，必须给缩略图完整的按钮内容宽度。 */
  display: block;
  width: 100%;
}
.template-thumbnails > button :deep(> span > span) {
  display: block;
  margin-top: 8px;
  font-size: 13px;
}
.template-preview-area {
  /* 按预览区域剩余高度缩放，给翻页控件留位；提示和4:3页面也不会挤入底部状态栏。 */
  container-type: size;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 24px;
  padding: 32px;
  overflow-y: auto;
  background: #eef2f7;
}
.template-preview-canvas {
  flex-shrink: 0;
}
.template-page-controls {
  display: flex;
  align-items: center;
  gap: 24px;
}
.template-page-controls span {
  font-size: 15px;
  font-variant-numeric: tabular-nums;
}
.workspace-footer {
  display: flex;
  justify-content: space-between;
  gap: 24px;
  padding: 12px 28px;
  border-top: 1px solid #dbe3f1;
  color: #52647d;
  font-size: 13px;
}
.template-workspace :deep(.cloud-pptist) {
  flex: 1;
  min-height: 0;
  overflow: hidden;
}
button:focus-visible {
  outline: 2px solid #3157d5;
  outline-offset: 3px;
}
</style>
