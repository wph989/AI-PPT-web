<template>
  <SurfaceCard
    as="section"
    class="task-detail"
    aria-labelledby="detail-heading"
    :aria-busy="detail.loading"
  >
    <header>
      <div>
        <h2 id="detail-heading" ref="heading" tabindex="-1">
          {{ task ? taskCapabilityLabel(task.capability) : '任务详情' }}
        </h2>
        <details class="task-detail-id">
          <summary>任务身份</summary>
          {{ taskId }}
        </details>
      </div>
      <div class="row-actions">
        <ElButton
          :disabled="detail.loading || controls.sending"
          native-type="button"
          @click="refresh"
        >
          刷新任务详情
        </ElButton>
        <ElButton
          v-if="closable"
          :disabled="!!closeReason"
          :title="closeReason || undefined"
          native-type="button"
          @click="emit('close')"
        >
          返回任务列表
        </ElButton>
        <span v-if="task" class="design-pill" :class="{ failed: task.state === 'failed' }">{{
          taskStateLabels[task.state]
        }}</span>
      </div>
    </header>
    <p class="sr-only" role="status">{{ detail.loading ? '正在核对任务详情…' : '' }}</p>
    <p v-if="!canRead" class="design-notice" role="status">当前没有读取任务的权限。</p>
    <p v-else-if="!canControl" class="design-notice" role="status">
      当前账号可查看任务，暂停、恢复、重试或取消需要任务控制权限。
    </p>
    <div v-if="records.error" class="error" role="alert">
      <p>{{ records.error }}</p>
      <ElButton native-type="button" @click="records.sync">重新读取控制记录</ElButton>
    </div>
    <p v-if="controls.error" class="error" role="alert">{{ controls.error }}</p>
    <p v-if="controls.notice" class="design-notice" role="status">{{ controls.notice }}</p>
    <p v-if="detail.error" class="error" role="alert">{{ detail.error }}</p>
    <p v-if="!task && detail.loading">正在读取任务…</p>
    <template v-if="task">
      <p class="task-meta">{{ formatDateTime(task.createdAt) }} 创建</p>
      <details class="task-diagnostics">
        <summary>执行诊断与检查点</summary>
        <!-- 检查点有效不代表已结束的任务可以恢复；能做什么始终以服务端给出的可用操作为准。 -->
        <dl class="checkpoint-grid">
          <div>
            <dt>检查点</dt>
            <dd>
              {{ checkpointText
              }}<small v-if="task.checkpoint"
                >保存于 {{ formatDateTime(task.checkpoint.createdAt) }}</small
              >
            </dd>
          </div>
          <div>
            <dt>输入快照版本</dt>
            <dd>{{ task.planVersion }}</dd>
          </div>
          <div>
            <dt>当前任务尝试</dt>
            <dd>{{ task.attemptNumber }}</dd>
          </div>
          <div>
            <dt>处理器</dt>
            <dd>{{ task.handlerVersion }}</dd>
          </div>
        </dl>
        <p class="muted">
          任务身份在重连后保持，状态始终向服务端重新读取。控制请求已受理不代表暂停或取消已经完成。
        </p>
      </details>
      <progress
        :value="task.progress.completedUnits"
        :max="task.progress.totalUnits || 1"
        aria-label="已完成执行记录"
      ></progress>
      <p role="status">
        已完成 {{ task.progress.completedUnits }} / {{ task.progress.totalUnits ?? '待确定' }}
        个执行记录
      </p>
      <p v-if="task.progress.message" class="muted">{{ task.progress.message }}</p>
      <p v-if="detail.connectionLost" class="design-notice" role="status">
        实时通知已断开，仍定期按原任务身份核对；可刷新任务详情。
      </p>
      <p v-if="task.waitReason" class="design-notice">{{ taskWaitMessage(task, canOpenDeck) }}</p>
      <ElButton
        v-if="task.deckId && canOpenDeck"
        native-type="button"
        type="primary"
        @click="emit('openDeck', task.deckId)"
      >
        打开关联文稿
      </ElButton>
      <div v-if="task.waitEpisode" class="design-notice" role="status">
        <p v-if="task.waitEpisode.clockState === 'suspended'">
          等待计时已暂停，恢复后继续使用剩余时间。
        </p>
        <p v-else-if="task.waitEpisode.clockState === 'expired'">人工等待已到期。</p>
        <p v-else-if="task.waitEpisode.clockState === 'counting' && task.waitEpisode.expiryDueAt">
          等待截止：{{ formatDateTime(task.waitEpisode.expiryDueAt) }}
        </p>
        <p v-if="task.waitEpisode.warningAt">等待已达到告警时间，请处理所需条件。</p>
      </div>
      <p v-if="task.error" class="error">{{ task.error.message }}</p>
      <div v-if="controls.unsettled" class="design-notice">
        <p>上次控制结果待确认。先核对回执，再继续操作。</p>
        <ElButton
          :disabled="!!controls.blocked"
          :title="controls.blocked || undefined"
          native-type="button"
          @click="controls.retry"
        >
          核对并重试
        </ElButton>
      </div>
      <div v-else-if="task.allowedActions.length" ref="actionRow" class="task-actions">
        <ElButton
          v-for="action in task.allowedActions"
          :key="action"
          :data-task-action="action"
          :disabled="!!controls.blocked"
          :title="controls.blocked || undefined"
          native-type="button"
          @click="controls.request(action)"
        >
          {{ taskActionLabels[action] }}任务
        </ElButton>
      </div>
      <ModalDialog
        v-if="controls.confirming"
        role="alertdialog"
        class="cancel-confirm resource-dialog"
        labelledby="cancel-heading"
        :trigger="cancelButton()"
        @dismiss="controls.dismissCancel"
      >
        <h2 id="cancel-heading" tabindex="-1">取消这个任务？</h2>
        <p>已保存的内容会保留，尚未完成的执行将停止。</p>
        <div class="page-actions">
          <ElButton native-type="button" @click="controls.confirmCancel">确认取消</ElButton>
          <ElButton autofocus native-type="button" @click="controls.dismissCancel">返回</ElButton>
        </div>
      </ModalDialog>
      <h3 class="execution-heading">执行记录</h3>
      <p v-if="detail.stepsBusy" role="status">正在读取执行记录…</p>
      <div v-if="detail.stepsError" class="error" role="alert">
        <p>{{ detail.stepsError }}</p>
        <ElButton
          :disabled="detail.stepsBusy || detail.loading"
          native-type="button"
          @click="refresh"
        >
          重新读取执行记录
        </ElButton>
      </div>
      <p
        v-if="!detail.steps.length && !detail.stepsError && !detail.stepsBusy && !detail.loading"
        class="muted"
      >
        当前尚无执行记录。
      </p>
      <ol v-if="detail.steps.length" class="step-list">
        <li v-for="(step, index) in detail.steps" :key="step.id">
          <span>执行记录 {{ index + 1 }}</span
          ><span>{{
            step.state === 'invalidated' ? '执行资格已失效' : taskStateLabels[step.state]
          }}</span
          ><small v-if="step.error">{{ step.error.message }}</small>
        </li>
      </ol>
      <LoadMoreButton
        v-if="detail.stepsCursor"
        :disabled="detail.stepsBusy || detail.loading"
        @click="detail.moreSteps"
      >
        加载更多执行记录
      </LoadMoreButton>
      <h3 class="execution-heading">控制记录</h3>
      <p v-if="!task.controlReceipts.length" class="muted">暂无控制记录。</p>
      <template v-else>
        <!-- 回执记的是受理那一刻的状态：重放同一条命令得到的仍是原回执，不能当成任务现在的状态。 -->
        <p class="muted">控制回执保留请求受理时的状态；当前执行状态以任务详情为准。</p>
        <ul class="receipt-list">
          <li v-for="receipt in task.controlReceipts" :key="receipt.id">
            <strong>{{ taskActionLabels[receipt.action] }}</strong> · 受理时：{{
              taskReceiptLabels[receipt.status]
            }}<small
              >{{ receipt.id }} · {{ taskStateLabels[receipt.taskState] }} · 修订
              {{ receipt.taskRevision }}</small
            >
            <p v-if="receipt.reason">{{ receipt.reason }}</p>
          </li>
        </ul>
      </template>
    </template>
  </SurfaceCard>
