<template>
  <Dialog
    v-if="!minimized"
    open
    size="lg"
    class="quality-check-dialog"
    labelledby="quality-check-title"
    :trigger="trigger"
    @dismiss="busy || close()"
  >
    <header class="flex items-start justify-between gap-4 pb-4 border-b border-border">
      <div>
        <DialogTitle
          as="h2"
          id="quality-check-title"
          tabindex="-1"
          class="text-lg font-semibold text-foreground focus:outline-none"
        >
          {{ translate('quality.title') }}
        </DialogTitle>
        <p class="mt-0.5 text-xs text-muted-foreground">{{ translate('quality.savedDeck') }}</p>
      </div>
      <Button variant="outline" size="sm" :disabled="busy" @click="close">{{
        translate('quality.close')
      }}</Button>
    </header>

    <div class="py-4 space-y-4">
      <p class="text-xs text-muted-foreground leading-relaxed">
        {{ translate('quality.description') }}
      </p>
      <Alert v-if="error" tone="error">{{ error }}</Alert>
      <p v-if="notice" role="status" class="text-xs text-[var(--status-success-fg)]">
        {{ notice }}
      </p>

      <form v-if="!accepted" class="space-y-4" @submit.prevent="submit">
        <fieldset class="space-y-3 border-0 p-0 m-0" :disabled="busy || !!pending || !canSubmit">
          <legend class="text-sm font-medium text-foreground mb-2">
            {{ translate('quality.categories') }}
          </legend>
          <div class="grid gap-2.5">
            <Checkbox
              v-for="item in checkOptions"
              :key="item.value"
              :model-value="checks.includes(item.value)"
              :disabled="busy || !!pending || !canSubmit"
              class="items-start rounded-lg border border-border p-3 hover:bg-secondary/45 hover:border-foreground/25 transition-colors"
              @update:model-value="toggleCheck(item.value, Boolean($event))"
            >
              <span class="grid gap-0.5">
                <strong class="text-sm font-medium text-foreground">{{ item.label }}</strong>
                <small class="text-xs text-muted-foreground">{{ item.description }}</small>
              </span>
            </Checkbox>
          </div>
        </fieldset>
        <footer class="flex items-center justify-between gap-3 pt-2 border-t border-border/70">
          <span class="text-xs text-muted-foreground">{{ translate('quality.selectOne') }}</span>
          <Button
            type="submit"
            :loading="busy"
            :disabled="busy || !checks.length || !canSubmit"
            :title="submitReason || undefined"
          >
            {{
              busy
                ? translate('quality.submitting')
                : pending
                  ? translate('quality.reconcile')
                  : translate('quality.start')
            }}
          </Button>
        </footer>
        <section
          v-if="canAccess && (history.items.length || history.busy || history.error)"
          class="space-y-2.5 border-t border-border pt-4"
          :aria-label="translate('quality.history')"
        >
          <div class="flex items-center justify-between gap-2">
            <h3 class="text-sm font-semibold text-foreground">
              {{ translate('quality.historyHeading') }}
            </h3>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              :disabled="history.busy || !canAccess"
              @click="history.load()"
            >
              {{ translate('quality.refreshHistory') }}
            </Button>
          </div>
          <Alert v-if="history.error" tone="error">{{ history.error }}</Alert>
          <p
            v-else-if="history.busy && !history.items.length"
            class="text-xs text-muted-foreground"
          >
            {{ translate('quality.loadingHistory') }}
          </p>
          <ul v-if="history.items.length" class="space-y-2 text-xs">
            <li
              v-for="entry in history.items"
              :key="entry.id"
              class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2"
            >
              <div class="space-y-0.5">
                <span class="font-medium text-foreground">
                  {{ statusName(entry.status) }} ·
                  {{ translate('quality.findingCount', { count: entry.findingCount }) }}
                  <template v-if="entry.stale">{{ translate('quality.stale') }}</template>
                </span>
                <p v-if="entry.createdAt" class="text-muted-foreground tabular-nums">
                  {{ formatDateTime(entry.createdAt) }}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                :disabled="busy || !!pending"
                @click="openHistoryCheck(entry)"
              >
                {{ translate('quality.viewResult') }}
              </Button>
            </li>
          </ul>
          <CursorPager
            id="quality-history-page-size"
            :page="history.pageIndex + 1"
            :count="history.items.length"
            :total="history.total"
            :size="history.limit"
            :has-next="!!history.nextCursor"
            :disabled="history.busy"
            @size="resizeHistory"
            @first="history.first"
            @previous="history.previous"
            @next="history.next"
          />
        </section>
      </form>

      <section v-else class="space-y-4" aria-live="polite">
        <div class="flex items-center justify-between gap-3">
          <div>
            <h3 class="text-base font-semibold text-foreground">
              {{ result ? statusName(result.status) : translate('quality.accepted') }}
            </h3>
            <p class="text-xs text-muted-foreground font-mono">
              {{ translate('quality.task', { id: accepted.taskId }) }}
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <Button variant="ghost" size="sm" :disabled="busy || !!pending" @click="returnToSetup">
              {{ translate('quality.newCheck') }}
            </Button>
            <Button variant="outline" size="sm" :disabled="busy || !canRead" @click="readResult()">
              {{ busy ? translate('quality.reading') : translate('quality.refreshResult') }}
            </Button>
          </div>
        </div>

        <Alert v-if="result?.stale" tone="info" live-role="status">
          {{ translate('quality.oldVersion') }}
        </Alert>

        <dl
          v-if="result"
          class="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl border border-border bg-background/70 p-3.5 text-center"
        >
          <div>
            <dt class="text-xs text-muted-foreground">{{ translate('quality.totalFindings') }}</dt>
            <dd class="mt-0.5 text-lg font-semibold tabular-nums text-foreground">
              {{ result.findingCount }}
            </dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">
              {{ translate('quality.blockingFindings') }}
            </dt>
            <dd class="mt-0.5 text-lg font-semibold tabular-nums text-destructive">
              {{ result.blockingCount }}
            </dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">
              {{ translate('quality.completedChecks') }}
            </dt>
            <dd class="mt-0.5 text-lg font-semibold tabular-nums text-foreground">
              {{ result.completedChecks.length }}
            </dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">{{ translate('quality.failedChecks') }}</dt>
            <dd class="mt-0.5 text-lg font-semibold tabular-nums text-foreground">
              {{ result.failedChecks.length }}
            </dd>
          </div>
        </dl>

        <ul v-if="visibleFindings.length" class="finding-list space-y-2.5">
          <li
            v-for="finding in visibleFindings"
            :key="finding.id"
            class="rounded-xl border border-border bg-card p-3.5 space-y-1.5 text-sm"
          >
            <div class="flex items-start gap-2">
              <strong class="shrink-0 text-xs font-semibold text-[var(--status-brand-fg)]">{{
                severityName(finding.severity)
              }}</strong>
              <span class="text-foreground">{{ finding.message }}</span>
            </div>
            <p v-if="finding.suggestion" class="text-xs text-muted-foreground">
              {{ translate('quality.suggestion', { suggestion: finding.suggestion }) }}
            </p>
            <div class="flex items-center justify-between gap-2 pt-1">
              <span class="text-xs text-muted-foreground">{{
                locations.get(finding.id)?.label
              }}</span>
              <Button
                v-if="locations.get(finding.id)?.available"
                variant="outline"
                size="sm"
                :disabled="busy || !canAccess || !canLocate"
                @click="locate(finding)"
              >
                {{ translate('quality.viewLocation') }}
              </Button>
            </div>
          </li>
        </ul>

        <Button
          v-if="result && result.findings && result.findings.length > 8 && !showAllFindings"
          variant="outline"
          size="sm"
          class="findings-toggle"
          :disabled="busy"
          @click="showAllFindings = true"
        >
          {{ translate('quality.expandFindings', { count: result.findings.length }) }}
        </Button>
        <p
          v-else-if="result?.status === 'completed' && result.findingCount === 0"
          class="text-xs text-muted-foreground"
        >
          {{ translate('quality.noFindings') }}
        </p>
        <p
          v-else-if="result?.status === 'completed' && !result.findings?.length"
          class="text-xs text-muted-foreground"
        >
          {{ translate('quality.missingDetails', { count: result.findingCount }) }}
        </p>
        <Alert v-if="result?.error" tone="error">{{ result.error.message }}</Alert>
        <p class="text-xs text-muted-foreground">{{ translate('quality.taskCenterHint') }}</p>
      </section>
    </div>
  </Dialog>
  <Button
    v-if="minimized && canAccess"
    variant="outline"
    size="sm"
    class="quality-return fixed bottom-12 right-6 z-40 border-[var(--status-brand-border)] shadow-[0_8px_24px_rgba(0,0,0,0.08)]"
    @click="reopen"
  >
    {{ translate('quality.returnResults', { count: result?.findingCount ?? 0 }) }}
  </Button>
