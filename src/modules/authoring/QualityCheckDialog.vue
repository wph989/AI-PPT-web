<template>
  <dialog
    ref="dialog"
    class="quality-check-dialog resource-dialog"
    aria-labelledby="quality-check-title"
    @cancel.prevent="close"
  >
    <header>
      <div>
        <h2 id="quality-check-title" ref="heading" tabindex="-1">检查已保存版本</h2>
        <p class="muted">固定版本 {{ deckVersionId }} · 整份文稿</p>
      </div>
      <ElButton native-type="button" :disabled="busy" @click="close">关闭</ElButton>
    </header>

    <p class="muted">
      检查结果只针对当前已保存版本，后续编辑不会覆盖这次结果。检查期间不会修改正文。
    </p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>

    <form v-if="!accepted" @submit.prevent="submit">
      <fieldset :disabled="busy || !!pending || !canSubmit">
        <legend>检查项目</legend>
        <label v-for="item in checkOptions" :key="item.value" class="check-option">
          <input v-model="checks" type="checkbox" :value="item.value" />
          <span>
            <strong>{{ item.label }}</strong>
            <small>{{ item.description }}</small>
          </span>
        </label>
      </fieldset>
      <footer>
        <span class="muted">至少选择一项检查。</span>
        <ElButton
          type="primary"
          class="primary"
          native-type="submit"
          :disabled="busy || !checks.length || !canSubmit"
        >
          {{ busy ? '正在提交…' : pending ? '核对原检查请求' : '开始检查' }}
        </ElButton>
      </footer>
    </form>

    <section v-else class="quality-result" aria-live="polite">
      <div class="result-heading">
        <div>
          <h3>{{ result ? statusName(result.status) : '检查任务已受理' }}</h3>
          <p class="muted">任务 {{ accepted.taskId }}</p>
        </div>
        <ElButton native-type="button" :disabled="busy || !canRead" @click="readResult(false)">
          {{ busy ? '正在读取…' : '刷新结果' }}
        </ElButton>
      </div>
      <p v-if="result?.stale" class="design-notice" role="status">
        这次结果对应旧版本，当前正文已有新保存内容，请重新发起检查。
      </p>
      <dl v-if="result" class="result-summary">
        <div>
          <dt>问题总数</dt>
          <dd>{{ result.findingCount }}</dd>
        </div>
        <div>
          <dt>阻断问题</dt>
          <dd>{{ result.blockingCount }}</dd>
        </div>
        <div>
          <dt>已完成项目</dt>
          <dd>{{ result.completedChecks.length }}</dd>
        </div>
        <div>
          <dt>失败项目</dt>
          <dd>{{ result.failedChecks.length }}</dd>
        </div>
      </dl>
      <ul v-if="visibleFindings.length" class="finding-list">
        <li v-for="finding in visibleFindings" :key="finding.id">
          <strong>{{ severityName(finding.severity) }}</strong>
          <span>{{ finding.message }}</span>
          <p v-if="finding.suggestion" class="finding-suggestion">建议：{{ finding.suggestion }}</p>
          <div class="finding-location">
            <span class="muted">{{ location(finding).label }}</span>
            <ElButton
              v-if="location(finding).available"
              native-type="button"
              :disabled="busy || !canAccess || !canLocate"
              @click="locate(finding)"
            >
              查看位置
            </ElButton>
          </div>
        </li>
      </ul>
      <ElButton
        v-if="result && result.findings && result.findings.length > 8 && !showAllFindings"
        native-type="button"
        class="findings-toggle"
        :disabled="busy"
        @click="showAllFindings = true"
      >
        展开全部问题（{{ result.findings.length }}）
      </ElButton>
      <p v-else-if="result?.status === 'completed' && result.findingCount === 0" class="muted">
        当前版本没有返回内容问题。
      </p>
      <p v-else-if="result?.status === 'completed' && !result.findings?.length" class="muted">
        已发现 {{ result.findingCount }} 条问题，但详情暂未随摘要返回，请刷新结果。
      </p>
      <p v-if="result?.error" class="error" role="alert">{{ result.error.message }}</p>
      <p class="muted">检查结果可在任务中心继续查看任务状态。</p>
    </section>
  </dialog>
  <ElButton
    v-if="minimized && canAccess"
    native-type="button"
    class="quality-return"
    @click="reopen"
  >
    返回检查结果（{{ result?.findingCount ?? 0 }}）
  </ElButton>
</template>

<script setup lang="ts">
import { ElButton } from 'element-plus'

import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type {
  Accepted,
  DocumentModel,
  Finding,
  QualityCheck,
  QualityInput,
} from '@aippt/protocol/types'
import { findingLocation } from './finding-location'
import { api, ApiError } from '../shared/api'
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
const location = (finding: Finding) =>
  findingLocation(finding, props.model, props.deckVersionId, result.value?.stale)
