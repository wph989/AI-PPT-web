<template>
  <component
    :is="embedded ? 'section' : Card"
    :class="
      embedded ? 'task-detail min-w-0 space-y-4' : 'task-detail min-w-0 scroll-mt-6 space-y-4 p-6'
    "
    aria-labelledby="detail-heading"
    :aria-busy="detail.loading"
  >
    <header
      :class="
        cn(
          'flex flex-wrap items-start justify-between gap-4',
          !embedded && 'border-b border-border pb-4'
        )
      "
    >
      <div class="min-w-0 flex-1 space-y-1">
        <h2
          id="detail-heading"
          ref="heading"
          tabindex="-1"
          class="text-lg font-semibold tracking-tight text-foreground focus:not(:focus-visible):outline-none focus-visible:outline-2 focus-visible:outline-ring focus-visible:rounded-sm"
        >
          {{ task ? taskCapabilityLabel(task.capability) : translate('task.label.detail') }}
        </h2>
        <p v-if="task" class="text-sm text-muted-foreground tabular-nums">
          {{ formatDateTime(task.createdAt) }} {{ translate('task.label.createdSuffix') }}
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          :disabled="detail.loading || controls.sending"
          @click="refresh"
        >
          {{ translate('task.label.refreshDetails') }}
        </Button>
        <Button
          v-if="closable"
          variant="outline"
          size="sm"
          :disabled="!!closeReason"
          :title="closeReason || undefined"
          @click="emit('close')"
        >
          {{ translate('task.label.backToList') }}
        </Button>
        <Badge v-if="task" :tone="taskStateTones[task.state]">
          {{ taskStateLabels[task.state] }}
        </Badge>
      </div>
    </header>
    <p class="sr-only" role="status">
      {{ detail.loading ? translate('task.label.verifyingDetails') : '' }}
    </p>
    <Alert v-if="!canRead" tone="warning" role="status">{{
      translate('task.label.readDenied')
    }}</Alert>
    <Alert v-else-if="!canControl" tone="info" role="status">
      {{ translate('task.label.controlPermission') }}
    </Alert>
    <Alert v-if="records.error" tone="error">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span>{{ records.error }}</span>
        <Button variant="outline" size="sm" @click="records.sync">
          {{ translate('task.label.reloadCommands') }}
        </Button>
      </div>
    </Alert>
    <Alert v-if="controls.error" tone="error">{{ controls.error }}</Alert>
    <Alert v-if="controls.notice" tone="info" role="status">{{ controls.notice }}</Alert>
    <Alert v-if="detail.error" tone="error">{{ detail.error }}</Alert>
    <p v-if="!task && detail.loading" class="text-sm text-muted-foreground">
      {{ translate('task.label.loadingTasks') }}
    </p>
    <div
      v-if="task"
      :class="
        !embedded
          ? 'grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]'
          : 'space-y-4'
      "
    >
      <div class="min-w-0 space-y-4">
        <Progress
          :percentage="progressPercentage"
          :status="task.state === 'failed' ? 'exception' : undefined"
          :aria-label="translate('task.label.completedLabel')"
        />
        <p class="text-sm text-foreground tabular-nums" role="status">
          {{
            translate('task.label.completedUnits', {
              completed: task.progress.completedUnits,
              total: task.progress.totalUnits ?? translate('task.label.undetermined'),
            })
          }}
        </p>
        <p v-if="task.progress.message" class="text-sm text-muted-foreground">
          {{ task.progress.message }}
        </p>
        <Alert v-if="detail.connectionLost" tone="warning" role="status">
          {{ translate('task.label.disconnected') }}
        </Alert>
        <Alert v-if="task.waitReason" tone="info">{{ taskWaitMessage(task, canOpenDeck) }}</Alert>
        <div v-if="task.deckId && canOpenDeck">
          <Button size="sm" @click="emit('openDeck', task.deckId)">{{
            translate('task.label.openDeck')
          }}</Button>
        </div>
        <Alert v-if="task.waitEpisode" tone="info" role="status">
          <p v-if="task.waitEpisode.clockState === 'suspended'">
            {{ translate('task.label.waitPaused') }}
          </p>
          <p v-else-if="task.waitEpisode.clockState === 'expired'">
            {{ translate('task.label.waitExpired') }}
          </p>
          <p v-else-if="task.waitEpisode.clockState === 'counting' && task.waitEpisode.expiryDueAt">
            {{ translate('task.label.waitDeadline') }}
            {{ formatDateTime(task.waitEpisode.expiryDueAt) }}
          </p>
          <p v-if="task.waitEpisode.warningAt">{{ translate('task.label.waitWarning') }}</p>
        </Alert>
        <Alert v-if="task.error" tone="error">
          {{ task.error.message }}
          <template #actions>
            <CopyButton :text="task.error.message" />
          </template>
        </Alert>
        <Alert v-if="controls.unsettled" tone="warning">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span>{{ translate('task.label.verifyReceipt') }}</span>
            <Button
              variant="secondary"
              size="sm"
              :disabled="!!controls.blocked"
              :title="controls.blocked || undefined"
              @click="controls.retry"
            >
              {{ translate('task.label.verifyRetry') }}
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
            {{ translate('task.label.actionTask', { action: taskActionLabels[action] }) }}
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
            <DialogTitle
              as="h2"
              id="cancel-heading"
              tabindex="-1"
              class="text-lg font-semibold text-foreground focus:outline-none"
            >
              {{ translate('task.label.cancelTask') }}
            </DialogTitle>
            <p class="text-sm text-muted-foreground">{{ translate('task.label.cancelHint') }}</p>
            <div class="flex flex-wrap items-center justify-end gap-2 pt-2">
              <Button variant="destructive" @click="controls.confirmCancel">{{
                translate('task.label.confirmCancel')
              }}</Button>
              <Button variant="outline" autofocus @click="controls.dismissCancel">{{
                translate('task.label.back')
              }}</Button>
            </div>
          </div>
        </Dialog>
        <div class="space-y-2 pt-2">
          <h3 class="text-sm font-semibold text-foreground">
            {{ translate('task.label.executionRecords') }}
          </h3>
          <p v-if="detail.stepsBusy" class="text-sm text-muted-foreground" role="status">
            {{ translate('task.label.loadingExecutions') }}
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
                {{ translate('task.label.reloadExecutions') }}
              </Button>
            </div>
          </Alert>
          <p
            v-if="
              !detail.steps.length && !detail.stepsError && !detail.stepsBusy && !detail.loading
            "
            class="text-sm text-muted-foreground"
          >
            {{ translate('task.label.noExecutions') }}
          </p>
          <ol
            v-if="pagedSteps.length"
            class="divide-y divide-border/80 rounded-lg border border-border bg-card px-4"
          >
            <li
              v-for="(step, index) in pagedSteps"
              :key="step.id"
              class="flex flex-wrap items-center justify-between gap-4 py-2.5 text-sm"
            >
              <span class="font-medium text-foreground tabular-nums"
                >{{ translate('task.label.executionRecords') }}
                {{ (stepPage - 1) * stepPageSize + index + 1 }}</span
              >
              <span class="text-xs font-medium text-muted-foreground">
                {{
                  step.state === 'invalidated'
                    ? translate('task.label.invalidated')
                    : taskStateLabels[step.state]
                }}
              </span>
              <small v-if="step.error" class="basis-full text-xs text-destructive">
                {{ step.error.message }}
              </small>
            </li>
          </ol>
          <ClientPager
            v-if="detail.steps.length > stepPageSize"
            id="task-steps-page-size"
            v-model:page="stepPage"
            v-model:size="stepPageSize"
            :total="detail.steps.length"
            :disabled="detail.stepsBusy || detail.loading"
          />
        </div>
        <div class="space-y-2 pt-2">
          <h3 class="text-sm font-semibold text-foreground">
            {{ translate('task.label.commandRecords') }}
          </h3>
          <p v-if="!task.controlReceipts.length" class="text-sm text-muted-foreground">
            {{ translate('task.label.noCommands') }}
          </p>
          <template v-else>
            <!-- 回执记的是受理那一刻的状态：重放同一条命令得到的仍是原回执，不能当成任务现在的状态。 -->
            <p class="text-xs text-muted-foreground">
              {{ translate('task.label.receiptHint') }}
            </p>
            <ul class="receipt-list space-y-2 pl-5 text-sm break-words list-disc">
              <li v-for="receipt in task.controlReceipts" :key="receipt.id">
                <strong>{{ taskActionLabels[receipt.action] }}</strong>
                {{ translate('task.label.acceptedAt') }}{{ taskReceiptLabels[receipt.status] }}
                <small class="block text-xs text-muted-foreground">
                  {{ receipt.id }} · {{ taskStateLabels[receipt.taskState] }}
                  {{ translate('task.label.revision') }}
                  {{ receipt.taskRevision }}
                </small>
                <p v-if="receipt.reason" class="mt-0.5 text-xs text-muted-foreground">
                  {{ receipt.reason }}
                </p>
              </li>
            </ul>
          </template>
        </div>
      </div>

      <aside
        :class="
          !embedded
            ? 'rounded-xl border border-border bg-secondary/70 p-4 space-y-3 lg:sticky lg:top-[calc(var(--app-topbar-height)+20px)]'
            : 'space-y-3 border-t border-border pt-4'
        "
      >
        <Accordion v-model="idExpanded">
          <AccordionItem value="id" :title="translate('task.label.identity')">
            <div class="flex items-center gap-2">
              <span class="break-all font-mono text-xs text-muted-foreground">{{ taskId }}</span>
              <CopyButton :text="taskId" :target="translate('task.label.identity')" />
            </div>
          </AccordionItem>
        </Accordion>
        <Accordion v-model="diagExpanded">
          <AccordionItem value="diagnostics" :title="translate('task.label.diagnostics')">
            <!-- 检查点有效不代表已结束的任务可以恢复；能做什么始终以服务端给出的可用操作为准。 -->
            <div class="space-y-3">
              <dl class="checkpoint-grid grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt class="text-xs text-muted-foreground">
                    {{ translate('task.label.checkpoint') }}
                  </dt>
                  <dd class="mt-1 break-words text-foreground tabular-nums">
                    {{ checkpointText }}
                    <small v-if="task.checkpoint" class="block text-xs text-muted-foreground">
                      {{ translate('task.label.savedAt') }}
                      {{ formatDateTime(task.checkpoint.createdAt) }}
                    </small>
                  </dd>
                </div>
                <div>
                  <dt class="text-xs text-muted-foreground">
                    {{ translate('task.label.inputSnapshot') }}
                  </dt>
                  <dd class="mt-1 text-foreground tabular-nums">{{ task.planVersion }}</dd>
                </div>
                <div>
                  <dt class="text-xs text-muted-foreground">
                    {{ translate('task.label.attempt') }}
                  </dt>
                  <dd class="mt-1 text-foreground tabular-nums">{{ task.attemptNumber }}</dd>
                </div>
                <div>
                  <dt class="text-xs text-muted-foreground">
                    {{ translate('task.label.processor') }}
                  </dt>
                  <dd class="mt-1 break-words text-foreground tabular-nums">
                    {{ task.handlerVersion }}
                  </dd>
                </div>
              </dl>
            </div>
          </AccordionItem>
        </Accordion>
      </aside>
    </div>
  </component>
