<template>
  <section
    class="page-draft-panel rounded-xl border border-border bg-card p-3.5 m-2 space-y-3"
    aria-labelledby="page-draft-title"
  >
    <header class="flex items-start justify-between gap-2">
      <div>
        <h3 id="page-draft-title" class="text-sm font-semibold text-foreground">
          {{ translate('页面草稿') }}
        </h3>
        <p class="text-xs text-muted-foreground">{{ stateLabel }}</p>
      </div>
      <Button variant="outline" size="sm" :disabled="loading || busy" @click="load">{{
        translate('刷新草稿')
      }}</Button>
    </header>
    <p v-if="error" class="text-xs text-destructive font-medium" role="alert">{{ error }}</p>
    <p v-if="notice" role="status" class="text-xs text-[var(--status-success-fg)]">{{ notice }}</p>
    <p v-if="loading && !envelope" role="status" class="text-xs text-muted-foreground">
      {{ translate('正在读取后台页面草稿…') }}
    </p>
    <p v-else-if="!envelope && !error" class="text-xs text-muted-foreground">
      {{ translate('后台尚未交付完整页面草稿。') }}
    </p>
    <template v-if="envelope">
      <p class="text-xs text-muted-foreground tabular-nums">
        {{ envelope.draft.mode === 'generate' ? translate('新页面') : translate('页面修改') }} ·
        {{ envelope.draft.environment.pageSize.width }} ×
        {{ envelope.draft.environment.pageSize.height }} pt
      </p>
      <NativePagePreview
        v-if="converted && !previewUrl"
        ref="nativePreview"
        :page="converted"
        :label="translate('页面草稿的原生对象预览')"
      />
      <p v-if="converted && busy" role="status" class="text-xs text-muted-foreground">
        {{ translate('正在自动转换并写入页面…') }}
      </p>
      <img
        v-if="previewUrl"
        class="rendered-preview rounded-lg border border-border"
        :src="previewUrl"
        :alt="translate('页面草稿预览')"
      />
      <ul
        v-if="issues.length"
        class="space-y-1.5 text-xs text-destructive"
        :aria-label="translate('转换问题')"
      >
        <li v-for="(issue, index) in issues" :key="index">
          <strong>{{
            issue.localKey
              ? translate('对象 {value1}', { value1: issue.localKey })
              : translate('页面')
          }}</strong>
          <p>{{ issue.message }}</p>
        </li>
      </ul>
      <ul
        v-if="envelope.receipt.issues.length && !issues.length"
        class="space-y-1 text-xs text-destructive"
        :aria-label="translate('检查问题')"
      >
        <li v-for="(issue, index) in envelope.receipt.issues" :key="index">{{ issue.message }}</li>
      </ul>
      <div
        v-if="issues.length || pending || (converted && !previewUrl && error)"
        class="flex flex-wrap items-center gap-2"
      >
        <Button
          v-if="converted && !previewUrl && error"
          variant="outline"
          size="sm"
          :disabled="busy || loading"
          @click="renderPreview"
        >
          {{ translate('重试页面预览') }}
        </Button>
        <Button
          v-if="issues.length || pending"
          variant="outline"
          size="sm"
          :disabled="!!feedbackReason"
          :title="feedbackReason || undefined"
          @click="feedback"
        >
          {{ pending ? translate('核对原反馈') : translate('反馈转换问题') }}
        </Button>
      </div>
      <div
        v-if="
          pendingCandidate ||
          pendingPreview ||
          (envelope.receipt.state === 'awaiting_conversion' && previewUrl && error)
        "
        class="flex flex-wrap items-center gap-2"
      >
        <Button size="sm" :disabled="busy || !canSubmit" @click="submitCandidate">
          {{
            pendingCandidate || pendingPreview
              ? translate('核对并继续提交页面')
              : translate('重试提交页面')
          }}
        </Button>
        <span v-if="!canSubmit" class="text-xs text-muted-foreground">{{
          translate('当前账号缺少页面候选上传或编辑权限。')
        }}</span>
      </div>
      <p
        v-if="envelope.receipt.state === 'repair_required'"
        class="text-xs text-[var(--status-warning-fg)]"
        role="status"
      >
        {{
          envelope.receipt.issues.some((issue) => issue.field === 'preview_merge')
            ? translate('手改改变了完整画面，后台正在保留手改并重新生成页面。')
            : translate('正在修复页面问题，新草稿到达后会自动写入文稿。')
        }}
      </p>
      <p
        v-if="envelope.receipt.state === 'adopted'"
        class="text-xs font-medium text-[var(--status-success-fg)]"
        role="status"
      >
        {{ translate('页面已自动保存到当前文稿。') }}
      </p>
      <p
        v-if="!writable && !saved && envelope.receipt.state !== 'repair_required'"
        class="text-xs text-muted-foreground"
      >
        {{ translate('任务当前只读，恢复后才能提交新的转换反馈。') }}
      </p>
      <p v-if="pending" class="text-xs text-[var(--status-warning-fg)]" role="status">
        {{ translate('反馈结果待确认，已保留原请求。核对完成前不会提交新反馈。') }}
      </p>
      <p v-if="pendingCandidate" class="text-xs text-[var(--status-warning-fg)]" role="status">
        {{ translate('候选提交结果待确认，已保留原请求身份；核对完成前不会重复上传或提交。') }}
      </p>
    </template>
  </section>