function locate(finding: Finding) {
  if (!canAccess.value || !props.canLocate || !location(finding).available) return
  minimized.value = true
  dialog.value?.close()
  emit('locate', finding)
}
function reopen() {
  minimized.value = false
  dialog.value?.showModal()
  heading.value?.focus()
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
const dialog = ref<HTMLDialogElement>()
const heading = ref<HTMLElement>()
const accepted = ref<Accepted | null>(null)
const result = ref<QualityCheck | null>(null)
const pending = ref<QualityCheckRequest | null>(null)
const showAllFindings = ref(false)
const busy = ref(false)
const error = ref('')
const notice = ref('')
const active = ref(true)
let generation = 0

const pollTimer = ref<ReturnType<typeof setTimeout>>()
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

function clearPoll() {
  if (pollTimer.value) clearTimeout(pollTimer.value)
  pollTimer.value = undefined
}

watch(canAccess, (allowed) => {
  if (allowed) return
  // 撤权后清除私有结果；保留原任务和未知请求身份，恢复时只能显式核对。
  generation++
  clearPoll()
  result.value = null
  showAllFindings.value = false
  busy.value = false
  notice.value = ''
  error.value = '当前账号没有读取检查结果的权限，请恢复权限后刷新原检查。'
})

async function readResult(schedule = false) {
  if (!canRead.value || busy.value) return
  const current = ++generation
  clearPoll()
  busy.value = true
  error.value = ''
  try {
    const checkId = accepted.value!.resourceId
    const response = await api.request<QualityCheck>(`/quality-checks/${checkId}`, {
      schema: 'QualityCheck',
    })
    if (current !== generation || !canRead.value) return
    result.value = response.data
    if (schedule && ['queued', 'running'].includes(response.data.status)) {
      clearPoll()
      pollTimer.value = setTimeout(() => void readResult(true), 1800)
    }
  } catch (failure) {
    if (current === generation && canRead.value) {
      if (failure instanceof ApiError && [401, 403, 404].includes(failure.status)) {
        // 明确失去访问资格后不能继续展示旧详情；临时服务故障仍保留已读结果。
        result.value = null
        showAllFindings.value = false
        notice.value = ''
      }
      error.value =
        failure instanceof ApiError && failure.status === 403
          ? '当前账号没有读取检查结果的权限。'
          : failure instanceof Error
            ? failure.message
            : '检查结果读取失败，请稍后重试。'
    }
  } finally {
    if (current === generation && active.value) busy.value = false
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
    if (
      failure instanceof ApiError &&
      failure.status < 500 &&
      ![401, 403, 408, 429].includes(failure.status)
    ) {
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
  if (current === generation && accepted.value) await readResult(true)
}

function close() {
  active.value = false
  generation++
  clearPoll()
  dialog.value?.close()
  props.trigger?.focus()
  emit('close')
}

onMounted(async () => {
  await nextTick()
  dialog.value?.showModal()
  heading.value?.focus()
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
  generation++
  clearPoll()
  dialog.value?.close()
  props.trigger?.focus()
})
</script>

<style scoped>
.quality-check-dialog {
  width: min(700px, calc(100vw - 64px));
}

header,
footer,
.result-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20px;
}

header {
  padding-bottom: 20px;
  border-bottom: 1px solid #e4e9f2;
}

h2,
h3,
p {
  margin-top: 0;
}

fieldset {
  display: grid;
  gap: 10px;
  margin: 20px 0;
  padding: 0;
  border: 0;
}

legend {
  margin-bottom: 10px;
  font-weight: 600;
}

.check-option {
  display: grid;
  grid-template-columns: 18px 1fr;
  gap: 10px;
  align-items: start;
  padding: 12px 14px;
  border: 1px solid #dbe3f1;
  border-radius: 8px;
}

.check-option span {
  display: grid;
  gap: 3px;
}

.check-option small {
  color: #64748b;
}

footer {
  align-items: center;
  padding-top: 16px;
  border-top: 1px solid #e4e9f2;
}

.result-summary {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  margin: 20px 0;
}

.result-summary div {
  padding: 12px;
  background: #f7f9fd;
  border-radius: 8px;
}

.result-summary dt {
  color: #64748b;
  font-size: 13px;
}

.result-summary dd {
  margin: 4px 0 0;
  font-size: 21px;
  font-weight: 600;
}

.finding-list {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.finding-list li {
  display: grid;
  grid-template-columns: 52px 1fr;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid #ecdfbe;
  background: #fffaf0;
}

.findings-toggle {
  margin-top: 12px;
}
.finding-suggestion,
.finding-location {
  grid-column: 2;
  margin: 0;
}
.finding-location {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.quality-return {
  position: fixed;
  right: 32px;
  bottom: 60px;
  z-index: 20;
  border-color: var(--ui-brand);
}
</style>