</template>
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ElButton } from 'element-plus'
import type { Task, TaskAction } from '@aippt/protocol/types'
import { holdFocus } from '../shared/focus'
import { formatDateTime } from '../shared/format'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import ModalDialog from '../ui/ModalDialog.vue'
import SurfaceCard from '../ui/SurfaceCard.vue'
import { useTaskAccess } from './task-access'
import {
  taskActionLabels,
  taskCapabilityLabel,
  taskReceiptLabels,
  taskStateLabels,
  taskWaitMessage,
} from './task-labels'
import {
  useTaskControlRecords,
  useTaskControls,
  type TaskControlRecords,
} from './use-task-controls'
import { useTaskDetail } from './use-task-detail'

/**
 * 一项任务的详情：进度、等待原因、可用的控制、执行记录和控制记录。
 * 每打开一项任务就是一个新的实例（调用方用 key 区分），离开即整体丢弃，跟进连接随之关闭。
 */
const props = defineProps<{
  taskId: string
  /** 打开时手里已有的快照，先显示它。 */
  initial?: Task
  /** initial 是调用方刚按同一身份读到的，不必再读一次。 */
  fresh?: boolean
  /** 打开并读到最新状态后接着发起的控制：用户在列表行上直接点了暂停、取消等。 */
  intent?: TaskAction
  /** 所在页面的待核对控制记录；不提供时自己读取。 */
  records?: TaskControlRecords
  /** 可以返回任务列表。 */
  closable?: boolean
}>()
const emit = defineEmits<{
  close: []
  openDeck: [deckId: string]
  /** 读到了新快照，列表可以原位更新这一行。 */
  updated: [task: Task]
  /** 任务对当前账号已不可读，详情应当收起。gone 为 false 表示只是会话失效。 */
  unavailable: [message: string, gone: boolean]
}>()

