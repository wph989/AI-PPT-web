<template>
  <div
    v-if="task || awaiting"
    :class="
      task?.error ||
      task?.waitReason === 'external_reconciliation' ||
      task?.waitReason === 'user_decision' ||
      task?.waitReason === 'frontend_conversion'
        ? 'conversation-progress rounded-xl border border-border bg-card px-3.5 py-2.5 text-[13px] shadow-[0_2px_8px_-2px_rgba(15,23,42,0.05)] space-y-1'
        : 'conversation-progress flex flex-col gap-1 border-t border-border/70 pt-2.5 text-[13px] text-muted-foreground'
    "
    role="status"
    aria-live="polite"
  >
    <div class="flex items-center gap-2">
      <span
        :class="[
          'inline-block size-2 shrink-0 rounded-full',
          task?.error
            ? 'bg-[var(--status-danger-fg)]'
            : task?.waitReason === 'external_reconciliation'
              ? 'bg-[var(--status-warning-fg)]'
              : task?.state === 'running' || awaiting || sending
                ? 'bg-primary animate-pulse'
                : 'bg-[var(--status-success-fg)]',
        ]"
        aria-hidden="true"
      />
      <strong :key="activity" class="studio-status-text font-medium text-foreground">{{
        activity
      }}</strong>
    </div>
    <p v-if="interrupted && task && !terminal" class="pl-4 text-supporting text-muted-foreground">
      {{ translate('正在重新连接，已收到的回复会保留。') }}
    </p>
    <p v-if="task?.error" class="pl-4 text-supporting font-medium text-[var(--status-danger-fg)]">
      {{ task.error.message }}
    </p>
    <p
      v-if="task?.waitReason === 'external_reconciliation'"
      class="pl-4 text-supporting text-[var(--status-warning-fg)]"
    >
      {{ translate('模型请求结果待核对，系统不会重复发送该请求。') }}
    </p>
    <p
      v-if="task?.progress.pageProgress"
      class="pl-4 text-supporting text-muted-foreground tabular-nums"
    >
      {{
        translate('progress.pages', {
          saved: task.progress.pageProgress.adoptedPages,
          total: task.progress.pageProgress.plannedPages,
          waiting: task.progress.pageProgress.awaitingConversionPages,
          failed: task.progress.pageProgress.failedPages,
        })
      }}
    </p>
    <p
      v-if="task?.waitReason === 'frontend_conversion'"
      class="pl-4 text-supporting text-[var(--status-brand-fg)]"
    >
      {{ translate('已生成页面草稿，正在转换为可编辑页面。') }}
    </p>
    <p
      v-else-if="task?.waitReason === 'user_decision'"
      class="pl-4 text-supporting text-[var(--status-brand-fg)]"
    >
      {{ translate('请回答下方问题，助手将继续创作。') }}
    </p>
  </div>
</template>
<script setup lang="ts">
import { translate } from './messages'

import { computed } from 'vue'
import type { Task } from '@aippt/protocol/types'
import { isTaskFinished } from './task-state'

const props = defineProps<{
  task: Task | null
  awaiting: boolean
  sending: boolean
  interrupted: boolean
}>()
const terminal = computed(() => !!props.task && isTaskFinished(props.task))
const names = {
  get queued() {
    return translate('准备回复')
  },
  get running() {
    return translate('正在创作')
  },
  get pause_requested() {
    return translate('正在暂停')
  },
  get pausing() {
    return translate('正在暂停')
  },
  get paused() {
    return translate('已暂停')
  },
  get waiting() {
    return translate('等待继续')
  },
  get cancel_requested() {
    return translate('正在停止')
  },
  get cancelling() {
    return translate('正在停止')
  },
  get cancelled() {
    return translate('本轮已停止')
  },
  get succeeded() {
    return translate('本轮已完成')
  },
  get failed() {
    return translate('本轮未完成')
  },
  get skipped() {
    return translate('本轮已跳过')
  },
}
const activity = computed(() => {
  if (props.sending) return translate('正在发送你的要求…')
  if (!props.task) return translate('已收到，正在连接创作助手…')
  if (props.task.state === 'queued') return translate('已收到，正在等待助手开始…')
  if (props.task.state === 'running')
    return props.task.progress.message === translate('任务执行进度')
      ? translate('助手正在规划与处理你的要求…')
      : props.task.progress.message
  return names[props.task.state]
})
</script>