</template>

<script setup lang="ts">
import { DialogTitle } from 'reka-ui'
import { translate } from './quality-messages'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Checkbox from '@/components/ui/Checkbox.vue'
import Dialog from '@/components/ui/Dialog.vue'

import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import type {
  Accepted,
  DocumentModel,
  Finding,
  QualityCheck,
  QualityCheckList,
  QualityInput,
} from '@aippt/protocol/types'
import { findingLocation } from './finding-location'
import { api, ApiError, isAccessDenied, isDefinitiveRejection } from '../shared/api'
import { useBackgroundPolling } from '../shared/background-polling'
import { useCursorList } from '../shared/cursor-list'
import { formatDateTime } from '../shared/format'
import CursorPager from '../ui/CursorPager.vue'
import { useSession } from '../identity/session'
import {
  readQualityCheckRequest,
  removeQualityCheckRequest,
  saveQualityCheckRequest,
  type QualityCheckRequest,
} from './quality-check-recovery'

const props = defineProps<{
  deckId: string
  deckVersionId: string
  trigger: HTMLElement | null
  model?: DocumentModel
  canLocate?: boolean
}>()
const emit = defineEmits<{ close: []; locate: [finding: Finding] }>()
const minimized = ref(false)
// 位置说明要为整份正文建索引：按当前列出的问题各算一次，模板和定位入口共用。
const locations = computed(
  () =>
    new Map(
      visibleFindings.value.map(
        (finding) =>
          [
            finding.id,
            findingLocation(finding, props.model, props.deckVersionId, result.value?.stale),
          ] as const
      )
    )
)
function locate(finding: Finding) {
  if (!canAccess.value || !props.canLocate || !locations.value.get(finding.id)?.available) return
  minimized.value = true
  emit('locate', finding)
}
function reopen() {
  minimized.value = false
}
const session = useSession()
const ownerId = session.me?.user.id ?? ''

