<template>
  <component
    :is="embedded ? 'section' : Card"
    :class="
      embedded ? 'task-detail min-w-0 space-y-4' : 'task-detail min-w-0 scroll-mt-6 space-y-4 p-6'
    "
    aria-labelledby="detail-heading"
    :aria-busy="detail.loading"
  >
    <header class="flex flex-wrap items-start justify-between gap-4">
      <div class="min-w-0 flex-1 space-y-2">
        <h2
          id="detail-heading"
          ref="heading"
          tabindex="-1"
          class="text-lg font-semibold tracking-tight text-foreground focus:outline-none"
        >
          {{ task ? taskCapabilityLabel(task.capability) : '任务详情' }}
        </h2>
        <Accordion v-model="idExpanded">
          <AccordionItem value="id" title="任务身份">
            <span class="break-all font-mono text-xs text-muted-foreground">{{ taskId }}</span>
          </AccordionItem>
        </Accordion>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          :disabled="detail.loading || controls.sending"
          @click="refresh"
        >
          刷新任务详情
        </Button>
        <Button
          v-if="closable"
          variant="outline"
          size="sm"
          :disabled="!!closeReason"
          :title="closeReason || undefined"
          @click="emit('close')"
        >
          返回任务列表
        </Button>
        <Badge v-if="task" :tone="taskStateTones[task.state]">
          {{ taskStateLabels[task.state] }}
        </Badge>
      </div>
    </header>
    <p class="sr-only" role="status">{{ detail.loading ? '正在核对任务详情…' : '' }}</p>
    <Alert v-if="!canRead" tone="warning" role="status">当前没有读取任务的权限。</Alert>
    <Alert v-else-if="!canControl" tone="info" role="status">
      当前账号可查看任务，暂停、恢复、重试或取消需要任务控制权限。
    </Alert>
    <Alert v-if="records.error" tone="error">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span>{{ records.error }}</span>
        <Button variant="outline" size="sm" @click="records.sync">重新读取控制记录</Button>
      </div>
    </Alert>
    <Alert v-if="controls.error" tone="error">{{ controls.error }}</Alert>
    <Alert v-if="controls.notice" tone="info" role="status">{{ controls.notice }}</Alert>
    <Alert v-if="detail.error" tone="error">{{ detail.error }}</Alert>
    <p v-if="!task && detail.loading" class="text-sm text-muted-foreground">正在读取任务…</p>
    <template v-if="task">
      <p class="text-sm text-muted-foreground">{{ formatDateTime(task.createdAt) }} 创建</p>
      <Accordion v-model="diagExpanded">
        <AccordionItem value="diagnostics" title="执行诊断与检查点">
          <!-- 检查点有效不代表已结束的任务可以恢复；能做什么始终以服务端给出的可用操作为准。 -->
          <div class="space-y-3">
            <dl
              class="checkpoint-grid grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-4 text-sm"
            >
              <div>
                <dt class="text-xs text-muted-foreground">检查点</dt>
                <dd class="mt-1 break-words text-foreground">
                  {{ checkpointText }}
                  <small v-if="task.checkpoint" class="block text-xs text-muted-foreground">
                    保存于 {{ formatDateTime(task.checkpoint.createdAt) }}
                  </small>
                </dd>
              </div>
              <div>
                <dt class="text-xs text-muted-foreground">输入快照版本</dt>
                <dd class="mt-1 text-foreground">{{ task.planVersion }}</dd>
              </div>
              <div>
                <dt class="text-xs text-muted-foreground">当前任务尝试</dt>
                <dd class="mt-1 text-foreground">{{ task.attemptNumber }}</dd>
              </div>
              <div>
                <dt class="text-xs text-muted-foreground">处理器</dt>
                <dd class="mt-1 break-words text-foreground">{{ task.handlerVersion }}</dd>
              </div>
            </dl>
            <p class="text-xs text-muted-foreground">
              任务身份在重连后保持，状态始终向服务端重新读取。控制请求已受理不代表暂停或取消已经完成。
            </p>
          </div>
        </AccordionItem>
      </Accordion>
      <Progress
        :percentage="progressPercentage"
        :status="task.state === 'failed' ? 'exception' : undefined"
        aria-label="已完成执行记录"
      />
      <p class="text-sm text-foreground" role="status">
        已完成 {{ task.progress.completedUnits }} / {{ task.progress.totalUnits ?? '待确定' }}
        个执行记录
      </p>
      <p v-if="task.progress.message" class="text-sm text-muted-foreground">
        {{ task.progress.message }}
      </p>
      <Alert v-if="detail.connectionLost" tone="warning" role="status">
        实时通知已断开，仍定期按原任务身份核对；可刷新任务详情。
      </Alert>
      <Alert v-if="task.waitReason" tone="info">{{ taskWaitMessage(task, canOpenDeck) }}</Alert>
      <div v-if="task.deckId && canOpenDeck">
        <Button size="sm" @click="emit('openDeck', task.deckId)">打开关联文稿</Button>
      </div>
      <Alert v-if="task.waitEpisode" tone="info" role="status">
        <p v-if="task.waitEpisode.clockState === 'suspended'">
          等待计时已暂停，恢复后继续使用剩余时间。
        </p>
        <p v-else-if="task.waitEpisode.clockState === 'expired'">人工等待已到期。</p>
        <p v-else-if="task.waitEpisode.clockState === 'counting' && task.waitEpisode.expiryDueAt">
          等待截止：{{ formatDateTime(task.waitEpisode.expiryDueAt) }}
        </p>
        <p v-if="task.waitEpisode.warningAt">等待已达到告警时间，请处理所需条件。</p>
      </Alert>
      <Alert v-if="task.error" tone="error">{{ task.error.message }}</Alert>
      <Alert v-if="controls.unsettled" tone="warning">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span>上次控制结果待确认。先核对回执，再继续操作。</span>
          <Button
            variant="secondary"
            size="sm"
            :disabled="!!controls.blocked"
            :title="controls.blocked || undefined"
            @click="controls.retry"
          >
            核对并重试
          </Button>
        </div>
      </Alert>
      <div v-else-if="task.allowedActions.length" ref="actionRow" class="flex flex-wrap gap-2">
        <Button
          v-for="action in task.allowedActions"
          :key="action"
          variant="outline"
          size="sm"
          :data-task-action="action"
          :disabled="!!controls.blocked"
          :title="controls.blocked || undefined"
          @click="controls.request(action)"
        >
          {{ taskActionLabels[action] }}任务
        </Button>
      </div>
      <Dialog
        v-if="controls.confirming"
        role="alertdialog"
        class="w-[min(520px,calc(100vw-48px))]"
        labelledby="cancel-heading"
        :trigger="cancelButton()"
        @dismiss="controls.dismissCancel"
      >
        <div class="space-y-4">
          <h2
            id="cancel-heading"
            tabindex="-1"
            class="text-lg font-semibold text-foreground focus:outline-none"
          >
            取消这个任务？
          </h2>
          <p class="text-sm text-muted-foreground">已保存的内容会保留，尚未完成的执行将停止。</p>
          <div class="flex flex-wrap items-center justify-end gap-2 pt-2">
            <Button variant="destructive" @click="controls.confirmCancel">确认取消</Button>
            <Button variant="outline" autofocus @click="controls.dismissCancel">返回</Button>
          </div>
        </div>
      </Dialog>
      <div class="space-y-2 pt-3">
        <h3 class="text-sm font-semibold text-foreground">执行记录</h3>
        <p v-if="detail.stepsBusy" class="text-sm text-muted-foreground" role="status">
          正在读取执行记录…
        </p>
        <Alert v-if="detail.stepsError" tone="error">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span>{{ detail.stepsError }}</span>
            <Button
              variant="outline"
              size="sm"
              :disabled="detail.stepsBusy || detail.loading"
              @click="refresh"
            >
              重新读取执行记录
            </Button>
          </div>
        </Alert>
        <p
          v-if="!detail.steps.length && !detail.stepsError && !detail.stepsBusy && !detail.loading"
          class="text-sm text-muted-foreground"
        >
          当前尚无执行记录。
        </p>
        <ol v-if="detail.steps.length" class="divide-y divide-border/80">
          <li
            v-for="(step, index) in detail.steps"
            :key="step.id"
            class="flex flex-wrap items-center justify-between gap-4 py-2.5 text-sm"
          >
            <span class="font-medium text-foreground">执行记录 {{ index + 1 }}</span>
            <span class="text-muted-foreground">
              {{ step.state === 'invalidated' ? '执行资格已失效' : taskStateLabels[step.state] }}
            </span>
            <small v-if="step.error" class="basis-full text-xs text-destructive">
              {{ step.error.message }}
            </small>
          </li>
        </ol>
        <LoadMoreButton
          v-if="detail.stepsCursor"
          :disabled="detail.stepsBusy || detail.loading"
          @click="detail.moreSteps"
        >
          加载更多执行记录
        </LoadMoreButton>
      </div>
      <div class="space-y-2 pt-3">
        <h3 class="text-sm font-semibold text-foreground">控制记录</h3>
        <p v-if="!task.controlReceipts.length" class="text-sm text-muted-foreground">
          暂无控制记录。
        </p>
        <template v-else>
          <!-- 回执记的是受理那一刻的状态：重放同一条命令得到的仍是原回执，不能当成任务现在的状态。 -->
          <p class="text-xs text-muted-foreground">
            控制回执保留请求受理时的状态；当前执行状态以任务详情为准。
          </p>
          <ul class="receipt-list space-y-2 pl-5 text-sm break-words list-disc">
            <li v-for="receipt in task.controlReceipts" :key="receipt.id">
              <strong>{{ taskActionLabels[receipt.action] }}</strong> · 受理时：{{
                taskReceiptLabels[receipt.status]
              }}
              <small class="block text-xs text-muted-foreground">
                {{ receipt.id }} · {{ taskStateLabels[receipt.taskState] }} · 修订
                {{ receipt.taskRevision }}
              </small>
              <p v-if="receipt.reason" class="mt-0.5 text-xs text-muted-foreground">
                {{ receipt.reason }}
              </p>
            </li>
          </ul>
        </template>
      </div>
    </template>
  </component>
</template>
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type { Task, TaskAction } from '@aippt/protocol/types'
import Accordion from '@/components/ui/Accordion.vue'
import AccordionItem from '@/components/ui/AccordionItem.vue'
import Alert from '@/components/ui/Alert.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Dialog from '@/components/ui/Dialog.vue'
import Progress from '@/components/ui/Progress.vue'
import { holdFocus } from '../shared/focus'
import { formatDateTime } from '../shared/format'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import { useTaskAccess } from './task-access'
import {
  taskActionLabels,
  taskCapabilityLabel,
  taskReceiptLabels,
  taskStateLabels,
  taskStateTones,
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
  /** 是否嵌在外部弹窗内（去掉外层卡片边框）。 */
  embedded?: boolean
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

const idExpanded = ref<string[]>([])
const diagExpanded = ref<string[]>([])
const progressPercentage = computed(() => {
  const current = task.value?.progress.completedUnits ?? 0
  const total = task.value?.progress.totalUnits ?? 1
  if (!total || total <= 0) return 0
  return Math.max(0, Math.min(100, Math.round((current / total) * 100)))
})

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
