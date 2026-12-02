<template>
  <section
    class="template-preview mt-6 space-y-4 rounded-xl border border-border bg-secondary p-6"
    aria-labelledby="template-preview-title"
  >
    <header class="flex items-center justify-between gap-4">
      <h3 id="template-preview-title" class="text-base font-semibold text-foreground">
        实际预览与容量核验
      </h3>
      <Button variant="outline" size="sm" :disabled="busy || loading" @click="load">
        重新读取样本
      </Button>
    </header>
    <p class="text-sm leading-relaxed text-muted-foreground">
      逐页查看原型及最大中文容量样本。文字溢出时请调整布局容量，再重新验证；确认后仍需单独发布版本。
    </p>
    <Alert v-if="error" tone="error">{{ error }}</Alert>
    <p v-if="notice" class="text-sm text-muted-foreground" role="status">{{ notice }}</p>
    <p v-if="loading" class="text-sm text-muted-foreground" role="status">
      正在加载固定模板与字体…
    </p>
    <template v-if="bundle && sample && view">
      <nav class="flex items-center justify-between gap-4" aria-label="模板核验样本">
        <Button
          variant="outline"
          size="sm"
          :disabled="busy || index === 0"
          @click="select(index - 1)"
        >
          上一个
        </Button>
        <span class="text-sm font-medium tabular-nums text-foreground">
          {{ index + 1 }} / {{ bundle.samples.length }} ·
          {{ sample.kind === 'capacity' ? '最大中文容量' : '原件原型' }}
        </span>
        <Button
          variant="outline"
          size="sm"
          :disabled="busy || index === bundle.samples.length - 1"
          @click="select(index + 1)"
        >
          下一个
        </Button>
      </nav>
      <div
        class="overflow-hidden rounded-xl ring-1 ring-border bg-card shadow-[0_8px_24px_rgba(0,0,0,0.06)]"
      >
        <ProposalPreviewSlide
          :key="sample.sampleId"
          ref="preview"
          :slide="view.slides[0]"
          :width="view.width"
          :height="view.height"
          @ready="ready = true"
          @failed="fail"
        />
      </div>
      <Alert v-if="overflow.length" tone="error">
        当前样本有 {{ overflow.length }} 个文字框溢出，无法通过容量核验。
      </Alert>
      <div class="flex flex-wrap items-center gap-3 pt-1">
        <Button
          variant="outline"
          :disabled="!!inspectReason"
          :title="inspectReason || undefined"
          @click="inspect"
        >
          {{ inspected ? '重新核验当前样本' : '确认当前样本画面并核验容量' }}
        </Button>
        <span class="text-sm text-muted-foreground" role="status">
          已核验 {{ recovery?.samples.length ?? 0 }} / {{ bundle.samples.length }} 个样本。
        </span>
        <Button :disabled="!!submitReason" :title="submitReason || undefined" @click="submit">
          {{ recovery?.command ? '核对原核验提交' : '提交全部样本核验' }}
        </Button>
      </div>
    </template>
    <Button
      v-if="recovery?.command && !bundle"
      variant="secondary"
      :disabled="busy || !canSubmit"
      @click="submit"
    >
      核对原核验提交
    </Button>
    <p v-if="!canSubmit" class="text-xs text-muted-foreground">
      核验提交需要模板管理与资产上传权限。
    </p>
  </section>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, triggerRef, watch } from 'vue'
import { toBlob } from 'html-to-image'
import type { TemplatePreviewBundle, TemplateVersion } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import { api, isAccessDenied } from '../shared/api'
import { useSession } from '../identity/session'
import { loadDocumentFonts, fontPreviewCss } from '../editor/font-resources'
import type { PptistDocument } from '../editor/pptist-adapter'
import ProposalPreviewSlide from '../authoring/ProposalPreviewSlide.vue'
import { previewSha256 } from '../authoring/page-preview'
import { resumePreviewUpload } from '../shared/preview-upload'
import { readTemplatePreviewBundle } from './template-content'
import { templateOverflow, templatePreviewView } from './template-preview-view'
import {
  readTemplatePreview,
  saveTemplatePreview,
  removeTemplatePreview,
  type TemplatePreviewRecovery,
} from './template-preview-recovery'

/**
 * 实际预览与容量核验：逐个样本确认画面、检查文字溢出，全部通过后上传截图并提交核验。
 * 截图和请求身份在首次上传前落盘；提交结果不明时保留原请求，由“核对原核验提交”继续。
 */