</template>
<script setup lang="ts">
import { translate } from './messages'

import { recoverySession } from '../shared/recovery-storage'

import Button from '@/components/ui/Button.vue'

import {
  computed,
  onActivated,
  onBeforeUnmount,
  onDeactivated,
  onMounted,
  ref,
  shallowRef,
  watch,
} from 'vue'
import type {
  ConversionDiagnosticInput,
  PageCandidateReceipt,
  PageConversionIssue,
  PageDraftEnvelope,
  SubmitPageCandidate,
  Task,
  TaskStepList,
} from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'
import { useSession } from '../identity/session'
import { api, ApiError, isAccessDenied, isDefinitiveRejection } from '../shared/api'
import { useBackgroundPolling } from '../shared/background-polling'
import { isTaskFinished } from './task-state'
import {
  convertPageDraft,
  draftDocument,
  pageAdapterVersion,
  PageConversionError,
  type ConvertedPage,
} from './page-conversion'
import { capturePagePreview, validateDraftDigests } from './page-preview'
import NativePagePreview from './NativePagePreview.vue'
import { loadDocumentFonts } from '../editor/font-resources'
import { resumePreviewUpload } from '../shared/preview-upload'
import {
  savePreviewRecovery,
  restorePreviewRecovery,
  removePreviewRecovery,
  type PendingPreview,
} from './preview-recovery'
const props = defineProps<{ deckId: string; task: Task; workspaceId?: string }>()
const session = useSession()
const canRead = computed(() =>
  ['task.read', 'deck.read'].every((action) => session.me?.personalActions.includes(action))
)
const canWrite = computed(
  () => canRead.value && !!session.me?.personalActions.includes('deck.edit')
)
const canSubmit = computed(
  () =>
    canWrite.value &&
    ['asset.create', 'asset.owner', 'asset.read'].every((action) =>
      session.me?.personalActions.includes(action)
    )
)
const writable = computed(
  () =>
    props.task.state === 'running' ||
    (props.task.state === 'waiting' && props.task.waitReason === 'frontend_conversion')
)
const envelope = shallowRef<PageDraftEnvelope | null>(null),
  converted = shallowRef<ConvertedPage | null>(null)
const issues = ref<PageConversionIssue[]>([]),
  loading = ref(false),
  busy = ref(false),
  error = ref(''),
  notice = ref(''),
  previewUrl = ref(''),
  previewBlob = shallowRef<Blob | null>(null),
  previewManifest = shallowRef<SubmitPageCandidate['renderManifest'] | null>(null),
  recoveryKey = ref<string | null>(null)
