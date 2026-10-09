<template>
  <section class="task-center" aria-labelledby="tasks-heading">
    <header class="task-heading">
      <div>
        <p class="eyebrow">后台工作</p>
        <h1 id="tasks-heading">我的任务</h1>
      </div>
      <button @click="reload" :disabled="loading">刷新</button>
    </header>
    <p v-if="error" role="alert" class="error">{{ error }}</p>
    <p v-if="notice" role="status" class="task-notice">{{ notice }}</p>
    <form class="task-filters" @submit.prevent="reload">
      <label>搜索任务<input v-model="search" placeholder="按任务功能搜索" maxlength="200" /></label>
      <label
        >状态<select v-model="state">
          <option value="">全部状态</option>
          <option v-for="(name, value) in states" :key="value" :value="value">{{ name }}</option>
        </select></label
      >
      <button :disabled="loading">查询</button>
    </form>
    <div class="task-layout">
      <section class="task-list" aria-label="任务列表" :aria-busy="loading">
        <p v-if="!loading && !items.length" class="empty">
          暂无符合条件的任务。创作和内容检查任务会显示在这里。
        </p>
        <button
          v-for="task in items"
          :key="task.id"
          class="task-row"
          :class="{ selected: selected?.id === task.id }"
          :aria-pressed="selected?.id === task.id"
          @click="selectTask(task.id)"
        >
          <span
            ><strong>{{ capability(task.capability) }}</strong
            ><small>{{ date(task.createdAt) }}</small></span
          >
          <span class="task-state">{{ states[task.state] }}</span>
          <span class="task-count"
            >{{ task.progress.completedUnits }} /
            {{ task.progress.totalUnits ?? '—' }} 执行记录</span
          >
        </button>
        <button v-if="nextCursor" @click="more" :disabled="loading">加载更多任务</button>
      </section>
      <section v-if="selected" class="task-detail" aria-labelledby="detail-heading">
        <header>
          <h2 id="detail-heading">{{ capability(selected.capability) }}</h2>
          <span class="task-state">{{ states[selected.state] }}</span>
        </header>
        <p class="task-meta">{{ date(selected.createdAt) }} 创建</p>
        <progress
          :value="selected.progress.completedUnits"
          :max="selected.progress.totalUnits || 1"
          aria-label="已完成执行记录"
        ></progress>
        <p role="status">
          已完成 {{ selected.progress.completedUnits }} /
          {{ selected.progress.totalUnits ?? '待确定' }} 个执行记录
        </p>
        <p v-if="selected.waitReason" class="task-notice">{{ waits[selected.waitReason] }}</p>
        <div v-if="selected.waitEpisode" class="task-notice" role="status">
          <p v-if="selected.waitEpisode.clockState === 'suspended'">
            等待计时已暂停，恢复后继续使用剩余时间。
          </p>
          <p v-else-if="selected.waitEpisode.clockState === 'expired'">人工等待已到期。</p>
          <p
            v-else-if="
              selected.waitEpisode.clockState === 'counting' && selected.waitEpisode.expiryDueAt
            "
          >
            等待截止：{{ date(selected.waitEpisode.expiryDueAt) }}
          </p>
          <p v-if="selected.waitEpisode.warningAt">等待已达到告警时间，请处理所需条件。</p>
        </div>
        <p v-if="selected.error" class="error">{{ selected.error.message }}</p>
        <p v-if="pending" class="task-notice">
          上次控制结果待确认。先核对回执，再继续操作。<button
            @click="retryPending"
            :disabled="controlling"
          >
            核对并重试
          </button>
        </p>
        <div v-else class="task-actions">
          <button
            v-for="action in selected.allowedActions"
            :key="action"
            @click="requestControl(action, $event)"
            :disabled="controlling"
          >
            {{ actions[action] }}
          </button>
        </div>
        <div
          v-if="confirmCancel"
          ref="cancelDialog"
          tabindex="-1"
          @keydown.esc.stop.prevent="dismissCancel"
          role="alertdialog"
          aria-modal="false"
          aria-labelledby="cancel-heading"
          class="cancel-confirm"
        >
          <h3 id="cancel-heading">取消这个任务？</h3>
          <p>已保存的内容会保留，尚未完成的执行将停止。</p>
          <button @click="control('cancel')" :disabled="controlling">确认取消</button
          ><button @click="dismissCancel">返回</button>
        </div>
        <ol class="step-list">
          <li v-for="(step, index) in steps" :key="step.id">
            <span>执行记录 {{ index + 1 }}</span
            ><span>{{ step.state === 'invalidated' ? '执行资格已失效' : states[step.state] }}</span
            ><small v-if="step.error">{{ step.error.message }}</small>
          </li>
        </ol>
        <button v-if="stepsCursor" @click="moreSteps" :disabled="loading">加载更多执行记录</button>
      </section>
      <aside v-else class="task-detail empty">选择一个任务，查看进度和可用操作。</aside>
    </div>
  </section>