const props = defineProps<{
  version: TemplateVersion
  canManage: boolean
  workspaceId?: string
  actions: string[]
}>()
const workspaceId = props.workspaceId
const emit = defineEmits<{ updated: [TemplateVersion]; pending: [boolean]; denied: [] }>()
const session = useSession(),
  owner = session.me?.user.id ?? '',
  versionId = props.version.id,
  revision = props.version.revision
const canSubmit = computed(
  () =>
    props.canManage &&
    ['asset.create', 'asset.owner', 'asset.read'].every((a) => props.actions.includes(a))
)
const bundle = shallowRef<TemplatePreviewBundle>(),
  recovery = shallowRef<TemplatePreviewRecovery>(),
  view = shallowRef<PptistDocument>(),
  preview = ref<InstanceType<typeof ProposalPreviewSlide>>()
const index = ref(0),
  ready = ref(false),
  overflow = ref<string[]>([]),
  loading = ref(false),
  busy = ref(false),
  error = ref(''),
  notice = ref('')
const sample = computed(() => bundle.value?.samples[index.value]),
  uploadStarted = computed(() =>
    recovery.value?.samples.some(
      (s) => s.sampleId === sample.value?.sampleId && (s.uploadStarted || s.upload.uploadId)
    )
  ),
  inspected = computed(() =>
    recovery.value?.samples.some((s) => s.sampleId === sample.value?.sampleId)
  )
const complete = computed(
  () =>
    !!recovery.value?.command ||
    (!!bundle.value &&
      recovery.value?.samples.length === bundle.value.samples.length &&
      recovery.value.samples.every((s) => !s.overflowElementIds.length))
)
const inspectReason = computed(() => {
  if (!canSubmit.value) return '核验提交需要模板管理与资产上传权限'
  if (recovery.value?.command) return '核验已提交，结果待核对，不能再修改样本'
  if (uploadStarted.value) return '此样本的画面已开始上传，不能重新核验'
  if (!ready.value) return '样本画面尚未准备好'
  return busy.value ? '正在处理，请稍候' : ''
})
const submitReason = computed(() => {
  if (!canSubmit.value) return '核验提交需要模板管理与资产上传权限'
  if (!complete.value) return '全部样本核验通过后才能提交'
  return busy.value ? '正在处理，请稍候' : ''
})
// 截图与本地落盘也属于核验过程；从开始忙碌就锁住父级，避免中途收起导致请求失去归属。
watch(
  () =>
    busy.value ||
    loading.value ||
    !!recovery.value?.command ||
    !!recovery.value?.samples.some((s) => s.uploadStarted || s.upload.uploadId),
  (value) => emit('pending', value),
  { flush: 'sync' }
)
let active = true,
  generation = 0
const releases: Array<() => void> = []
const valid = () =>
  active &&
  session.me?.user.id === owner &&
  props.workspaceId === workspaceId &&
  props.version.id === versionId &&
  props.version.revision === revision
