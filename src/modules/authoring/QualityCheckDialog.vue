<template>
  <Dialog
    v-if="!minimized"
    open
    class="quality-check-dialog max-w-2xl"
    labelledby="quality-check-title"
    :trigger="trigger"
    @dismiss="busy || close()"
  >
    <header class="flex items-start justify-between gap-4 pb-4 border-b border-border">
      <div>
        <h2
          id="quality-check-title"
          tabindex="-1"
          class="text-lg font-semibold text-foreground focus:outline-none"
        >
          检查已保存版本
        </h2>
        <p class="mt-0.5 text-xs text-muted-foreground">当前已保存版本 · 整份文稿</p>
      </div>
      <Button variant="outline" size="sm" :disabled="busy" @click="close">关闭</Button>
    </header>

    <div class="flex-1 min-h-0 overflow-y-auto py-4 space-y-4">
      <p class="text-xs text-muted-foreground leading-relaxed">
        检查结果只针对当前已保存版本，后续编辑不会覆盖这次结果。检查期间不会修改正文。
      </p>
      <Alert v-if="error" tone="error">{{ error }}</Alert>
      <p v-if="notice" role="status" class="text-xs text-[var(--status-success-fg)]">
        {{ notice }}
      </p>

      <form v-if="!accepted" class="space-y-4" @submit.prevent="submit">
        <fieldset class="space-y-3 border-0 p-0 m-0" :disabled="busy || !!pending || !canSubmit">
          <legend class="text-sm font-medium text-foreground mb-2">检查项目</legend>
          <div class="grid gap-2.5">
            <Checkbox
              v-for="item in checkOptions"
              :key="item.value"
              :model-value="checks.includes(item.value)"
              :disabled="busy || !!pending || !canSubmit"
              class="items-start rounded-xl border border-border p-3 hover:bg-secondary transition-colors"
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
          <span class="text-xs text-muted-foreground">至少选择一项检查。</span>
          <Button
            type="submit"
            :loading="busy"
            :disabled="busy || !checks.length || !canSubmit"
            :title="submitReason || undefined"
          >
            {{ busy ? '正在提交…' : pending ? '核对原检查请求' : '开始检查' }}
          </Button>
        </footer>
        <section
          v-if="canAccess && (history.items.length || history.busy || history.error)"
          class="space-y-2.5 border-t border-border pt-4"
          aria-label="过往内容检查记录"
        >
          <div class="flex items-center justify-between gap-2">
            <h3 class="text-sm font-semibold text-foreground">过往检查记录</h3>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              :disabled="history.busy || !canAccess"
              @click="history.reload()"
            >
              刷新历史
            </Button>
          </div>
          <Alert v-if="history.error" tone="error">{{ history.error }}</Alert>
          <p
            v-else-if="history.busy && !history.items.length"
            class="text-xs text-muted-foreground"
          >
            正在加载检查历史…
          </p>
          <ul v-if="history.items.length" class="space-y-2 text-xs">
            <li
              v-for="entry in history.items"
              :key="entry.id"
              class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-secondary/70 px-3 py-2"
            >
              <div class="space-y-0.5">
                <span class="font-medium text-foreground">
                  {{ statusName(entry.status) }} · {{ entry.findingCount }} 项问题
                  <template v-if="entry.stale">（已过期）</template>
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
                查看结果
              </Button>
            </li>
          </ul>
          <LoadMoreButton
            v-if="history.nextCursor"
            :disabled="history.busy"
            @click="history.more()"
          >
            加载更多检查记录
          </LoadMoreButton>
        </section>
      </form>

      <section v-else class="space-y-4" aria-live="polite">
        <div class="flex items-center justify-between gap-3">
          <div>
            <h3 class="text-base font-semibold text-foreground">
              {{ result ? statusName(result.status) : '检查任务已受理' }}
            </h3>
            <p class="text-xs text-muted-foreground font-mono">任务 {{ accepted.taskId }}</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <Button variant="ghost" size="sm" :disabled="busy || !!pending" @click="returnToSetup">
              发起新的检查
            </Button>
            <Button variant="outline" size="sm" :disabled="busy || !canRead" @click="readResult()">
              {{ busy ? '正在读取…' : '刷新结果' }}
            </Button>
          </div>
        </div>

        <Alert v-if="result?.stale" tone="info" live-role="status">
          这次结果对应旧版本，当前正文已有新保存内容，请重新发起检查。
        </Alert>

        <dl
          v-if="result"
          class="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl border border-border bg-secondary p-3.5 text-center"
        >
          <div>
            <dt class="text-xs text-muted-foreground">问题总数</dt>
            <dd class="mt-0.5 text-lg font-semibold tabular-nums text-foreground">
              {{ result.findingCount }}
            </dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">阻断问题</dt>
            <dd class="mt-0.5 text-lg font-semibold tabular-nums text-destructive">
              {{ result.blockingCount }}
            </dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">已完成项目</dt>
            <dd class="mt-0.5 text-lg font-semibold tabular-nums text-foreground">
              {{ result.completedChecks.length }}
            </dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">失败项目</dt>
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
              建议：{{ finding.suggestion }}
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
                查看位置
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
          展开全部问题（{{ result.findings.length }}）
        </Button>
        <p
          v-else-if="result?.status === 'completed' && result.findingCount === 0"
          class="text-xs text-muted-foreground"
        >
          当前版本没有返回内容问题。
        </p>
        <p
          v-else-if="result?.status === 'completed' && !result.findings?.length"
          class="text-xs text-muted-foreground"
        >
          已发现 {{ result.findingCount }} 条问题，但详情暂未随摘要返回，请刷新结果。
        </p>
        <Alert v-if="result?.error" tone="error">{{ result.error.message }}</Alert>
        <p class="text-xs text-muted-foreground">检查结果可在任务中心继续查看任务状态。</p>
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
    返回检查结果（{{ result?.findingCount ?? 0 }}）
  </Button>