</template>

<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref } from 'vue'
import type {
  Task,
  TaskAction,
  TaskCommand,
  TaskControlInput,
  TaskList,
  TaskState,
  TaskStep,
  TaskStepList,
} from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'

const states: Record<TaskState, string> = {
  queued: '排队中',
  running: '运行中',
  waiting: '等待条件',
  pausing: '正在暂停',
  paused: '已暂停',
  cancelling: '正在取消',
  cancelled: '已取消',
  succeeded: '已完成',
  failed: '失败',
  skipped: '已跳过',
}
const actions: Record<TaskAction, string> = {
  pause: '暂停任务',
  resume: '恢复任务',
  cancel: '取消任务',
  retry: '重试任务',
}
const waits = {
  user_decision: '等待确认，请回到对应文稿处理。',
  missing_material: '等待补充资料。',
  authorization_required: '等待恢复资源授权。',
  resource_capacity: '等待可用资源。',
  external_reconciliation: '正在核对外部调用结果。',
  backoff: '等待重试。',
  frontend_conversion: '请打开文稿，完成页面转换。',
  browser_export: '请打开文稿，完成浏览器导出。',
}
const capability = (value: string) =>
  ({ 'ppt.author': '文稿创作', 'quality.check': '内容检查' })[value] ?? '后台任务'
const date = (value: string) => new Date(value).toLocaleString('zh-CN', { hour12: false })
const items = ref<Task[]>([]),
  selected = ref<Task | null>(null),
  steps = ref<TaskStep[]>([])
const nextCursor = ref<string | null>(null),
  stepsCursor = ref<string | null>(null)
const loading = ref(false),
  controlling = ref(false),
  confirmCancel = ref(false)
const error = ref(''),
  notice = ref(''),
  search = ref(''),
  state = ref('')
const pending = ref<TaskControlInput | null>(null)
const cancelDialog = ref<HTMLElement | null>(null)
let lastControlButton: HTMLElement | null = null
let stream: EventSource | undefined, timer: ReturnType<typeof setTimeout> | undefined
let stopped = false,
  refreshing = false,
  selectionEpoch = 0

function filters(cursor?: string) {
  const query = new URLSearchParams()
  if (search.value.trim()) query.set('query', search.value.trim())
  if (state.value) query.set('state', state.value)
  if (cursor) query.set('cursor', cursor)
  return query.toString() ? `?${query}` : ''
}
async function loadList(cursor?: string) {
  loading.value = true
  error.value = ''
  try {
    const result = (await api.request<TaskList>(`/tasks${filters(cursor)}`, { schema: 'TaskList' }))
      .data
    if (stopped) return
    items.value = cursor ? [...items.value, ...result.items] : result.items
    nextCursor.value = result.nextCursor
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : '任务列表读取失败，请刷新重试。'
  } finally {
    loading.value = false
  }
}
const reload = () => loadList()
const more = () => (nextCursor.value ? loadList(nextCursor.value) : undefined)