type Check = QualityInput['checks'][number]
const checkOptions: Array<{ value: Check; label: string; description: string }> = [
  {
    value: 'narrative',
    get label() {
      return translate('quality.narrative')
    },
    get description() {
      return translate('quality.narrativeDescription')
    },
  },
  {
    value: 'terminology',
    get label() {
      return translate('quality.terminology')
    },
    get description() {
      return translate('quality.terminologyDescription')
    },
  },
  {
    value: 'evidence',
    get label() {
      return translate('quality.evidence')
    },
    get description() {
      return translate('quality.evidenceDescription')
    },
  },
  // 该项执行原生文稿结构校验，说明必须与服务端能力一致，避免承诺语义冲突检查。
  {
    value: 'consistency',
    get label() {
      return translate('quality.consistency')
    },
    get description() {
      return translate('quality.consistencyDescription')
    },
  },
]
const allChecks = checkOptions.map((item) => item.value)
const checks = ref<Check[]>([...allChecks])
function toggleCheck(value: Check, checked: boolean) {
  if (checked) {
    if (!checks.value.includes(value)) checks.value = [...checks.value, value]
  } else {
    checks.value = checks.value.filter((item) => item !== value)
  }
}
const accepted = ref<Accepted | null>(null)
const result = ref<QualityCheck | null>(null)
const pending = ref<QualityCheckRequest | null>(null)
const showAllFindings = ref(false)
const busy = ref(false)
const error = ref('')
const notice = ref('')
const active = ref(true)
let generation = 0
// 受理后一直跟进到终态：手动刷新和临时失败都不会让自动读取停下来。
let following = false,
  // 临时读取失败后放慢跟进，读到结果再恢复。
  pollDelay = 1800
