<template>
  <div
    v-if="envelope"
    class="rounded-2xl border border-blue-600/25 bg-blue-50/50 p-3 space-y-2.5 dark:bg-blue-950/25"
  >
    <div class="flex items-center justify-between gap-2 text-[11.5px]">
      <div class="flex items-center gap-1.5 font-semibold text-blue-900 dark:text-blue-200">
        <RefreshCw v-if="busy || loading" class="size-3.5 animate-spin" />
        <span>{{ statusText }}</span>
      </div>
      <span class="font-mono text-[10.5px] text-muted-foreground">
        {{
          envelope.draft.mode === 'generate'
            ? isEn
              ? 'New slide'
              : '新增页面'
            : isEn
              ? 'Slide edit'
              : '修改页面'
        }}
      </span>
    </div>

    <NativePagePreview
      v-if="converted && !previewUrl"
      ref="nativePreview"
      :page="converted"
      label="AI 页面草稿转换预览"
    />

    <img
      v-if="previewUrl"
      :src="previewUrl"
      alt="AI 页面候选预览"
      class="block w-full rounded-xl border border-border"
    />

    <p v-if="localError" role="alert" class="text-xs text-destructive">{{ localError }}</p>
    <Button
      v-if="submitFailed && envelope.receipt.state === 'awaiting_conversion'"
      size="xs"
      variant="outline"
      :disabled="loading || busy"
      @click="retrySubmission()"
      >{{ isEn ? 'Retry upload' : '重试提交' }}</Button
    >
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import Button from '@/components/ui/Button.vue'
import { useLocale } from '@/modules/i18n'
import { RefreshCw } from '@lucide/vue'
import type {
  PageCandidateReceipt,
  PageConversionIssue,
  PageDraftEnvelope,
  SubmitPageCandidate,
  Task,
  TaskStepList,
} from '@aippt/protocol/types'
import {
  convertPageDraft,
  draftDocument,
  pageAdapterVersion,
  PageConversionError,
  type ConvertedPage,
} from '@/modules/authoring/page-conversion'
import { capturePagePreview, validateDraftDigests } from '@/modules/authoring/page-preview'
import NativePagePreview from '@/modules/authoring/NativePagePreview.vue'
import { isTaskFinished } from '@/modules/authoring/task-state'
import { loadDocumentFonts } from '@/modules/editor/font-resources'
import { api, ApiError } from '@/modules/shared/api'
import { advanceUpload, type AssetUpload } from '@/modules/shared/asset-upload'
import { pollWhile } from '@/modules/shared/wait-until'

const props = defineProps<{
  deckId: string
  task: Task
  workspaceId?: string
}>()

const emit = defineEmits<{
  adopted: []
  error: [message: string]
}>()

const { locale } = useLocale()
const isEn = computed(() => locale.value === 'en-US')
const submitFailed = ref(false)
let pendingUpload:
  | { capture: Awaited<ReturnType<typeof capturePagePreview>>; upload: AssetUpload; key: string }
  | undefined
const envelope = shallowRef<PageDraftEnvelope | null>(null)
const converted = shallowRef<ConvertedPage | null>(null)
const previewUrl = ref('')
const loading = ref(false)
const busy = ref(false)
const localError = ref('')
const nativePreview = ref<InstanceType<typeof NativePagePreview> | null>(null)

// 每页采用后 Worker 会短暂重新排队。只在重新核对同一草稿和执行代次后沿用原请求。
let awaitingResume = false
let resumeAttempts = 0
let active = true
let epoch = 0
let pollTimer: number | undefined
const fontReleases: Array<() => void> = []
let submittedDraftHashes = new Set<string>()

const statusText = computed(() => {
  if (submitFailed.value && envelope.value?.receipt.state === 'awaiting_conversion')
    return isEn.value ? 'Submission failed' : '页面候选提交失败'
  const st = envelope.value?.receipt.state
  if (st === 'adopted') return '页面已自动写入演示画布'
  if (st === 'repair_required' || st === 'conversion_failed') return '正在自动修正版式细节…'
  if (busy.value) return '正在转换矢量版式并同步画布…'
  return '收到 AI 页面草稿，正在渲染…'
})

function retrySubmission() {
  if (busy.value || loading.value) return
  submitFailed.value = false
  void captureAndSubmit()
}

function clearPreview() {
  submitFailed.value = false
  awaitingResume = false
  resumeAttempts = 0
  pendingUpload = undefined
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
  previewUrl.value = ''
}