async function refreshSelected(includeSteps = true) {
  if (!selected.value || refreshing) return
  refreshing = true
  const id = selected.value.id,
    epoch = selectionEpoch
  try {
    const result = (await api.request<Task>(`/tasks/${id}`, { schema: 'Task' })).data
    if (stopped || epoch !== selectionEpoch) return
    selected.value = result
    const index = items.value.findIndex((task) => task.id === id)
    if (index >= 0) items.value[index] = result
    if (
      pending.value &&
      result.controlReceipts.some((receipt) => receipt.id === pending.value!.commandId)
    ) {
      pending.value = null
      notice.value = '已确认上次控制回执。'
      error.value = ''
    }
    if (includeSteps) {
      const resultSteps = (
        await api.request<TaskStepList>(`/tasks/${id}/steps`, { schema: 'TaskStepList' })
      ).data
      if (!stopped && epoch === selectionEpoch) {
        steps.value = resultSteps.items
        stepsCursor.value = resultSteps.nextCursor
      }
    }
  } catch (failure) {
    if (epoch !== selectionEpoch || stopped) return
    error.value = failure instanceof Error ? failure.message : '任务状态读取失败，请刷新重试。'
    if (failure instanceof ApiError && [401, 403, 404].includes(failure.status)) {
      stream?.close()
      selected.value = null
      steps.value = []
      pending.value = null
    }
  } finally {
    refreshing = false
  }
}

async function selectTask(id: string) {
  if (pending.value || controlling.value) {
    error.value = '请先核对当前任务的控制回执。'
    return
  }
  selectionEpoch += 1
  stream?.close()
  steps.value = []
  confirmCancel.value = false
  selected.value = items.value.find((task) => task.id === id) ?? null
  await refreshSelected()
  if (stopped || selected.value?.id !== id) return
  stream = new EventSource(`/api/v1/tasks/${id}/events`, { withCredentials: true })
  // 通知内容不是状态权威；丢事件、重连和周期核对均读取服务端快照。
  stream.addEventListener('snapshot', () => {
    void refreshSelected()
  })
  stream.onopen = () => {
    void refreshSelected()
  }
}

async function moreSteps() {
  if (!selected.value || !stepsCursor.value) return
  const id = selected.value.id,
    epoch = selectionEpoch
  try {
    const result = (
      await api.request<TaskStepList>(
        `/tasks/${id}/steps?cursor=${encodeURIComponent(stepsCursor.value)}`,
        { schema: 'TaskStepList' }
      )
    ).data
    if (epoch !== selectionEpoch || stopped) return
    steps.value.push(...result.items)
    stepsCursor.value = result.nextCursor
  } catch (failure) {
    if (epoch === selectionEpoch && !stopped)
      error.value = failure instanceof Error ? failure.message : '步骤读取失败，请重试。'
  }
}
function requestControl(action: TaskAction, event: Event) {
  lastControlButton = event.currentTarget as HTMLElement
  if (action === 'cancel') {
    confirmCancel.value = true
    void nextTick(() => cancelDialog.value?.focus())
  } else void control(action)
}
function dismissCancel() {
  confirmCancel.value = false
  void nextTick(() => lastControlButton?.focus())
}
async function control(action: TaskAction) {
  if (!selected.value || controlling.value) return
  pending.value ??= { commandId: crypto.randomUUID(), action }
  controlling.value = true
  error.value = ''
  confirmCancel.value = false
  try {
    await api.request<TaskCommand>(`/tasks/${selected.value.id}/controls`, {
      method: 'POST',
      body: pending.value,
      etag: `"${selected.value.revision}"`,
      idempotencyKey: pending.value.commandId,
      schema: 'TaskCommand',
    })
    pending.value = null
    notice.value = '控制请求已受理，正在同步任务状态。'
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : '连接中断，控制结果待确认。'
    // 只有明确的客户端拒绝可以丢弃本地命令；未知结果保留同一commandId，禁止盲目重发新指令。
    if (failure instanceof ApiError && failure.status < 500) pending.value = null
  } finally {
    controlling.value = false
    await refreshSelected()
  }
}
async function retryPending() {
  await refreshSelected(false)
  if (pending.value) await control(pending.value.action)
}
function poll() {
  timer = setTimeout(() => {
    void refreshSelected().finally(() => {
      if (!stopped) poll()
    })
  }, 5000)
}
onMounted(() => {
  void reload()
  poll()
})
onUnmounted(() => {
  stopped = true
  selectionEpoch += 1
  stream?.close()
  if (timer) clearTimeout(timer)
})
</script>