</template>

<script setup lang="ts">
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
import { useAppendList } from '../shared/cursor-list'
import { formatDateTime } from '../shared/format'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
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
  { value: 'narrative', label: '叙事结构', description: '检查标题、层次和重复表达。' },
  { value: 'terminology', label: '术语与单位', description: '检查术语、数字和单位是否一致。' },
  { value: 'evidence', label: '证据支持', description: '检查关键结论是否有可追溯来源。' },
  // 该项执行原生文稿结构校验，说明必须与服务端能力一致，避免承诺语义冲突检查。
  {
    value: 'consistency',
    label: '结构一致性',
    description: '检查页面、对象及表格和图表的数据关系。',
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
  useAppendList<QualityCheck>({
    canRead: () => canAccess.value,
    key: (item) => item.id,
    failureText: '历史检查记录读取失败。',
    dropOnFailure: isAccessDenied,
    async read(cursor) {
      const { data } = await api.request<QualityCheckList>(
        `/decks/${props.deckId}/quality-checks?limit=10${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
        { schema: 'QualityCheckList' }
      )
      return data
    },
  })
)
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
  if (canAccess.value) void history.reload()
}
const submitReason = computed(() => {
  if (!canSubmit.value) return '需要内容检查权限'
  return checks.value.length ? '' : '至少选择一项检查'
})
const visibleFindings = computed(() => {
  const findings = result.value?.findings ?? []
  return showAllFindings.value ? findings : findings.slice(0, 8)
})

function statusName(status: QualityCheck['status']) {
  return {
    queued: '排队等待检查',
    running: '正在检查',
    completed: '检查完成',
    partial: '部分完成',
    failed: '检查失败',
    canceled: '检查已取消',
  }[status]
}

function severityName(severity: 'info' | 'warning' | 'blocking') {
  return { info: '提示', warning: '建议', blocking: '阻断' }[severity]
}

watch(canAccess, (allowed) => {
  if (allowed) return
  // 撤权后清除私有结果；保留原任务和未知请求身份，恢复时只能显式核对。
  generation++
  polling.stop()
  history.clear()
  following = false
  result.value = null
  showAllFindings.value = false
  busy.value = false
  notice.value = ''
  error.value = '当前账号没有读取检查结果的权限，请恢复权限后刷新原检查。'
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
        history.clear()
        showAllFindings.value = false
        notice.value = ''
        following = false
      } else delay = 5000
      error.value =
        failure instanceof ApiError && failure.status === 403
          ? '当前账号没有读取检查结果的权限。'
          : failure instanceof Error
            ? failure.message
            : '检查结果读取失败，请稍后重试。'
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
    error.value = '当前账号身份已变化，请关闭弹窗后重新进入。'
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
      error.value = failure instanceof Error ? failure.message : '检查请求未能保存，已停止提交。'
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
    notice.value = '检查已受理。'
    try {
      removeQualityCheckRequest(request)
    } catch {
      // 已受理回执优先保留在界面；清理失败只会让同键重放再次取得同一任务。
      notice.value += ' 本地恢复记录暂未清理，请检查浏览器存储。'
    }
  } catch (failure) {
    if (current !== generation || !canAccess.value) return
    // 只有明确的 4xx 才能证明未受理；网络断连、5xx 和限流必须保留原请求身份。
    if (isDefinitiveRejection(failure)) {
      try {
        removeQualityCheckRequest(request)
        pending.value = null
        notice.value = '原检查请求已被明确拒绝，可修改检查项后重新提交。'
      } catch {
        notice.value = '原检查请求已被明确拒绝，但本地恢复记录清理失败。'
      }
    }
    if (active.value)
      error.value =
        failure instanceof Error ? failure.message : '检查未受理，请保留当前版本后重试。'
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
  if (canAccess.value) void history.reload()
  try {
    const saved = readQualityCheckRequest(ownerId, props.deckId, props.deckVersionId)
    if (!saved) return
    checks.value = [...saved.body.checks]
    pending.value = saved
    notice.value = '上次检查请求的结果尚未确认，将使用原请求身份继续核对。'
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : '本地内容检查恢复记录读取失败。'
  }
})

onBeforeUnmount(() => {
  active.value = false
  history.clear()
  generation++
})
</script>