const nativePreview = ref<InstanceType<typeof NativePagePreview> | null>(null)
interface PendingFeedback {
  taskId: string
  stepId: string
  key: string
  body: ConversionDiagnosticInput
}
const pending = shallowRef<PendingFeedback | null>(null)
interface PendingCandidate {
  taskId: string
  stepId: string
  key: string
  body: SubmitPageCandidate
}
const pendingCandidate = shallowRef<PendingCandidate | null>(null)
const pendingPreview = shallowRef<PendingPreview | null>(null)
const stateNames: Record<PageCandidateReceipt['state'], string> = {
  get awaiting_conversion() {
    return translate('正在自动转换并保存…')
  },
  get repair_required() {
    return translate('正在修复')
  },
  get adopted() {
    return translate('页面已保存')
  },
  get conflicted() {
    return translate('页面修改冲突')
  },
  get conversion_failed() {
    return translate('转换失败，等待修复')
  },
  get no_changes() {
    return translate('没有需要保存的变化')
  },
  get invalidated() {
    return translate('候选已失效')
  },
}
const stateLabel = computed(() =>
  envelope.value?.receipt.state === 'awaiting_conversion' && converted.value
    ? canSubmit.value
      ? translate('已转换，正在写入文稿…')
      : translate('已转换（当前账号只读）')
    : envelope.value
      ? stateNames[envelope.value.receipt.state]
      : translate('后台草稿可在重开会话后继续处理')
)
const saved = computed(() =>
  ['adopted', 'no_changes'].includes(envelope.value?.receipt.state ?? '')
)
const feedbackReason = computed(() => {
  if (busy.value) return translate('正在处理页面草稿，请稍候')
  if (!canWrite.value) return translate('需要文稿编辑权限')
  return !pending.value && !writable.value ? translate('任务当前只读，恢复后才能反馈') : ''
})
let epoch = 0,
  active = true,
  finalReadPending = false
// 任务结束前持续跟进后台草稿；标签页隐藏或视图停用时停表。
const polling = useBackgroundPolling({
  nextDelay: () =>
    active && canRead.value && (finalReadPending || !isTaskFinished(props.task)) ? 5000 : null,
  read: () => load(),
})
const storageKey = () =>
  `aippt:page-feedback:${session.me?.user.id}:${props.deckId}:${props.task.id}`