<style scoped>
.task-center {
  max-width: 1320px;
  margin: auto;
  padding: 32px;
}
.task-heading,
.task-detail header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
h1 {
  margin: 8px 0 24px;
  font-size: 28px;
}
h2 {
  font-size: 20px;
  margin: 0;
}
button,
input,
select {
  border: 1px solid #d5deed;
  border-radius: 5px;
  background: white;
  padding: 10px 14px;
  color: #172949;
}
button {
  cursor: pointer;
}
button:disabled {
  opacity: 0.55;
  cursor: default;
}
button:focus-visible,
input:focus-visible,
select:focus-visible {
  outline: 3px solid #8da4f0;
  outline-offset: 3px;
}
.task-filters {
  display: flex;
  gap: 16px;
  align-items: flex-end;
  margin: 20px 0;
}
label {
  display: grid;
  gap: 8px;
  font-size: 13px;
}
input {
  min-width: 260px;
}
.task-layout {
  display: grid;
  grid-template-columns: minmax(280px, 1fr) minmax(0, 1.4fr);
  gap: 20px;
}
.task-list,
.task-detail {
  border: 1px solid #e2e7f0;
  background: white;
  border-radius: 8px;
  padding: 20px;
  min-width: 0;
}
.task-row {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 10px;
  width: 100%;
  text-align: left;
  margin-bottom: 12px;
  padding: 16px;
}
.task-row.selected {
  border-color: #3157d5;
  background: #eef2ff;
}
.task-row strong,
.task-row small {
  display: block;
}
.task-row small,
.task-count,
.task-meta {
  color: #6b7890;
  font-size: 12px;
  margin-top: 6px;
}
.task-count {
  grid-column: 1 / -1;
}
.task-state {
  font-size: 13px;
  color: #3157d5;
}
.task-detail progress {
  width: 100%;
  height: 10px;
  margin-top: 18px;
  accent-color: #3157d5;
}
.task-notice {
  padding: 12px;
  background: #eef2ff;
  line-height: 1.7;
  border-radius: 5px;
}
.task-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin: 18px 0;
}
.cancel-confirm {
  padding: 16px;
  background: #fff7ef;
  border: 1px solid #e8c5a5;
}
.cancel-confirm button {
  margin-right: 10px;
}
.step-list {
  list-style: none;
  padding: 0;
  margin: 24px 0 0;
}
.step-list li {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 10px;
  border-top: 1px solid #e2e7f0;
  padding: 14px 0;
}
.step-list small {
  width: 100%;
  color: #6b7890;
}
.empty {
  color: #6b7890;
  line-height: 1.8;
}
@media (max-width: 700px) {
  .task-center {
    padding: 24px 16px;
  }
  .task-layout {
    grid-template-columns: 1fr;
  }
  .task-filters {
    flex-wrap: wrap;
  }
  .task-filters label {
    flex: 1;
    min-width: 0;
  }
  input {
    min-width: 0;
    width: 100%;
  }
  .task-list,
  .task-detail {
    padding: 16px;
  }
}
</style>