function cleanupAll() {
  if (pollTimer !== undefined) {
    window.clearTimeout(pollTimer)
    pollTimer = undefined
  }
  fontReleases.splice(0).forEach((r) => r())
  clearPreview()
  envelope.value = null
  converted.value = null
}

function scheduleNext() {
  if (!active || isTaskFinished(props.task)) return
  if (pollTimer !== undefined) window.clearTimeout(pollTimer)
  pollTimer = window.setTimeout(() => void pollDraft(), 2200)
}

async function reportConversionFailure(
  draft: PageDraftEnvelope['draft'],
  issues: PageConversionIssue[]
) {
  try {
    await api.request<PageCandidateReceipt>(
      `/tasks/${draft.taskId}/steps/${draft.stepId}/conversion-diagnostics`,
      {
        method: 'POST',
        idempotencyKey: crypto.randomUUID(),
        schema: 'PageCandidateReceipt',
        ...(props.workspaceId ? { workspaceId: props.workspaceId } : {}),
        body: {
          stepGeneration: draft.stepGeneration,
          draftHash: draft.draftHash,
          adapterVersion: pageAdapterVersion,
          capabilityVersion: draft.capabilityVersion,
          issues,
        },
      }
    )
  } catch {
    // 忽略重复诊断上报
  }
}

async function pollDraft() {
  if (!active || loading.value || busy.value) return
  const current = epoch
  const taskId = props.task.id
  const valid = () => active && current === epoch && props.task.id === taskId
  loading.value = true
  try {
    const steps = (
      await api.request<TaskStepList>(`/tasks/${taskId}/steps?limit=100`, {
        schema: 'TaskStepList',
        ...(props.workspaceId ? { workspaceId: props.workspaceId } : {}),
      })
    ).data
    if (!valid()) return
    const step = steps.items.find(
      (item) =>
        item.stepKey === 'execute' &&
        item.planVersion === props.task.planVersion &&
        item.state !== 'invalidated'
    )
    if (!step) {
      envelope.value = null
      converted.value = null
      clearPreview()
      return
    }
    if (step.state === 'queued' || !['running', 'waiting'].includes(props.task.state)) return
    let draftEnv: PageDraftEnvelope
    try {
      draftEnv = (
        await api.request<PageDraftEnvelope>(`/tasks/${taskId}/steps/${step.id}/page-draft`, {
          schema: 'PageDraftEnvelope',
          ...(props.workspaceId ? { workspaceId: props.workspaceId } : {}),
        })
      ).data
    } catch (err) {
      if (err instanceof ApiError && err.status === 404 && err.code === 'PAGE_DRAFT_NOT_FOUND') {
        if (valid()) {
          envelope.value = null
          converted.value = null
          clearPreview()
        }
        return
      }
      throw err
    }
    if (!valid()) return
    await validateDraftDigests(draftEnv.draft)
    if (!valid()) return

    const changed =
      draftEnv.draft.draftHash !== envelope.value?.draft.draftHash ||
      draftEnv.draft.stepGeneration !== envelope.value?.draft.stepGeneration
    envelope.value = draftEnv
    if (
      !changed &&
      awaitingResume &&
      draftEnv.receipt.state === 'awaiting_conversion' &&
      (step.state === 'running' ||
        (step.state === 'waiting' && step.waitReason === 'frontend_conversion'))
    ) {
      awaitingResume = false
      await captureAndSubmit()
      return
    }
    if (changed) {
      fontReleases.splice(0).forEach((r) => r())
      clearPreview()
      converted.value = null
      localError.value = ''
      try {
        await loadDocumentFonts(draftDocument(draftEnv.draft), valid, (rel) =>
          fontReleases.push(rel)
        )
        if (!valid()) return
        converted.value = convertPageDraft(draftEnv.draft)
      } catch (convErr) {
        if (convErr instanceof PageConversionError) {
          localError.value = convErr.message
          await reportConversionFailure(draftEnv.draft, convErr.issues)
        } else {
          throw convErr
        }
      }
    }
  } catch (err) {
    if (valid()) {
      const msg = err instanceof Error ? err.message : '读取 AI 页面草稿失败'
      localError.value = msg
      emit('error', msg)
    }
  } finally {
    if (current === epoch) loading.value = false
    scheduleNext()
  }
}

