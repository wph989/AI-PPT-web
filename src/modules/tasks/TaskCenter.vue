<template>
  <section class="task-center" :aria-label="detailOnly ? '当前关联任务' : '任务中心'">
    <p v-if="error" role="alert" class="error">{{ error }}</p>
    <p v-if="recoveryError" role="alert" class="error">
      {{ recoveryError
      }}<ElButton @click="syncRecoveries" native-type="button">重新读取控制记录</ElButton>
    </p>
    <p v-if="notice" role="status" class="task-notice">{{ notice }}</p>
    <p v-if="canRead && !canControl" role="status" class="task-notice">
      当前账号可查看任务，暂停、恢复、重试或取消需要任务控制权限。
    </p>
    <section
      v-if="recoveries.length && !detailOnly && !selected"
      class="task-notice"
      aria-label="待核对任务控制"
    >
      <p>上次控制结果尚未确认，请按原任务身份核对。</p>
      <ElButton
        v-for="saved in recoveries"
        :key="saved.taskId"
        :disabled="controlling || detailLoading || !!pending"
        @click="selectTask(saved.taskId, true)"
        native-type="button"
      >
        核对任务 {{ saved.taskId }}
      </ElButton>
    </section>
    <!-- 保留列表实例和筛选值，详情返回时才能恢复原页与键盘入口。 -->
    <section
      v-if="!detailOnly"
      v-show="!selected && !detailLoading"
      class="task-list"
      aria-label="任务列表"
      :aria-busy="loading"
    >
      <header class="design-heading">
        <div>
          <h2 id="tasks-heading" class="sr-only">任务列表</h2>
          <p class="muted">已加载 {{ items.length }} 项任务</p>
        </div>
        <CollectionViewToggle v-model="layout" label="显示方式">
          <ElButton @click="refreshList" :disabled="loading || !canRead" native-type="button"
            >刷新</ElButton
          >
        </CollectionViewToggle>
      </header>
      <form class="resource-toolbar task-filters" @submit.prevent="reload">
        <fieldset :disabled="loading || !canRead" class="task-filter-fields">
          <label class="search-field"
            >搜索任务<input v-model="search" placeholder="搜索任务类型或编号" maxlength="200"
          /></label>
          <label
            >状态<select v-model="state">
              <option value="">全部状态</option>
              <option v-for="(name, value) in states" :key="value" :value="value">
                {{ name }}
              </option>
            </select></label
          >
          <label
            >任务类型<select v-model="capabilityFilter">
              <option value="">全部类型</option>
              <option value="ppt.author">演示文稿生成</option>
              <option value="agent.execute">AI 创作与修改</option>
              <option value="source.parse">资料解析</option>
              <option value="source.search">资料检索</option>
              <option value="image.select">配图准备</option>
              <option value="quality.check">内容检查</option>
              <option value="deck.copy">复制文稿</option>
              <option value="deck.trash">文稿回收</option>
            </select></label
          >
          <details class="advanced-filters">
            <summary>更多筛选{{ queueFilter || fromDate || toDate ? '（已设置）' : '' }}</summary>
            <div class="row-actions">
              <label>队列<input v-model="queueFilter" placeholder="全部队列" /></label>
              <label>起始日期<input type="date" v-model="fromDate" /></label>
              <label>结束日期<input type="date" v-model="toDate" /></label>
            </div>
            <p class="muted">日期包含起止当天，按 UTC+08:00 筛选。</p>
          </details>
          <ElButton :disabled="loading" native-type="submit">查询</ElButton>
          <ElButton v-if="hasFilters" native-type="button" @click="clearFilters">清除筛选</ElButton>
        </fieldset>
      </form>
      <p v-if="loading" role="status">正在读取任务…</p>
      <p v-if="listError" role="alert" class="error">
        {{ listError }}{{ items.length ? '；当前为上次成功读取的快照。' : '' }}
      </p>
      <ResourceTable
        v-if="items.length && layout === 'list'"
        class="design-table task-table"
        :data="items"
        :row-class-name="uiTableRowClass0"
        ><UiTableColumn0 min-width="200"
          ><template #header>任务</template
          ><template #default="{ row: task }">
            <strong class="task-capability">{{ capability(task.capability) }}</strong>
            <span class="task-id" :title="task.id">编号 {{ task.id.slice(0, 8) }}</span>
          </template></UiTableColumn0
        ><UiTableColumn0 min-width="160"
          ><template #header>状态</template
          ><template #default="{ row: task }">
            <span class="design-pill" :class="{ failed: task.state === 'failed' }">{{
              states[task.state]
            }}</span>
          </template></UiTableColumn0
        ><UiTableColumn0 min-width="160"
          ><template #header>进度</template
          ><template #default="{ row: task }">
            {{ waitMessage(task)
            }}<small
              >已完成 {{ task.progress.completedUnits }} /
              {{ task.progress.totalUnits ?? '待确定' }} 执行记录</small
            >
          </template></UiTableColumn0
        ><UiTableColumn0 min-width="160"
          ><template #header>创建时间</template
          ><template #default="{ row: task }"
            ><span class="task-card-label">创建时间</span>{{ date(task.createdAt) }}</template
          ></UiTableColumn0
        ><UiTableColumn0 min-width="240"
          ><template #header>操作</template
          ><template #default="{ row: task }">
            <div class="row-actions">
              <ElButton
                @click="selectTask(task.id, true, $event)"
                :disabled="controlling || detailLoading || !!pending || confirmCancel"
                :aria-label="capability(task.capability) + ' ' + states[task.state] + ' 详情'"
                native-type="button"
              >
                详情</ElButton
              ><ElButton
                v-for="action in task.allowedActions"
                :key="action"
                :disabled="
                  controlling ||
                  !!pending ||
                  detailLoading ||
                  !canControl ||
                  confirmCancel ||
                  !!recoveryError
                "
                :title="
                  !canControl
                    ? '需要任务控制权限'
                    : pending
                      ? '请先核对上次控制结果'
                      : recoveryError
                        ? '请先重新读取控制记录'
                        : controlling || detailLoading
                          ? '正在处理，请稍候'
                          : shortActions[action]
                "
                @click="rowControl(task.id, action, $event)"
                native-type="button"
              >
                {{ shortActions[action] }}
              </ElButton>
            </div>
          </template></UiTableColumn0
        ><template #empty><span class="table-empty-placeholder" /></template
      ></ResourceTable>
      <ResourceGrid v-else-if="items.length" class="task-cards">
        <ResourceCard v-for="task in items" :key="task.id" :selected="selected?.id === task.id">
          <header>
            <h3>{{ capability(task.capability) }}</h3>
            <span class="design-pill" :class="{ failed: task.state === 'failed' }">{{
              states[task.state]
            }}</span>
          </header>
          <p class="muted">{{ waitMessage(task) }}</p>
          <p class="task-progress">
            已完成 {{ task.progress.completedUnits }} /
            {{ task.progress.totalUnits ?? '待确定' }} 执行记录
          </p>
          <time>{{ date(task.createdAt) }}</time>
          <div class="row-actions">
            <ElButton
              @click="selectTask(task.id, true, $event)"
              :disabled="controlling || detailLoading || !!pending || confirmCancel"
              :aria-label="capability(task.capability) + ' ' + states[task.state] + ' 详情'"
              native-type="button"
            >
              详情</ElButton
            ><ElButton
              v-for="action in task.allowedActions"
              :key="action"
              :disabled="
                controlling ||
                !!pending ||
                detailLoading ||
                !canControl ||
                confirmCancel ||
                !!recoveryError
              "
              :title="
                !canControl
                  ? '需要任务控制权限'
                  : pending
                    ? '请先核对上次控制结果'
                    : recoveryError
                      ? '请先重新读取控制记录'
                      : controlling || detailLoading
                        ? '正在处理，请稍候'
                        : shortActions[action]
              "
              @click="rowControl(task.id, action, $event)"
              native-type="button"
            >
              {{ shortActions[action] }}
            </ElButton>
          </div>
        </ResourceCard>
      </ResourceGrid>
      <p v-else-if="!loading && !listError" class="design-empty">
        {{
          canRead
            ? '暂无符合条件的任务。创作和内容检查任务会显示在这里。'
            : '当前没有读取任务的权限。'
        }}
      </p>
      <CursorPager
        id="task-page-size"
        :page="pageHistory.length + 1"
        :count="items.length"
        :total="totalCount"
        v-model:size="pageSize"
        :has-next="!!nextCursor"
        :disabled="loading || !canRead"
        @size="reload"
        @previous="previousPage"
        @next="nextPage"
      />
    </section>
    <div class="task-layout">
      <p v-if="detailLoading" role="status">正在核对任务详情…</p>
      <SurfaceCard
        as="section"
        v-if="selected"
        class="design-card task-detail"
        aria-labelledby="detail-heading"
      >
        <header>
          <div>
            <h2 id="detail-heading" ref="detailHeading" tabindex="-1">
              {{ capability(selected.capability) }}
            </h2>
            <details class="task-detail-id">
              <summary>任务身份</summary>
              {{ selected.id }}
            </details>
          </div>
          <div class="row-actions">
            <ElButton
              :disabled="detailLoading || controlling"
              @click="refreshSelected()"
              native-type="button"
            >
              刷新任务详情</ElButton
            ><ElButton
              v-if="!detailOnly"
              :disabled="controlling || !!pending"
              @click="closeDetail"
              native-type="button"
            >
              返回任务列表</ElButton
            ><span class="design-pill" :class="{ failed: selected.state === 'failed' }">{{
              states[selected.state]
            }}</span>
          </div>
        </header>
        <p class="task-meta">{{ date(selected.createdAt) }} 创建</p>
        <details class="task-diagnostics">
          <summary>执行诊断与检查点</summary>
          <div class="checkpoint-grid">
            <div class="task-notice">
              <!-- 检查点版本有效不代表终态任务允许恢复；可用操作仍由服务端allowedActions决定。 -->
              检查点：{{
                selected.checkpoint
                  ? selected.checkpoint.valid
                    ? '已保存'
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
        </details>
        <progress
          :value="selected.progress.completedUnits"
          :max="selected.progress.totalUnits || 1"
          aria-label="已完成执行记录"
        ></progress>
        <p role="status">
          已完成 {{ selected.progress.completedUnits }} /
          {{ selected.progress.totalUnits ?? '待确定' }} 个执行记录
        </p>
        <p v-if="selected.progress.message" class="muted">{{ selected.progress.message }}</p>
        <p v-if="connectionLost" class="task-notice" role="status">
          实时通知已断开，仍定期按原任务身份核对；可刷新任务详情。
        </p>
        <p v-if="detailError" class="error" role="alert">{{ detailError }}</p>
        <p v-if="selected.waitReason" class="task-notice">{{ waitMessage(selected) }}</p>
        <ElButton
          v-if="selected.deckId && canOpenDeck"
          class="primary"
          @click="emit('openDeck', selected.deckId)"
          native-type="button"
          type="primary"
        >
          打开关联文稿
        </ElButton>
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
          上次控制结果待确认。先核对回执，再继续操作。<ElButton
            @click="retryPending"
            :disabled="
              controlling || detailLoading || !canControl || !!detailError || !!recoveryError
            "
            :title="
              !canControl
                ? '需要任务控制权限'
                : detailError
                  ? '请先刷新任务详情'
                  : recoveryError
                    ? '请先重新读取控制记录'
                    : controlling || detailLoading
                      ? '正在处理，请稍候'
                      : '核对并重试原控制请求'
            "
            native-type="button"
          >
            核对并重试
          </ElButton>
        </p>
        <div v-else class="task-actions">
          <ElButton
            v-for="action in selected.allowedActions"
            :key="action"
            :data-task-action="action"
            @click="requestControl(action, $event.currentTarget)"
            :disabled="
              controlling || detailLoading || !canControl || !!detailError || !!recoveryError
            "
            :title="
              !canControl
                ? '需要任务控制权限'
                : detailError
                  ? '请先刷新任务详情'
                  : recoveryError
                    ? '请先重新读取控制记录'
                    : controlling || detailLoading
                      ? '正在处理，请稍候'
                      : actions[action]
            "
            native-type="button"
          >
            {{ actions[action] }}
          </ElButton>
        </div>
        <dialog
          v-if="confirmCancel"
          ref="cancelDialog"
          tabindex="-1"
          @cancel.prevent="dismissCancel"
          role="alertdialog"
          aria-labelledby="cancel-heading"
          class="cancel-confirm resource-dialog"
        >
          <h3 id="cancel-heading">取消这个任务？</h3>
          <p>已保存的内容会保留，尚未完成的执行将停止。</p>
          <ElButton @click="control('cancel')" :disabled="controlling" native-type="button"
            >确认取消</ElButton
          ><ElButton @click="dismissCancel" native-type="button">返回</ElButton>
        </dialog>
        <h3 class="execution-heading">执行记录</h3>
        <p v-if="stepsLoading" role="status">正在读取执行记录…</p>
        <p v-if="stepsError" role="alert" class="error">
          {{ stepsError }}
          <ElButton
            :disabled="stepsLoading || detailLoading"
            @click="refreshSelected()"
            native-type="button"
          >
            重新读取执行记录
          </ElButton>
        </p>
        <p v-if="!steps.length && !stepsError && !stepsLoading && !detailLoading" class="muted">
          当前尚无执行记录。
        </p>
        <ol class="step-list">
          <li v-for="(step, index) in steps" :key="step.id">
            <span>执行记录 {{ index + 1 }}</span
            ><span>{{ step.state === 'invalidated' ? '执行资格已失效' : states[step.state] }}</span
            ><small v-if="step.error">{{ step.error.message }}</small>
          </li>
        </ol>
        <LoadMoreButton
          v-if="stepsCursor"
          @click="moreSteps"
          :disabled="stepsLoading || detailLoading"
          native-type="button"
        >
          加载更多执行记录
        </LoadMoreButton>
        <h3 class="execution-heading">控制记录</h3>
        <p v-if="!selected.controlReceipts.length" class="muted">暂无控制记录。</p>
        <!-- 幂等重放必须保留原回执，不能把受理时状态当作当前执行状态展示。 -->
        <p v-else class="muted">控制回执保留请求受理时的状态；当前执行状态以任务详情为准。</p>
        <ul class="receipt-list">
          <li v-for="receipt in selected.controlReceipts" :key="receipt.id">
            <strong>{{ shortActions[receipt.action] }}</strong> · 受理时：{{
              receiptStatuses[receipt.status]
            }}<small
              >{{ receipt.id }} · {{ states[receipt.taskState] }} · 修订
              {{ receipt.taskRevision }}</small
            >
            <p v-if="receipt.reason">{{ receipt.reason }}</p>
          </li>
        </ul>
      </SurfaceCard>
    </div>
  </section>
</template>

<script setup lang="ts">
import { clientRuntime, eventSourceUrl } from '../shared/runtime-protocol'

import CollectionViewToggle from '../ui/CollectionViewToggle.vue'
import ResourceCard from '../ui/ResourceCard.vue'
import ResourceGrid from '../ui/ResourceGrid.vue'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import SurfaceCard from '../ui/SurfaceCard.vue'
import ResourceTable from '../ui/ResourceTable.vue'
import { ElTableColumn, ElButton } from 'element-plus'
import CursorPager from '../ui/CursorPager.vue'

import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import type {
  Task,
  TaskAction,
  TaskCommand,
  TaskList,
  TaskState,
  TaskStep,
  TaskStepList,
} from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
import { useSession } from '../identity/session'
import {
  readTaskControls,
  saveTaskControl,
  removeTaskControl,
  type PendingTaskControl,
} from './task-command-recovery'
const props = defineProps<{ initialTaskId?: string; detailOnly?: boolean }>()
const emit = defineEmits<{ openDeck: [deckId: string] }>()
const canOpenDeck = computed(
  () =>
    session.me?.personalActions.includes('deck.read') &&
    session.me?.personalActions.includes('authoring.read')
)
const session = useSession(),
  ownerId = session.me?.user.id
const canRead = computed(
  () => session.me?.user.id === ownerId && !!session.me?.personalActions.includes('task.read')
)
const canControl = computed(
  () => canRead.value && !!session.me?.personalActions.includes('task.control')
)
const receiptStatuses: Record<TaskCommand['status'], string> = {
  accepted: '已受理',
  applying: '正在处理',
  completed: '已完成',
  rejected: '已拒绝',
}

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
function waitMessage(task: Task) {
  if (!task.waitReason) return states[task.state]
  // 涉及正文操作的等待提示必须与实际入口权限一致，避免让用户寻找不存在的继续按钮。
  if (
    ['user_decision', 'missing_material', 'frontend_conversion', 'browser_export'].includes(
      task.waitReason
    )
  ) {
    if (!task.deckId) return '任务缺少关联文稿，无法继续处理。请联系管理员核对任务关联。'
    if (!canOpenDeck.value)
      return '此任务需要在文稿中继续处理。当前账号缺少文稿或会话读取权限，请联系管理员恢复访问权限。'
  }
  return waits[task.waitReason]
}
const capability = (value: string) =>
  ({
    'ppt.author': '文稿创作',
    'agent.execute': 'AI 创作与修改',
    'source.parse': '资料解析',
    'source.search': '资料检索',
    'image.select': '配图准备',
    'quality.check': '内容检查',
    'deck.copy': '复制文稿',
    'deck.trash': '文稿回收',
  })[value] ?? '后台任务'
const date = (value: string) => new Date(value).toLocaleString('zh-CN', { hour12: false })
const items = ref<Task[]>([]),
  selected = ref<Task | null>(null),
  steps = ref<TaskStep[]>([])
const detailHeading = ref<HTMLElement>()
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
const pending = ref<PendingTaskControl | null>(null),
  recoveries = ref<PendingTaskControl[]>([]),
  recoveryError = ref('')
const cancelDialog = ref<HTMLDialogElement | null>(null)
const listError = ref(''),
  detailError = ref(''),
  stepsError = ref(''),
  detailLoading = ref(false),
  stepsLoading = ref(false),
  connectionLost = ref(false)
const hasFilters = computed(
  () =>
    !!(
      search.value ||
      state.value ||
      capabilityFilter.value ||
      queueFilter.value ||
      fromDate.value ||
      toDate.value ||
      appliedFilters.size
    )
)
let detailTrigger: HTMLElement | null = null,
  listEpoch = 0
let listScrollTop = 0
let lastControlButton: HTMLElement | null = null
let stream: EventSource | undefined, timer: ReturnType<typeof setTimeout> | undefined
watch(
  () => clientRuntime.state.blocked,
  (blocked) => {
    if (blocked) stream?.close()
  }
)
let stopped = false,
  selectionEpoch = 0,
  snapshotEpoch = 0
const valid = (epoch = selectionEpoch) => !stopped && canRead.value && epoch === selectionEpoch
function syncRecoveries() {
  recoveryError.value = ''
  try {
    recoveries.value = ownerId && canRead.value ? readTaskControls(ownerId) : []
  } catch {
    // 读不到旧命令时不能另发新命令，否则可能重复执行已经成功但丢失回执的控制。
    recoveries.value = []
    recoveryError.value = '原任务控制记录无法读取，请恢复浏览器存储后重试；暂不能发送新控制。'
  }
}
function releasePending() {
  if (pending.value) removeTaskControl(pending.value)
  pending.value = null
  syncRecoveries()
}
function clearDetail() {
  selectionEpoch++
  stream?.close()
  cancelDialog.value?.close()
  selected.value = null
  steps.value = []
  stepsCursor.value = null
  pending.value = null
  confirmCancel.value = false
  detailLoading.value = false
  stepsLoading.value = false
}
watch(
  canRead,
  (allowed) => {
    if (!allowed) {
      listEpoch++
      clearDetail()
      items.value = []
      recoveries.value = []
      recoveryError.value = ''
      nextCursor.value = null
      totalCount.value = null
      pageHistory.value = []
      loading.value = false
      error.value = ''
      notice.value = ''
    } else {
      // 撤权只清内存投影；重新授权后先恢复原命令，避免用新commandId覆盖未知控制。
      syncRecoveries()
    }
  },
  { flush: 'sync' }
)
watch(
  canControl,
  (allowed) => {
    if (!allowed) dismissCancel()
  },
  { flush: 'sync' }
)

function filters(cursor?: string) {
  const query = new URLSearchParams(appliedFilters)
  query.set('limit', String(pageSize.value))
  if (cursor) query.set('cursor', cursor)
  return query.toString() ? `?${query}` : ''
}
async function loadList(cursor?: string) {
  if (loading.value || !canRead.value) return false
  const epoch = ++listEpoch
  loading.value = true
  listError.value = ''
  try {
    const result = (await api.request<TaskList>(`/tasks${filters(cursor)}`, { schema: 'TaskList' }))
      .data
    if (stopped || !canRead.value || epoch !== listEpoch) return false
    items.value = result.items
    totalCount.value = result.totalCount
    nextCursor.value = result.nextCursor
    currentCursor.value = cursor ?? null
    return true
  } catch (failure) {
    if (stopped || !canRead.value || epoch !== listEpoch) return false
    if (failure instanceof ApiError && [401, 403, 404].includes(failure.status)) {
      items.value = []
      nextCursor.value = null
      totalCount.value = null
      pageHistory.value = []
      clearDetail()
    }
    listError.value = failure instanceof Error ? failure.message : '任务列表读取失败，请刷新重试。'
    return false
  } finally {
    if (epoch === listEpoch) loading.value = false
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
  items.value = []
  nextCursor.value = null
  totalCount.value = null
  await loadList()
}
const refreshList = () => loadList(currentCursor.value ?? undefined)
function clearFilters() {
  search.value = ''
  state.value = ''
  capabilityFilter.value = ''
  queueFilter.value = ''
  fromDate.value = ''
  toDate.value = ''
  void reload()
}
async function nextPage() {
  if (!nextCursor.value || loading.value) return
  const previous = currentCursor.value
  if (await loadList(nextCursor.value)) pageHistory.value.push(previous)
}
async function previousPage() {
  if (!pageHistory.value.length || loading.value) return
  if (await loadList(pageHistory.value[pageHistory.value.length - 1] ?? undefined))
    pageHistory.value.pop()
}
async function rowControl(id: string, action: TaskAction, event: Event) {
  // 事件派发结束后currentTarget会被清空，必须在读取任务快照前保存触发元素。
  const trigger = event.currentTarget
  if (!canControl.value) return
  if (!(await selectTask(id, true, event))) return
  if (
    selected.value?.id === id &&
    !pending.value &&
    selected.value.allowedActions.includes(action)
  ) {
    // 列表已被详情替换，取消确认应返回当前详情操作，不能聚焦隐藏的列表按钮。
    const detailButton = detailHeading.value
      ?.closest('.task-detail')
      ?.querySelector<HTMLElement>(`[data-task-action="${action}"]`)
    requestControl(action, detailButton ?? detailHeading.value ?? trigger)
  }
}

async function refreshSelected(includeSteps = true, background = false) {
  if (!selected.value || detailLoading.value || !valid()) return false
  if (background && (confirmCancel.value || controlling.value)) return false
  // 自动核对不能反复禁用当前焦点按钮；手动读取仍锁住操作，较晚请求淘汰旧快照。
  if (!background) detailLoading.value = true
  stepsLoading.value = false
  detailError.value = ''
  const id = selected.value.id,
    epoch = selectionEpoch,
    request = ++snapshotEpoch,
    current = () => valid(epoch) && request === snapshotEpoch
  try {
    const result = (await api.request<Task>(`/tasks/${id}`, { schema: 'Task' })).data
    if (!current()) return false
    if (result.id !== id) throw new Error('任务回执身份不一致。')
    if (result.revision < selected.value!.revision) return false
    selected.value = result
    const index = items.value.findIndex((task) => task.id === id)
    if (index >= 0) items.value[index] = result
    if (
      pending.value &&
      result.controlReceipts.some(
        (receipt) =>
          receipt.id === pending.value!.body.commandId &&
          receipt.taskId === id &&
          receipt.action === pending.value!.body.action
      )
    ) {
      releasePending()
      notice.value = '已确认上次控制回执。'
      error.value = ''
    }
    if (includeSteps) {
      stepsLoading.value = true
      stepsError.value = ''
      try {
        const resultSteps = (
          await api.request<TaskStepList>(`/tasks/${id}/steps`, { schema: 'TaskStepList' })
        ).data
        if (current()) {
          if (resultSteps.items.some((step) => step.taskId !== id))
            throw new Error('执行记录不属于当前任务。')
          steps.value = resultSteps.items
          stepsCursor.value = resultSteps.nextCursor
        }
      } catch (failure) {
        if (!current()) return false
        stepsError.value = failure instanceof Error ? failure.message : '执行记录读取失败'
        if (failure instanceof ApiError && [401, 403, 404].includes(failure.status)) {
          steps.value = []
          stepsCursor.value = null
        }
      } finally {
        if (current()) stepsLoading.value = false
      }
    }
    return true
  } catch (failure) {
    if (!current()) return false
    detailError.value =
      failure instanceof Error ? failure.message : '任务状态读取失败，请刷新重试。'
    if (failure instanceof ApiError && [401, 403, 404].includes(failure.status)) {
      clearDetail()
      error.value = detailError.value
    }
    return false
  } finally {
    if (current() && !background) detailLoading.value = false
  }
}

async function selectTask(id: string, reveal = false, event?: Event) {
  if (
    !valid() ||
    pending.value ||
    controlling.value ||
    detailLoading.value ||
    confirmCancel.value
  ) {
    error.value = '请先核对当前任务的控制回执。'
    return false
  }
  if (event?.currentTarget instanceof HTMLElement) detailTrigger = event.currentTarget
  if (!selected.value && !props.detailOnly) listScrollTop = window.scrollY
  selectionEpoch += 1
  stream?.close()
  steps.value = []
  stepsCursor.value = null
  stepsError.value = ''
  detailError.value = ''
  connectionLost.value = false
  confirmCancel.value = false
  selected.value = items.value.find((task) => task.id === id) ?? null
  if (!selected.value) {
    const epoch = selectionEpoch
    // 列表外的关联任务也要锁住选择入口，避免连续点击并发读取不同任务。
    detailLoading.value = true
    try {
      // 资料关联任务可能不在任务首批列表，按确切身份读取，避免要求用户自行翻页寻找。
      const result = await api.request<Task>(`/tasks/${id}`, { schema: 'Task' })
      if (!valid(epoch)) return false
      if (result.data.id !== id) throw new Error('任务回执身份不一致。')
      selected.value = result.data
    } catch (failure) {
      if (valid(epoch))
        error.value = failure instanceof Error ? failure.message : '关联任务读取失败'
      return false
    } finally {
      if (valid(epoch)) detailLoading.value = false
    }
  }
  syncRecoveries()
  pending.value = recoveries.value.find((value) => value.taskId === id) ?? null
  if (reveal) {
    // 详情替换主内容后交接焦点，键盘与鼠标用户都能立即确认进入了新工作上下文。
    await nextTick()
    detailHeading.value?.focus({ preventScroll: true })
    detailHeading.value?.scrollIntoView({ block: 'start' })
  }
  const loaded = await refreshSelected()
  if (!valid() || selected.value?.id !== id || !loaded) return false
  stream = new EventSource(eventSourceUrl(`/api/v1/tasks/${id}/events`), { withCredentials: true })
  // 通知内容不是状态权威；丢事件、重连和周期核对均读取服务端快照。
  stream.addEventListener('snapshot', () => {
    void refreshSelected(true, true)
  })
  stream.onopen = () => {
    connectionLost.value = false
    void refreshSelected(true, true)
  }
  stream.onerror = () => {
    if (selected.value?.id === id) connectionLost.value = true
  }
  return true
}
async function closeDetail() {
  if (pending.value || controlling.value) return
  clearDetail()
  await nextTick()
  window.scrollTo({ top: listScrollTop })
  detailTrigger?.focus({ preventScroll: true })
}

async function moreSteps() {
  if (
    !selected.value ||
    !stepsCursor.value ||
    stepsLoading.value ||
    detailLoading.value ||
    !valid()
  )
    return
  const id = selected.value.id,
    epoch = selectionEpoch
  stepsLoading.value = true
  stepsError.value = ''
  try {
    const result = (
      await api.request<TaskStepList>(
        `/tasks/${id}/steps?cursor=${encodeURIComponent(stepsCursor.value)}`,
        { schema: 'TaskStepList' }
      )
    ).data
    if (!valid(epoch)) return
    if (result.items.some((step) => step.taskId !== id)) throw new Error('执行记录不属于当前任务。')
    steps.value.push(...result.items)
    stepsCursor.value = result.nextCursor
  } catch (failure) {
    if (!valid(epoch)) return
    stepsError.value = failure instanceof Error ? failure.message : '执行记录读取失败，请重试。'
    if (failure instanceof ApiError && [401, 403, 404].includes(failure.status)) {
      steps.value = []
      stepsCursor.value = null
    }
  } finally {
    if (valid(epoch)) stepsLoading.value = false
  }
}
function requestControl(action: TaskAction, trigger: EventTarget | null) {
  if (
    !canControl.value ||
    !!recoveryError.value ||
    !!detailError.value ||
    !selected.value?.allowedActions.includes(action) ||
    pending.value ||
    controlling.value ||
    detailLoading.value
  )
    return
  lastControlButton = trigger instanceof HTMLElement ? trigger : null
  if (action === 'cancel') {
    confirmCancel.value = true
    void nextTick(() => {
      cancelDialog.value?.showModal()
      cancelDialog.value?.focus()
    })
  } else void control(action)
}
function dismissCancel() {
  cancelDialog.value?.close()
  confirmCancel.value = false
  void nextTick(() => lastControlButton?.focus())
}
async function control(action: TaskAction) {
  if (!selected.value || controlling.value || !canControl.value || !valid() || recoveryError.value)
    return
  if (!pending.value && !selected.value.allowedActions.includes(action)) return
  const replaying = !!pending.value,
    epoch = selectionEpoch,
    id = selected.value.id
  controlling.value = true
  error.value = ''
  cancelDialog.value?.close()
  confirmCancel.value = false
  try {
    pending.value ??= {
      ownerId: ownerId!,
      taskId: id,
      etag: `"${selected.value.revision}"`,
      body: { commandId: crypto.randomUUID(), action },
    }
    saveTaskControl(pending.value)
    const saved = pending.value
    const result = await api.request<TaskCommand>(`/tasks/${id}/controls`, {
      method: 'POST',
      body: saved.body,
      etag: saved.etag,
      idempotencyKey: saved.body.commandId,
      schema: 'TaskCommand',
    })
    if (!valid(epoch)) return
    if (
      result.data.taskId !== id ||
      result.data.id !== saved.body.commandId ||
      result.data.action !== saved.body.action
    )
      throw new Error('控制回执与原命令不一致，请保留原请求核对。')
    releasePending()
    notice.value = '控制请求已受理，正在同步任务状态。'
  } catch (failure) {
    if (!valid(epoch)) return
    error.value = failure instanceof Error ? failure.message : '连接中断，控制结果待确认。'
    // 只有明确的客户端拒绝可以丢弃本地命令；未知结果保留同一commandId，禁止盲目重发新指令。
    // 未知请求的再次拒绝不能证明原命令没成功；408/429同样须继续核对原身份。
    if (
      !replaying &&
      failure instanceof ApiError &&
      failure.status < 500 &&
      ![408, 429].includes(failure.status)
    )
      releasePending()
    else syncRecoveries()
  } finally {
    controlling.value = false
    if (valid(epoch)) await refreshSelected()
  }
}
async function retryPending() {
  await refreshSelected(false)
  if (pending.value && !detailError.value) await control(pending.value.body.action)
}
function poll() {
  timer = setTimeout(() => {
    void refreshSelected(true, true).finally(() => {
      if (!stopped) poll()
    })
  }, 5000)
}
onMounted(() => {
  syncRecoveries()
  if (!props.detailOnly) void reload()
  if (props.initialTaskId) void selectTask(props.initialTaskId)
  poll()
})
onUnmounted(() => {
  stopped = true
  selectionEpoch += 1
  stream?.close()
  if (timer) clearTimeout(timer)
  cancelDialog.value?.close()
})
const uiTableRows0 = () => items.value
type UiTableRow0 = ReturnType<typeof uiTableRows0>[number]
function uiTableRowClass0({ row: task }: { row: UiTableRow0 }) {
  return selected.value?.id === task.id ? 'is-selected' : ''
}
// 列组件独立于表格推导类型，显式绑定协议行类型才能保留单元格的严格检查。
const UiTableColumn0 = ElTableColumn<UiTableRow0>
</script>

<style scoped>
.task-detail {
  scroll-margin-top: 24px;
}
.task-detail-id {
  font-size: 13px;
  color: #52647d;
  overflow-wrap: anywhere;
}
.execution-heading {
  margin-top: 24px;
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
  font-size: 13px;
  color: #52647d;
  margin-top: 6px;
}
.task-capability {
  display: block;
  font-size: 16px;
}
.task-card-label {
  display: none;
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
.task-filter-fields {
  display: contents;
}
.advanced-filters {
  flex-basis: 100%;
  order: 1;
}
.advanced-filters summary,
.task-diagnostics summary {
  cursor: pointer;
  color: var(--ui-muted);
  padding: 10px 0;
}
.task-center,
.task-list,
.task-detail {
  min-width: 0;
}
.task-table {
  table-layout: fixed;
}
.task-table td,
.task-table th {
  overflow-wrap: anywhere;
}
.task-detail .row-actions,
.task-actions {
  flex-wrap: wrap;
}
.receipt-list {
  padding-left: 20px;
  overflow-wrap: anywhere;
}
.receipt-list small {
  display: block;
  color: #52647d;
  font-size: 13px;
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
  width: min(560px, calc(100vw - 96px));
  padding: 18px;
}
.cancel-confirm button {
  margin-right: 8px;
}
.task-cards header {
  display: flex;
  gap: 14px;
  justify-content: space-between;
  align-items: start;
}
.task-cards h3 {
  margin: 0;
}
.task-cards time,
.task-progress {
  font-size: 14px;
  color: var(--ui-muted);
}
.task-cards .row-actions {
  margin-top: 20px;
}
.task-center :deep(.el-table .is-selected) {
  --el-table-tr-bg-color: var(--el-color-primary-light-9);
}
</style>
