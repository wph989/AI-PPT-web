<template>
  <section class="task-center" aria-labelledby="tasks-heading">
    <p v-if="error" role="alert" class="error">{{ error }}</p>
    <p v-if="notice" role="status" class="task-notice">{{ notice }}</p>
    <section class="design-card task-list" aria-label="任务列表" :aria-busy="loading">
      <header class="design-heading">
        <div>
          <h2 id="tasks-heading">我的任务</h2>
          <p class="muted">从列表暂停、恢复或重试，详情保留执行记录、检查点和控制记录。</p>
        </div>
        <div class="view-toggle">
          <button @click="layout = 'cards'" :aria-pressed="layout === 'cards'">卡片</button
          ><button @click="layout = 'list'" :aria-pressed="layout === 'list'">列表</button
          ><button @click="reload" :disabled="loading">刷新</button>
        </div>
      </header>
      <form class="resource-toolbar task-filters" @submit.prevent="reload">
        <label class="search-field"
          >搜索任务<input v-model="search" placeholder="任务身份、能力或工作单元" maxlength="200"
        /></label>
        <label
          >状态<select v-model="state">
            <option value="">全部状态</option>
            <option v-for="(name, value) in states" :key="value" :value="value">{{ name }}</option>
          </select></label
        >
        <label
          >能力<select v-model="capabilityFilter">
            <option value="">全部能力</option>
            <option value="ppt.author">演示文稿生成</option>
            <option value="quality.check">内容检查</option>
            <option value="deck.copy">复制文稿</option>
            <option value="deck.trash">文稿回收</option>
          </select></label
        >
        <label>队列<input v-model="queueFilter" placeholder="全部队列" /></label>
        <label>起始日期<input type="date" v-model="fromDate" /></label
        ><label>结束日期<input type="date" v-model="toDate" /></label>
        <button :disabled="loading">查询</button>
      </form>
      <p class="muted">时间范围包含起止日期，按 UTC+08:00 筛选；只检索获授权记录。</p>
      <p v-if="loading" role="status">正在读取任务…</p>
      <table
        v-else-if="items.length"
        class="design-table task-table"
        :class="{ 'as-cards': layout === 'cards' }"
      >
        <thead>
          <tr>
            <th>任务 / 能力</th>
            <th>状态</th>
            <th>阶段 / 执行记录</th>
            <th>创建时间</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="task in items" :key="task.id" :data-selected="selected?.id === task.id">
            <td>
              <strong class="task-id">{{ task.id }}</strong
              ><span>{{ capability(task.capability) }}</span>
            </td>
            <td>
              <span class="design-pill" :class="{ failed: task.state === 'failed' }">{{
                states[task.state]
              }}</span>
            </td>
            <td>
              {{ task.waitReason ? waits[task.waitReason] : states[task.state]
              }}<small
                >已完成 {{ task.progress.completedUnits }} /
                {{ task.progress.totalUnits ?? '待确定' }} 执行记录</small
              >
            </td>
            <td>{{ date(task.createdAt) }}</td>
            <td>
              <div class="row-actions">
                <button
                  @click="selectTask(task.id)"
                  :aria-label="capability(task.capability) + ' ' + states[task.state] + ' 详情'"
                >
                  详情</button
                ><button
                  v-for="action in task.allowedActions"
                  :key="action"
                  :disabled="controlling || !!pending"
                  @click="rowControl(task.id, action, $event)"
                >
                  {{ shortActions[action] }}
                </button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
      <p v-else class="design-empty">暂无符合条件的任务。创作和内容检查任务会显示在这里。</p>
      <div class="design-pager">
        <span>{{ totalCount === null ? '总数待统计' : '共 ' + totalCount + ' 条' }}</span
        ><label
          >每页<select v-model.number="pageSize" @change="reload">
            <option :value="10">10</option>
            <option :value="20">20</option>
            <option :value="50">50</option></select
          >条</label
        >
        <div class="row-actions">
          <button :disabled="loading || !pageHistory.length" @click="previousPage">上一页</button
          ><button :disabled="loading || !nextCursor" @click="nextPage">下一页</button>
        </div>
      </div>
    </section>
    <div class="task-layout">
      <section v-if="selected" class="design-card task-detail" aria-labelledby="detail-heading">
        <header>
          <h2 id="detail-heading">{{ capability(selected.capability) }}</h2>
          <span class="task-state">{{ states[selected.state] }}</span>
        </header>
        <p class="task-meta">{{ date(selected.createdAt) }} 创建</p>
        <div class="checkpoint-grid">
          <div class="task-notice">
            检查点：{{
              selected.checkpoint
                ? selected.checkpoint.valid
                  ? '已保存，可恢复'
                  : '执行资格已失效'
                : '尚无检查点'
            }}<br />输入快照版本 {{ selected.planVersion }} · 当前任务尝试
            {{ selected.attemptNumber
            }}<small v-if="selected.checkpoint"
              >检查点保存：{{ date(selected.checkpoint.createdAt) }}</small
            >
          </div>
          <div class="task-notice">
            处理器：{{ selected.handlerVersion
            }}<br />任务身份在重连后保持；状态向服务端重新读取。<br />控制请求已受理不代表暂停或取消已经完成。
          </div>
        </div>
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
            @click="requestControl(action, $event.currentTarget)"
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
      <aside v-else class="design-card design-empty">选择一个任务，查看进度和可用操作。</aside>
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
const props = defineProps<{ initialTaskId?: string }>()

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
const shortActions: Record<TaskAction, string> = {
  pause: '暂停',
  resume: '恢复',
  cancel: '取消',
  retry: '重试',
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
  ({
    'ppt.author': '文稿创作',
    'quality.check': '内容检查',
    'deck.copy': '复制文稿',
    'deck.trash': '文稿回收',
  })[value] ?? '后台任务'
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
const layout = ref<'list' | 'cards'>('list')
const capabilityFilter = ref(''),
  queueFilter = ref(''),
  fromDate = ref(''),
  toDate = ref('')
const pageSize = ref(10),
  totalCount = ref<number | null>(null),
  currentCursor = ref<string | null>(null)
const pageHistory = ref<(string | null)[]>([])
let appliedFilters = new URLSearchParams()
const pending = ref<TaskControlInput | null>(null)
const cancelDialog = ref<HTMLElement | null>(null)
let lastControlButton: HTMLElement | null = null
let stream: EventSource | undefined, timer: ReturnType<typeof setTimeout> | undefined
let stopped = false,
  refreshing = false,
  selectionEpoch = 0

function filters(cursor?: string) {
  const query = new URLSearchParams(appliedFilters)
  query.set('limit', String(pageSize.value))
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
    items.value = result.items
    totalCount.value = result.totalCount
    nextCursor.value = result.nextCursor
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : '任务列表读取失败，请刷新重试。'
  } finally {
    loading.value = false
  }
}
async function reload() {
  if (loading.value) return
  if (fromDate.value && toDate.value && fromDate.value > toDate.value) {
    error.value = '起始日期不能晚于结束日期'
    return
  }
  appliedFilters = new URLSearchParams()
  if (search.value.trim()) appliedFilters.set('query', search.value.trim())
  if (state.value) appliedFilters.set('state', state.value)
  if (capabilityFilter.value) appliedFilters.set('capability', capabilityFilter.value)
  if (queueFilter.value.trim()) appliedFilters.set('queueId', queueFilter.value.trim())
  if (fromDate.value)
    appliedFilters.set('from', new Date(fromDate.value + 'T00:00:00+08:00').toISOString())
  if (toDate.value)
    appliedFilters.set('to', new Date(toDate.value + 'T23:59:59.999+08:00').toISOString())
  currentCursor.value = null
  pageHistory.value = []
  await loadList()
}
async function nextPage() {
  if (!nextCursor.value || loading.value) return
  pageHistory.value.push(currentCursor.value)
  currentCursor.value = nextCursor.value
  await loadList(currentCursor.value)
}
async function previousPage() {
  if (!pageHistory.value.length || loading.value) return
  currentCursor.value = pageHistory.value.pop() ?? null
  await loadList(currentCursor.value ?? undefined)
}
async function rowControl(id: string, action: TaskAction, event: Event) {
  // 事件派发结束后currentTarget会被清空，必须在读取任务快照前保存触发元素。
  const trigger = event.currentTarget
  await selectTask(id)
  if (selected.value?.id === id && !pending.value && selected.value.allowedActions.includes(action))
    requestControl(action, trigger)
}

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
  if (!selected.value) {
    const epoch = selectionEpoch
    try {
      // 资料关联任务可能不在任务首批列表，按确切身份读取，避免要求用户自行翻页寻找。
      const result = await api.request<Task>(`/tasks/${id}`, { schema: 'Task' })
      if (stopped || epoch !== selectionEpoch) return
      selected.value = result.data
    } catch (failure) {
      if (!stopped && epoch === selectionEpoch)
        error.value = failure instanceof Error ? failure.message : '关联任务读取失败'
      return
    }
  }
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
function requestControl(action: TaskAction, trigger: EventTarget | null) {
  lastControlButton = trigger instanceof HTMLElement ? trigger : null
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
  if (props.initialTaskId) void selectTask(props.initialTaskId)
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
.task-detail {
  border-left: 3px solid #3157d5;
}
.checkpoint-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
}
.checkpoint-grid small {
  display: block;
  font-size: 15px;
}
.task-detail header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
}
.task-meta {
  color: #52647d;
  font-size: 15px;
}
.task-notice {
  padding: 12px 16px;
  background: #eef4ff;
  border: 1px solid #d4e1f6;
  border-radius: 8px;
  line-height: 1.7;
  margin: 12px 0;
  font-size: 15px;
}
.task-actions {
  display: flex;
  gap: 10px;
  margin: 18px 0;
}
.task-id {
  display: block;
  max-width: 200px;
  overflow-wrap: anywhere;
  font-size: 15px;
}
.task-table td:first-child {
  width: 22%;
}
.task-table td:last-child {
  width: 22%;
}
.task-table .row-actions {
  flex-wrap: wrap;
}
.task-filters input,
.task-filters select {
  padding: 9px 8px;
  font-size: 15px;
}
.task-filters label {
  font-size: 15px;
  flex: 1 1 132px;
  max-width: 180px;
}
.task-filters .search-field {
  flex: 2 1 260px;
  max-width: 360px;
}
.task-filters > button {
  padding: 9px;
}
.task-filters {
  flex-wrap: wrap;
  gap: 14px 12px;
}
.task-detail progress {
  width: 100%;
  height: 8px;
  accent-color: #3157d5;
  margin: 12px 0;
}
.step-list {
  list-style: none;
  padding: 0;
  margin: 20px 0 0;
}
.step-list li {
  display: flex;
  justify-content: space-between;
  border-top: 1px solid #e5e9f1;
  padding: 12px 0;
  font-size: 15px;
}
.cancel-confirm {
  padding: 18px;
  background: #fff8e9;
  border: 1px solid #f2dca4;
  border-radius: 8px;
}
.cancel-confirm button {
  margin-right: 8px;
}
.as-cards thead {
  display: none;
}
.as-cards tbody {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}
.as-cards tr {
  display: grid;
  gap: 8px;
  padding: 18px;
  border: 1px solid #e1e7ef;
  border-radius: 10px;
}
.as-cards td {
  display: block;
  border: 0;
  padding: 0;
  width: auto !important;
}
.as-cards .task-id {
  max-width: none;
}
</style>