</template>
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type { Task, TaskAction } from '@aippt/protocol/types'
import { DialogTitle } from 'reka-ui'
import { cn } from '@/lib/utils'
import Accordion from '@/components/ui/Accordion.vue'
import AccordionItem from '@/components/ui/AccordionItem.vue'
import Alert from '@/components/ui/Alert.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import CopyButton from '@/components/ui/CopyButton.vue'
import Dialog from '@/components/ui/Dialog.vue'
import Progress from '@/components/ui/Progress.vue'
import { holdFocus } from '../shared/focus'
import { formatDateTime } from '../shared/format'
import ClientPager from '../ui/ClientPager.vue'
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
import { useLocale } from './messages'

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
const { translate } = useLocale()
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
const stepPage = ref(1)
const stepPageSize = ref(10)
const pagedSteps = computed(() => {
  const start = (stepPage.value - 1) * stepPageSize.value
  return detail.steps.slice(start, start + stepPageSize.value)
})
const progressPercentage = computed(() => {
  const current = task.value?.progress.completedUnits ?? 0
  const total = task.value?.progress.totalUnits
  if (!total || total <= 0) {
    // null 明确表达未知进度，undefined 会被共享组件的默认值替换成 0。
    return task.value?.state === 'succeeded' ? 100 : null
  }
  return Math.max(0, Math.min(100, Math.round((current / total) * 100)))
})

const checkpointText = computed(() => {
  const checkpoint = task.value?.checkpoint
  if (!checkpoint) return translate('task.label.noCheckpoint')
  return translate(checkpoint.valid ? 'task.label.checkpointSaved' : 'task.label.invalidated')
})
/** 现在不能返回列表的原因：控制还没有着落时离开，回来就找不到它了。 */
const closeReason = computed(() => {
  if (controls.sending) return translate('task.label.controlBusy')
  return controls.unsettled ? translate('task.label.controlUnsettled') : ''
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