const polling = useBackgroundPolling({
  nextDelay: () => (following && canRead.value ? pollDelay : null),
  read: () => readResult(true),
})
const canAccess = computed(
  () =>
    active.value &&
    session.me?.user.id === ownerId &&
    ['deck.read', 'quality.read'].every((action) => session.me?.personalActions.includes(action))
)
const canRead = computed(() => canAccess.value && !!accepted.value)
const canSubmit = computed(
  () => canAccess.value && !!session.me?.personalActions.includes('quality.run')
)
const history = reactive(
  useCursorList<QualityCheck>({
    canRead: () => canAccess.value,
    get failureText() {
      return translate('quality.historyReadFailed')
    },
    keepOnFailure: (failure) => !isAccessDenied(failure),
    async read(cursor, limit) {
      const params = new URLSearchParams({ limit: String(limit) })
      if (cursor) params.set('cursor', cursor)
      const { data } = await api.request<QualityCheckList>(
        `/decks/${props.deckId}/quality-checks?${params}`,
        { schema: 'QualityCheckList' }
      )
      return data
    },
  })
)
function resizeHistory(nextLimit: number) {
  history.limit = nextLimit
  history.resetPage()
}
function openHistoryCheck(entry: QualityCheck) {
  // 原请求的结果待核对时，保留它的表单和原幂等键。
  if (!canAccess.value || busy.value || pending.value) return
  polling.stop()
  following = false
  showAllFindings.value = false
  notice.value = ''
  error.value = ''
  accepted.value = {
    requestId: entry.id,
    taskId: entry.taskId,
    resourceId: entry.id,
    statusUrl: `/api/v1/tasks/${entry.taskId}`,
    resourceUrl: `/api/v1/quality-checks/${entry.id}`,
  }
  result.value = entry
  void readResult(false)
}
function returnToSetup() {
  if (busy.value) return
  generation++
  polling.stop()
  following = false
  accepted.value = null
  result.value = null
  showAllFindings.value = false
  notice.value = ''
  error.value = ''
  if (canAccess.value) void history.load()
}
const submitReason = computed(() => {
  if (!canSubmit.value) return translate('quality.permission')
  return checks.value.length ? '' : translate('quality.selectRequired')
})
const visibleFindings = computed(() => {
  const findings = result.value?.findings ?? []
  return showAllFindings.value ? findings : findings.slice(0, 8)
})

function statusName(status: QualityCheck['status']) {
  return {
    get queued() {
      return translate('quality.status.queued')
    },
    get running() {
      return translate('quality.status.running')
    },
    get completed() {
      return translate('quality.status.completed')
    },
    get partial() {
      return translate('quality.status.partial')
    },
    get failed() {
      return translate('quality.status.failed')
    },
    get canceled() {
      return translate('quality.status.canceled')
    },
  }[status]
}

function severityName(severity: 'info' | 'warning' | 'blocking') {
  return {
    get info() {
      return translate('quality.severity.info')
    },
    get warning() {
      return translate('quality.severity.warning')
    },
    get blocking() {
      return translate('quality.severity.blocking')
    },
  }[severity]
}

watch(canAccess, (allowed) => {
  if (allowed) return
  // 撤权后清除私有结果；保留原任务和未知请求身份，恢复时只能显式核对。
  generation++
  polling.stop()
  history.restart()
  following = false
  result.value = null
  showAllFindings.value = false
  busy.value = false
  notice.value = ''
  error.value = translate('quality.readDenied')
})