const { ownerId, canRead, canControl, canOpenDeck } = useTaskAccess()
const records = props.records ?? useTaskControlRecords(ownerId, () => canRead.value)
const heading = ref<HTMLElement>(),
  actionRow = ref<HTMLElement>()

const detail = useTaskDetail({
  taskId: props.taskId,
  initial: props.initial,
  fresh: props.fresh,
  canRead: () => canRead.value,
  held: () => controls.sending || controls.confirming,
  onSnapshot(task) {
    controls.reconcile(task)
    emit('updated', task)
  },
  onUnavailable: (message, gone) => emit('unavailable', message, gone),
})
const controls = useTaskControls({
  taskId: props.taskId,
  detail,
  records,
  canControl: () => canControl.value,
  focusFallback: () => heading.value,
})
const task = computed(() => detail.task)

const checkpointText = computed(() => {
  const checkpoint = task.value?.checkpoint
  if (!checkpoint) return '尚无检查点'
  return checkpoint.valid ? '已保存' : '执行资格已失效'
})
/** 现在不能返回列表的原因：控制还没有着落时离开，回来就找不到它了。 */
const closeReason = computed(() => {
  if (controls.sending) return '正在处理，请稍候'
  return controls.unsettled ? '上次控制结果待确认，请先核对' : ''
})
/** 详情里的“取消任务”按钮：确认窗口关闭后焦点回到它上面。 */
const cancelButton = () =>
  actionRow.value?.querySelector<HTMLElement>('[data-task-action="cancel"]') ?? null

async function refresh() {
  // 读取期间按钮置灰：结束后把焦点交还给刚才点的那个按钮。
  const releaseFocus = holdFocus(() => heading.value)
  await detail.refresh()
  void releaseFocus()
}
onMounted(async () => {
  if ((await detail.open()) && props.intent) controls.request(props.intent)
})
</script>
<style scoped>
.task-detail {
  min-width: 0;
  scroll-margin-top: 24px;
}
.task-detail > header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}
.task-detail-id {
  color: #52647d;
  font-size: 13px;
  overflow-wrap: anywhere;
}
.task-meta {
  color: #52647d;
  font-size: 15px;
}
.task-diagnostics summary {
  padding: 10px 0;
  color: var(--ui-muted);
  cursor: pointer;
}
.checkpoint-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 14px 24px;
  margin: 4px 0 12px;
  font-size: 15px;
}
.checkpoint-grid dt {
  color: var(--ui-muted);
  font-size: 13px;
}
.checkpoint-grid dd {
  margin: 4px 0 0;
  overflow-wrap: anywhere;
}
.checkpoint-grid small {
  display: block;
  color: var(--ui-muted);
  font-size: 13px;
}
.task-detail progress {
  width: 100%;
  height: 8px;
  margin: 12px 0;
  accent-color: #3157d5;
}
.task-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin: 18px 0;
}
.cancel-confirm {
  width: min(560px, calc(100vw - 96px));
  padding: 24px 28px 28px;
}
.cancel-confirm h2 {
  margin: 0 0 12px;
  font-size: 21px;
}
.cancel-confirm .page-actions {
  margin-top: 20px;
}
.execution-heading {
  margin-top: 24px;
}
.step-list {
  padding: 0;
  margin: 20px 0 0;
  list-style: none;
}
.step-list li {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 0;
  border-top: 1px solid #e5e9f1;
  font-size: 15px;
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
</style>