function persist() {
  if (pending.value) recoverySession.setItem(storageKey(), JSON.stringify(pending.value))
  else recoverySession.removeItem(storageKey())
}
function clearPreview() {
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
  previewUrl.value = ''
  previewBlob.value = null
  previewManifest.value = null
}
const fontReleases: Array<() => void> = []
function clearPage() {
  fontReleases.splice(0).forEach((release) => release())
  envelope.value = null
  converted.value = null
  issues.value = []
  clearPreview()
}
function failure(value: unknown) {
  error.value = value instanceof Error ? value.message : translate('页面草稿读取失败，请刷新重试。')
  if (isAccessDenied(value)) clearPage()
  if (value instanceof PageConversionError) clearPage()
}
async function load() {
  if (!active || !canRead.value || loading.value) return
  finalReadPending = false
  const current = epoch,
    taskId = props.task.id
  const valid = () => active && current === epoch && taskId === props.task.id && canRead.value
  loading.value = true
  error.value = ''
  polling.stop()
  try {
    const steps = (
      await api.request<TaskStepList>(`/tasks/${taskId}/steps?limit=100`, {
        schema: 'TaskStepList',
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
      clearPage()
      return
    }
    let draft: PageDraftEnvelope
    try {
      draft = (
        await api.request<PageDraftEnvelope>(`/tasks/${taskId}/steps/${step.id}/page-draft`, {
          schema: 'PageDraftEnvelope',
          workspaceId: props.workspaceId,
        })
      ).data
    } catch (value) {
      if (
        value instanceof ApiError &&
        value.status === 404 &&
        value.code === 'PAGE_DRAFT_NOT_FOUND'
      ) {
        if (valid()) clearPage()
        return
      }
      throw value
    }
    if (!valid()) return
    if (
      draft.draft.deckId !== props.deckId ||
      draft.draft.taskId !== taskId ||
      draft.draft.stepId !== step.id ||
      draft.draft.stepGeneration !== step.stepGeneration ||
      draft.draft.planVersion !== props.task.planVersion ||
      draft.receipt.taskId !== taskId ||
      draft.receipt.stepId !== step.id ||
      draft.receipt.stepGeneration !== draft.draft.stepGeneration ||
      draft.receipt.draftHash !== draft.draft.draftHash
    )
      throw new Error(translate('页面草稿与当前文稿或执行代次不一致，请刷新任务。'))
    await validateDraftDigests(draft.draft)
    if (!valid()) return
    const changed = draft.draft.draftHash !== envelope.value?.draft.draftHash
    const repairRequired = draft.receipt.state === 'repair_required'
    if (repairRequired) notice.value = ''
    // 服务器新草稿或明确失败回执证明旧候选不可采用；不能把旧提交带到修复后的画面。
    if (
      pendingCandidate.value &&
      (pendingCandidate.value.body.draftHash !== draft.draft.draftHash || repairRequired)
    )
      pendingCandidate.value = null
    if (
      pendingPreview.value &&
      (pendingPreview.value.candidate.draftHash !== draft.draft.draftHash || repairRequired)
    )
      pendingPreview.value = null
    if ((changed && envelope.value) || repairRequired) {
      await discardRecovery(session.me!.user.id)
      if (!valid()) return
    }
    persistCandidate()
    if (changed || (!previewUrl.value && (pendingPreview.value || pendingCandidate.value))) {
      clearPage()
      notice.value = ''
      // 固定环境和原字节摘要核对后才展示新代次，绝不把原始SVG插入产品DOM。
      envelope.value = draft
      try {
        await loadDocumentFonts(draftDocument(draft.draft), valid, (release) =>
          fontReleases.push(release)
        )
        if (!valid()) return
        converted.value = convertPageDraft(draft.draft)
      } catch (value) {
        if (value instanceof PageConversionError) issues.value = value.issues
        else throw value
      }
      const ownerId = session.me!.user.id
      const recovery = await restorePreviewRecovery(
        ownerId,
        props.deckId,
        taskId,
        draft.receipt,
        pendingPreview.value
      )
      if (!valid()) return
      if (recovery) {
        recoveryKey.value = recovery.candidateKey
        clearPreview()
        previewBlob.value = recovery.blob
        previewManifest.value = recovery.command.candidate.renderManifest
        previewUrl.value = URL.createObjectURL(recovery.blob)
        if (draft.receipt.state === 'awaiting_conversion' && !pendingCandidate.value) {
          pendingPreview.value = recovery.command
          persistCandidate()
        }
      }
    } else envelope.value = draft
    // 轮询也会发现另一窗口已完成采用，不能只在首次恢复时清理缓存。
    if (['adopted', 'no_changes', 'invalidated'].includes(draft.receipt.state)) {
      await discardRecovery(session.me!.user.id)
      if (!valid()) return
      if (pendingPreview.value?.candidate.draftHash === draft.receipt.draftHash)
        pendingPreview.value = null
      if (pendingCandidate.value?.body.draftHash === draft.receipt.draftHash)
        pendingCandidate.value = null
      persistCandidate()
    }
  } catch (value) {
    if (valid()) failure(value)
  } finally {
    if (current === epoch) loading.value = false
    if (valid()) polling.schedule()
  }
}
async function renderPreview() {
  if (
    busy.value ||
    !converted.value ||
    !envelope.value ||
    !nativePreview.value?.canvas ||
    !nativePreview.value.ready
  )
    return
  const current = epoch,
    hash = envelope.value.draft.draftHash
  busy.value = true
  error.value = ''
  let rendered = false
  try {
    const result = await capturePagePreview(
      nativePreview.value.canvas,
      envelope.value.draft,
      converted.value
    )
    if (!active || current !== epoch || envelope.value?.draft.draftHash !== hash || !canRead.value)
      return
    clearPreview()
    previewBlob.value = result.blob
    previewManifest.value = result.manifest
    previewUrl.value = URL.createObjectURL(result.blob)
    rendered = true
  } catch (value) {
    if (active && current === epoch && envelope.value?.draft.draftHash === hash) failure(value)
  } finally {
    if (current === epoch) busy.value = false
  }
  if (
    rendered &&
    active &&
    current === epoch &&
    envelope.value?.draft.draftHash === hash &&
    envelope.value.receipt.state === 'awaiting_conversion' &&
    canSubmit.value &&
    writable.value &&
    !pendingPreview.value &&
    !pendingCandidate.value
  )
    void submitCandidate()
}
function persistCandidate() {
  const key = storageKey()
  if (pendingCandidate.value)
    recoverySession.setItem(`${key}:candidate`, JSON.stringify(pendingCandidate.value))
  else recoverySession.removeItem(`${key}:candidate`)
  if (pendingPreview.value)
    recoverySession.setItem(`${key}:preview`, JSON.stringify(pendingPreview.value))
  else recoverySession.removeItem(`${key}:preview`)
}
async function submitCandidate() {
  if (busy.value || !canSubmit.value || (!pendingCandidate.value && !writable.value)) return
  if (
    !pendingCandidate.value &&
    !pendingPreview.value &&
    (!envelope.value || !converted.value || !previewBlob.value || !previewManifest.value)
  )
    return
  const current = epoch
  const ownerId = session.me!.user.id,
    taskId = props.task.id,
    deckId = props.deckId
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    if (!pendingCandidate.value) {
      if (!pendingPreview.value) {
        const draft = envelope.value!.draft
        const manifest = previewManifest.value!
        // 在第一次外呼前固定页面、开关、请求身份，异步上传不能读取后来的页面状态。
        pendingPreview.value = {
          createKey: crypto.randomUUID(),
          completeKey: crypto.randomUUID(),
          candidateKey: crypto.randomUUID(),
          // 页面预览是个人上传资产；任务资源范围只用于草稿/候选接口，不能传给上传接口。
          input: {
            purpose: 'page_preview',
            filename: `page-${draft.slideId}.png`,
            mimeType: 'image/png',
            sizeBytes: previewBlob.value!.size,
            sha256: manifest.previewSha256,
            visibility: 'private',
            pagePreview: {
              taskId: draft.taskId,
              stepId: draft.stepId,
              stepGeneration: draft.stepGeneration,
              draftHash: draft.draftHash,
              pageSha256: manifest.pageSha256,
            },
          },
          candidate: {
            schemaVersion: 1,
            stepGeneration: draft.stepGeneration,
            draftHash: draft.draftHash,
            page: converted.value!.page,
            renderManifest: manifest,
          },
        }
        persistCandidate()
      }
      const uploadCommand = pendingPreview.value
      const valid = () =>
        current === epoch &&
        active &&
        session.me?.user.id === ownerId &&
        props.task.id === taskId &&
        props.deckId === deckId &&
        canSubmit.value &&
        writable.value &&
        envelope.value?.draft.draftHash === uploadCommand.candidate.draftHash
      const originalBlob = previewBlob.value
      if (!originalBlob) throw new Error(translate('原页面预览尚未恢复，请刷新草稿后继续。'))
      const persistUpload = async () => {
        await savePreviewRecovery(ownerId, deckId, taskId, uploadCommand, originalBlob, valid)
        if (valid()) persistCandidate()
      }
      // 先落盘原PNG与冻结请求，再发起任何上传；存储失败不能悄悄降级成不可恢复的写入。
      await persistUpload()
      if (!valid()) return
      recoveryKey.value = uploadCommand.candidateKey
      const previewUploadId = await resumePreviewUpload(
        uploadCommand,
        originalBlob,
        persistUpload,
        valid
      )
      if (!valid()) return
      uploadCommand.assetId = previewUploadId
      await persistUpload()
      if (!valid()) return
      pendingCandidate.value = {
        taskId: uploadCommand.input.pagePreview!.taskId,
        stepId: uploadCommand.input.pagePreview!.stepId,
        key: uploadCommand.candidateKey,
        body: { ...uploadCommand.candidate, previewUploadId },
      }
      // 先持久化候选，再移除上传状态，关页时始终存在一个可恢复的原请求。
      persistCandidate()
      pendingPreview.value = null
      persistCandidate()
    }
    const command = pendingCandidate.value
    if (!command) throw new Error(translate('候选提交身份缺失，请重新生成页面预览。'))
    const result = (
      await api.request<PageCandidateReceipt>(
        `/tasks/${command.taskId}/steps/${command.stepId}/page-candidates`,
        {
          method: 'POST',
          body: command.body,
          idempotencyKey: command.key,
          schema: 'PageCandidateReceipt',
          workspaceId: props.workspaceId,
        }
      )
    ).data
    if (current !== epoch || !active) return
    if (
      result.taskId !== command.taskId ||
      result.stepId !== command.stepId ||
      result.draftHash !== command.body.draftHash ||
      result.stepGeneration !== command.body.stepGeneration
    )
      throw new Error(translate('候选提交回执与当前任务不一致，请核对上次请求。'))
    pendingCandidate.value = null
    persistCandidate()
    notice.value =
      result.state === 'adopted'
        ? translate('页面已转换并自动保存到当前文稿。')
        : result.state === 'no_changes'
          ? translate('当前页面没有需要保存的变化。')
          : translate('页面草稿已提交。')
    if (['adopted', 'no_changes'].includes(result.state)) await discardRecovery(ownerId)
    await load()
  } catch (value) {
    if (current !== epoch || !active) return
    if (isDefinitiveRejection(value)) {
      pendingCandidate.value = null
      persistCandidate()
    }
    failure(value)
  } finally {
    if (current === epoch) busy.value = false
  }
}
async function feedback() {
  if (
    busy.value ||
    !canWrite.value ||
    (!pending.value && (!writable.value || !envelope.value || !issues.value.length))
  )
    return
  const current = epoch
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    if (!pending.value) {
      const draft = envelope.value!.draft
      pending.value = {
        taskId: draft.taskId,
        stepId: draft.stepId,
        key: crypto.randomUUID(),
        body: {
          stepGeneration: draft.stepGeneration,
          draftHash: draft.draftHash,
          adapterVersion: pageAdapterVersion,
          capabilityVersion: draft.capabilityVersion,
          issues: issues.value.length ? issues.value : envelope.value!.receipt.issues,
        },
      }
      persist()
    }
    const command = pending.value
    const receipt = (
      await api.request<PageCandidateReceipt>(
        `/tasks/${command.taskId}/steps/${command.stepId}/conversion-diagnostics`,
        {
          method: 'POST',
          schema: 'PageCandidateReceipt',
          workspaceId: props.workspaceId,
          body: command.body,
          idempotencyKey: command.key,
        }
      )
    ).data
    if (current !== epoch || !active) return
    if (
      receipt.taskId !== command.taskId ||
      receipt.stepId !== command.stepId ||
      receipt.draftHash !== command.body.draftHash ||
      receipt.stepGeneration !== command.body.stepGeneration
    )
      throw new Error(translate('反馈回执与原请求不一致，请核对原反馈。'))
    pending.value = null
    persist()
    notice.value = translate('转换问题已反馈，等待后台修复。')
    await load()
  } catch (value) {
    if (current !== epoch || !active) return
    // 断连、5xx、无效回执均保留原身份；即使重开后草稿已变化，也先核对旧反馈。
    if (isDefinitiveRejection(value)) {
      pending.value = null
      persist()
    }
    failure(value)
  } finally {
    if (current === epoch) busy.value = false
  }
}
async function discardRecovery(ownerId: string) {
  const key = recoveryKey.value
  if (!key) return
  try {
    await removePreviewRecovery(ownerId, key)
    if (recoveryKey.value === key) recoveryKey.value = null
  } catch {
    notice.value += translate(' 本地预览缓存清理失败，将在退出登录时再次清理。')
  }
}
function start() {
  active = true
  try {
    const stored = JSON.parse(
      recoverySession.getItem(storageKey()) ?? 'null'
    ) as PendingFeedback | null
    pending.value =
      stored &&
      stored.taskId === props.task.id &&
      typeof stored.key === 'string' &&
      typeof stored.stepId === 'string' &&
      !publicValidator.check('ConversionDiagnosticInput', stored.body).length
        ? stored
        : null
    const previewStored = JSON.parse(
      recoverySession.getItem(`${storageKey()}:preview`) ?? 'null'
    ) as PendingPreview | null
    pendingPreview.value =
      previewStored &&
      previewStored.input?.pagePreview?.taskId === props.task.id &&
      typeof previewStored.createKey === 'string' &&
      typeof previewStored.completeKey === 'string' &&
      typeof previewStored.candidateKey === 'string' &&
      !publicValidator.check('UploadInput', previewStored.input).length &&
      !publicValidator.check('SubmitPageCandidate', {
        ...previewStored.candidate,
        previewUploadId: props.task.id,
      }).length
        ? previewStored
        : null
    const candidateStored = JSON.parse(
      recoverySession.getItem(`${storageKey()}:candidate`) ?? 'null'
    ) as PendingCandidate | null
    pendingCandidate.value =
      candidateStored &&
      candidateStored.taskId === props.task.id &&
      typeof candidateStored.key === 'string' &&
      !publicValidator.check('SubmitPageCandidate', candidateStored.body).length
        ? candidateStored
        : null
  } catch {
    pending.value = null
    pendingCandidate.value = null
    pendingPreview.value = null
    error.value = translate('本地转换反馈记录无效，请重新读取草稿。')
  }
  void load()
}
function stop() {
  active = false
  finalReadPending = false
  epoch++
  loading.value = false
  busy.value = false
  polling.stop()
  clearPreview()
}
// 逐项比较身份：任务快照每次变化都会换新的任务对象，只有任务、文稿、范围或账号真的变了才重置面板。
watch(
  [() => props.task.id, () => props.deckId, () => props.workspaceId, () => session.me?.user.id],
  () => {
    stop()
    clearPage()
    pending.value = null
    pendingCandidate.value = null
    pendingPreview.value = null
    recoveryKey.value = null
    if (canRead.value) start()
  },
  { flush: 'sync' }
)
// 终态可能在后台或旧快照读取期间到达；保留一次读取资格，下一次真正开始读取才消费。
watch(
  () => isTaskFinished(props.task),
  (finished) => {
    if (finished && active && canRead.value) {
      finalReadPending = true
      polling.resume()
    }
  }
)
watch(canRead, (allowed) => {
  if (!allowed) {
    stop()
    clearPage()
  } else start()
})
watch(
  [() => nativePreview.value?.ready, () => envelope.value?.draft.draftHash, busy, loading],
  () => {
    // 转换后自动准备实际画面，用户无需操作中间渲染步骤；失败才显示重试入口。
    if (
      active &&
      canRead.value &&
      nativePreview.value?.ready &&
      converted.value &&
      !previewUrl.value &&
      !busy.value &&
      !loading.value &&
      !error.value
    )
      void renderPreview()
  },
  { flush: 'post' }
)
onMounted(start)
onActivated(() => {
  if (!active) start()
})
onDeactivated(stop)
onBeforeUnmount(stop)
</script>
<style scoped>
.page-draft-panel {
  margin: 22px 0;
  padding: 20px;
  border: 1px solid var(--border);
  border-radius: var(--radius-xl);
  background: var(--card);
}
.draft-heading {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
}
.draft-heading h3 {
  margin: 0;
  font-size: 17px;
}
.draft-heading p {
  margin: 8px 0 0;
}
.draft-heading button {
  flex-shrink: 0;
}
.conversion-issues {
  list-style: none;
  padding: 0;
  margin: 16px 0;
}
.conversion-issues li {
  padding: 12px;
  margin-top: 8px;
  background: var(--status-warning-bg);
  border: 1px solid var(--status-warning-border);
  border-radius: var(--radius-md);
  overflow-wrap: anywhere;
}
.conversion-issues p {
  margin: 6px 0 0;
}
.draft-actions {
  margin-top: 16px;
}
.rendered-preview {
  display: block;
  width: 100%;
  margin-top: 16px;
  /* 描边不参与图像尺寸，窄资料栏里也保持原始页面比例。 */
  outline: 1px solid var(--border);
}
.pending-notice {
  padding: 12px;
  border: 1px solid var(--status-brand-border);
  border-radius: var(--radius-md);
  background: var(--status-brand-bg);
}
.review-options {
  margin: 16px 0;
  padding: 12px 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius-xl);
  background: var(--card);
}
.review-options label {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--foreground);
}
.review-options p {
  margin: 8px 0 0;
}
</style>