const writable = () => valid() && canSubmit.value
const persist = async () => {
  // 恢复记录含Blob，保持非代理对象供IndexedDB复制；显式通知容量/完成状态重新计算。
  triggerRef(recovery)
  if (recovery.value) await saveTemplatePreview(recovery.value, writable)
}
function fail(message: string) {
  error.value = message
  ready.value = false
}
async function select(value: number) {
  const current = ++generation
  ready.value = false
  view.value = undefined
  overflow.value = []
  index.value = value
  releases.splice(0).forEach((release) => release())
  if (!sample.value) return
  try {
    await loadDocumentFonts(
      sample.value.model,
      () => valid() && current === generation,
      (release) => releases.push(release),
      workspaceId
    )
    if (!valid() || current !== generation) return
    view.value = templatePreviewView(sample.value.model)
  } catch (failure) {
    if (valid() && isAccessDenied(failure)) emit('denied')
    if (current === generation) fail(failure instanceof Error ? failure.message : '样本预览失败。')
  }
}
async function load() {
  if (loading.value || busy.value) return
  loading.value = true
  error.value = ''
  ready.value = false
  bundle.value = undefined
  view.value = undefined
  try {
    recovery.value = await readTemplatePreview(owner, props.version.id)
    if (!valid()) return
    if (recovery.value && recovery.value.workspaceId !== workspaceId)
      throw new Error('原核验请求的团队范围不一致，不能跨范围重放。')
    if (recovery.value?.command) {
      await submit()
      return
    }
    const data = await readTemplatePreviewBundle(props.version.id, workspaceId)
    if (!valid()) return
    if (recovery.value?.bundleHash !== data.bundleHash)
      recovery.value = {
        ownerId: owner,
        workspaceId,
        versionId: props.version.id,
        bundleHash: data.bundleHash,
        revision: data.revision,
        samples: [],
      }
    bundle.value = data
    await select(0)
  } catch (failure) {
    if (isAccessDenied(failure)) {
      bundle.value = undefined
      view.value = undefined
      if (valid()) emit('denied')
    }
    if (valid()) fail(failure instanceof Error ? failure.message : '模板样本读取失败。')
  } finally {
    loading.value = false
  }
}
async function inspect() {
  if (
    busy.value ||
    !ready.value ||
    !sample.value ||
    !view.value ||
    !preview.value?.canvas ||
    !recovery.value ||
    recovery.value.command ||
    uploadStarted.value ||
    !writable()
  )
    return
  busy.value = true
  error.value = ''
  const current = sample.value
  try {
    overflow.value = templateOverflow(preview.value.canvas, current.model, view.value.width)
    if (overflow.value.length) return
    const blob = await toBlob(preview.value.canvas, {
      width: view.value.width,
      height: view.value.height,
      pixelRatio: 2,
      skipFonts: true,
      fontEmbedCSS: fontPreviewCss(current.model),
      skipAutoScale: true,
      backgroundColor: '#ffffff',
      style: { transform: 'none', position: 'relative', top: '0', left: '0' },
    })
    if (!blob || !writable() || sample.value?.sampleId !== current.sampleId) return
    const sha256 = await previewSha256(await blob.arrayBuffer())
    if (!writable() || sample.value?.sampleId !== current.sampleId) return
    recovery.value.samples = recovery.value.samples.filter((s) => s.sampleId !== current.sampleId)
    recovery.value.samples.push({
      sampleId: current.sampleId,
      blob,
      overflowElementIds: [],
      upload: {
        createKey: crypto.randomUUID(),
        completeKey: crypto.randomUUID(),
        workspaceId,
        input: {
          purpose: 'template_preview',
          filename: `template-${current.sampleId}.png`,
          mimeType: 'image/png',
          sizeBytes: blob.size,
          sha256,
          visibility: workspaceId ? 'workspace' : 'private',
          workspaceId: workspaceId ?? null,
          templatePreview: {
            templateVersionId: props.version.id,
            bundleHash: recovery.value.bundleHash,
            sampleId: current.sampleId,
          },
        },
      },
    })
    await persist()
  } catch (failure) {
    if (valid()) fail(failure instanceof Error ? failure.message : '样本核验失败。')
  } finally {
    busy.value = false
  }
}
async function submit() {
  if (busy.value || !canSubmit.value || !recovery.value) return
  busy.value = true
  error.value = ''
  try {
    if (!recovery.value.command) {
      if (!complete.value) throw new Error('请先核验全部原型及容量样本。')
      const samples = []
      for (const sample of recovery.value.samples) {
        // 在首次POST之前固定文件和请求身份；即使创建上传返回5xx，也不能重新截图覆盖原命令。
        sample.uploadStarted = true
        await persist()
        const assetId = await resumePreviewUpload(sample.upload, sample.blob, persist, writable)
        sample.upload.assetId = assetId
        await persist()
        samples.push({
          sampleId: sample.sampleId,
          previewUploadId: assetId,
          previewSha256: sample.upload.input.sha256,
          overflowElementIds: sample.overflowElementIds,
        })
      }
      recovery.value.command = {
        key: crypto.randomUUID(),
        body: {
          bundleHash: recovery.value.bundleHash,
          adapterVersion: 'aippt.template-preview.v1',
          rendererVersion: 'pptist-82ecf100',
          confirmed: true,
          samples,
        },
      }
      await persist()
    }
    const command = recovery.value.command
    const result = (
      await api.request<TemplateVersion>(`/template-versions/${props.version.id}/preview`, {
        method: 'POST',
        body: command.body,
        idempotencyKey: command.key,
        etag: `"${recovery.value.revision}"`,
        schema: 'TemplateVersion',
        workspaceId,
      })
    ).data
    if (!valid()) return
    await removeTemplatePreview(owner, props.version.id)
    recovery.value = undefined
    bundle.value = undefined
    view.value = undefined
    emit('updated', result)
    notice.value =
      result.status === 'validated'
        ? '实际预览与容量核验已保存，可单独发布此版本。'
        : '预览证据已保存，其他结构或能力问题仍需处理。'
  } catch (failure) {
    if (isAccessDenied(failure)) {
      bundle.value = undefined
      view.value = undefined
      ready.value = false
      if (valid()) emit('denied')
    }
    if (valid())
      error.value = failure instanceof Error ? failure.message : '核验提交未确认，请核对原请求。'
  } finally {
    busy.value = false
  }
}
onMounted(load)
onBeforeUnmount(() => {
  active = false
  generation++
  releases.splice(0).forEach((release) => release())
  emit('pending', false)
})
</script>