async function readResult(quiet = false) {
  if (!canRead.value || busy.value) return
  const current = ++generation
  polling.stop()
  // 自动跟进不占用“正在读取”，也不撤下上一次的失败说明；读到结果才撤下。
  if (!quiet) {
    busy.value = true
    error.value = ''
  }
  let delay = 1800
  try {
    const checkId = accepted.value!.resourceId
    const response = await api.request<QualityCheck>(`/quality-checks/${checkId}`, {
      schema: 'QualityCheck',
    })
    if (current !== generation || !canRead.value) return
    result.value = response.data
    error.value = ''
    following = ['queued', 'running'].includes(response.data.status)
  } catch (failure) {
    if (current === generation && canRead.value) {
      if (isAccessDenied(failure)) {
        // 明确失去访问资格后不能继续展示旧详情；临时服务故障仍保留已读结果。
        result.value = null
        history.restart()
        showAllFindings.value = false
        notice.value = ''
        following = false
      } else delay = 5000
      error.value =
        failure instanceof ApiError && failure.status === 403
          ? translate('quality.resultReadDenied')
          : failure instanceof Error
            ? failure.message
            : translate('quality.resultReadFailed')
    }
  } finally {
    if (current === generation && active.value) {
      if (!quiet) busy.value = false
      pollDelay = delay
      polling.schedule()
    }
  }
}

async function submit() {
  if (busy.value || !checks.value.length || !canSubmit.value) return
  if (!ownerId) {
    error.value = translate('quality.identityChanged')
    return
  }
  let request = pending.value
  if (!request) {
    try {
      const body: QualityInput = {
        deckVersionId: props.deckVersionId,
        target: { scope: 'deck' },
        checks: [...checks.value],
      }
      request = {
        version: 1,
        ownerId,
        deckId: props.deckId,
        deckVersionId: props.deckVersionId,
        key: crypto.randomUUID(),
        body,
      }
      saveQualityCheckRequest(request, () => active.value)
      pending.value = request
    } catch (failure) {
      error.value =
        failure instanceof Error ? failure.message : translate('quality.requestNotSaved')
      return
    }
  }
  busy.value = true
  const current = ++generation
  error.value = ''
  notice.value = ''
  try {
    const response = await api.request<Accepted>(`/decks/${props.deckId}/quality-checks`, {
      method: 'POST',
      body: request.body,
      idempotencyKey: request.key,
      schema: 'Accepted',
    })
    if (current !== generation || !canAccess.value) return
    accepted.value = response.data
    pending.value = null
    showAllFindings.value = false
    // 受理说明会持续保留；进度由实时结果标题表达，避免终态仍显示正在读取。
    notice.value = translate('quality.acceptedNotice')
    try {
      removeQualityCheckRequest(request)
    } catch {
      // 已受理回执优先保留在界面；清理失败只会让同键重放再次取得同一任务。
      notice.value += ` ${translate('quality.recoveryCleanupFailed')}`
    }
  } catch (failure) {
    if (current !== generation || !canAccess.value) return
    // 只有明确的 4xx 才能证明未受理；网络断连、5xx 和限流必须保留原请求身份。
    if (isDefinitiveRejection(failure)) {
      try {
        removeQualityCheckRequest(request)
        pending.value = null
        notice.value = translate('quality.rejectedNotice')
      } catch {
        notice.value = translate('quality.rejectedCleanupFailed')
      }
    }
    if (active.value)
      error.value = failure instanceof Error ? failure.message : translate('quality.notAccepted')
  } finally {
    if (current === generation && active.value) busy.value = false
  }
  if (current === generation && accepted.value) {
    following = true
    await readResult(true)
  }
}

function close() {
  active.value = false
  generation++
  polling.stop()
  emit('close')
}

onMounted(() => {
  if (canAccess.value) void history.load()
  try {
    const saved = readQualityCheckRequest(ownerId, props.deckId, props.deckVersionId)
    if (!saved) return
    checks.value = [...saved.body.checks]
    pending.value = saved
    notice.value = translate('quality.pendingNotice')
  } catch (failure) {
    error.value =
      failure instanceof Error ? failure.message : translate('quality.recoveryReadFailed')
  }
})

onBeforeUnmount(() => {
  active.value = false
  history.restart()
  generation++
})
</script>