async function captureAndSubmit() {
  const env = envelope.value
  const conv = converted.value
  const preview = nativePreview.value
  if (
    busy.value ||
    !env ||
    !conv ||
    (!pendingUpload && (!preview?.ready || !preview.canvas)) ||
    env.receipt.state !== 'awaiting_conversion' ||
    submittedDraftHashes.has(env.draft.draftHash)
  )
    return

  const current = epoch
  const hash = env.draft.draftHash
  const valid = () => active && current === epoch && envelope.value?.draft.draftHash === hash
  busy.value = true
  localError.value = ''
  try {
    if (!pendingUpload) {
      if (!preview?.canvas) return
      const captured = await capturePagePreview(preview.canvas, env.draft, conv)
      if (!valid()) return
      clearPreview()
      previewUrl.value = URL.createObjectURL(captured.blob)

      // 页面候选预览按契约固定为个人私有上传，不附带 workspaceId
      const uploadState: AssetUpload = {
        createKey: crypto.randomUUID(),
        completeKey: crypto.randomUUID(),
        input: {
          purpose: 'page_preview',
          filename: `page-${env.draft.slideId}.png`,
          mimeType: 'image/png',
          sizeBytes: captured.blob.size,
          sha256: captured.manifest.previewSha256,
          visibility: 'private',
          pagePreview: {
            taskId: env.draft.taskId,
            stepId: env.draft.stepId,
            stepGeneration: env.draft.stepGeneration,
            draftHash: env.draft.draftHash,
            pageSha256: captured.manifest.pageSha256,
          },
        },
      }
      pendingUpload = { capture: captured, upload: uploadState, key: crypto.randomUUID() }
    }
    // 响应丢失时沿用同一文件与请求身份，避免重复创建上传或候选。
    const { capture: captured, upload: uploadState, key } = pendingUpload
    const advance = () =>
      advanceUpload(uploadState, captured.blob, {
        persist: () => Promise.resolve(),
        check: () => {
          if (!valid()) throw new Error('草稿已更新')
        },
        purpose: 'page_preview',
        changedText: '页面候选预览不一致',
      })
    let uploaded = await advance()
    if (uploaded.status === 'verifying') {
      uploaded = await pollWhile(uploaded, advance, (s) => s.status === 'verifying', 25000)
    }
    if (!valid()) return
    if (uploaded.status !== 'ready' || !uploaded.assetId) {
      if (uploaded.status === 'expired' || uploaded.status === 'failed') clearPreview()
      throw new Error(uploaded.failure?.message ?? '页面预览上传校验未通过')
    }

    const body: SubmitPageCandidate = {
      schemaVersion: 1,
      stepGeneration: env.draft.stepGeneration,
      draftHash: env.draft.draftHash,
      page: conv.page,
      previewUploadId: uploaded.assetId,
      renderManifest: captured.manifest,
    }
    const receipt = (
      await api.request<PageCandidateReceipt>(
        `/tasks/${env.draft.taskId}/steps/${env.draft.stepId}/page-candidates`,
        {
          method: 'POST',
          idempotencyKey: key,
          schema: 'PageCandidateReceipt',
          ...(props.workspaceId ? { workspaceId: props.workspaceId } : {}),
          body,
        }
      )
    ).data
    if (!valid()) return
    submittedDraftHashes.add(hash)
    if (receipt.state === 'adopted' || receipt.state === 'no_changes') {
      emit('adopted')
    }
  } catch (err) {
    if (valid()) {
      if (
        err instanceof ApiError &&
        err.status === 409 &&
        err.code === 'AI_EXECUTION_REVOKED' &&
        pendingUpload &&
        resumeAttempts < 2
      ) {
        resumeAttempts++
        awaitingResume = true
        return
      }
      submitFailed.value = true
      localError.value = err instanceof Error ? err.message : '提交 AI 页面候选失败'
    }
  } finally {
    if (current === epoch) {
      busy.value = false
      scheduleNext()
    }
  }
}

watch(
  [() => nativePreview.value?.ready, () => envelope.value?.draft.draftHash, busy, loading],
  () => {
    if (
      active &&
      nativePreview.value?.ready &&
      converted.value &&
      !previewUrl.value &&
      !submitFailed.value &&
      !busy.value &&
      !loading.value &&
      envelope.value?.receipt.state === 'awaiting_conversion'
    ) {
      void captureAndSubmit()
    }
  },
  { flush: 'post' }
)

watch([() => props.task.id, () => props.deckId, () => props.workspaceId], () => {
  epoch += 1
  busy.value = false
  loading.value = false
  submittedDraftHashes = new Set<string>()
  cleanupAll()
  void pollDraft()
})

watch(
  () => props.task.state,
  () => {
    void pollDraft()
  }
)

onMounted(() => void pollDraft())
onBeforeUnmount(() => {
  active = false
  epoch += 1
  cleanupAll()
})
</script>
