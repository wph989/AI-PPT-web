<template>
  <div
    v-if="task || awaiting"
    :class="
      task?.error ||
      task?.waitReason === 'external_reconciliation' ||
      task?.waitReason === 'user_decision' ||
      task?.waitReason === 'frontend_conversion'
        ? 'conversation-progress rounded-xl border border-border bg-secondary/75 px-3.5 py-2.5 text-[13px] space-y-1'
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
      <strong class="font-medium text-foreground">{{ activity }}</strong>
    </div>
    <p v-if="interrupted && task && !terminal" class="pl-4 text-xs text-muted-foreground">
      正在重新连接，已收到的回复会保留。
    </p>
    <p v-if="task?.error" class="pl-4 text-xs font-medium text-[var(--status-danger-fg)]">
      {{ task.error.message }}
    </p>
    <p
      v-if="task?.waitReason === 'external_reconciliation'"
      class="pl-4 text-xs text-[var(--status-warning-fg)]"
    >
      模型请求结果待核对，系统不会重复发送该请求。
    </p>
    <p v-if="task?.progress.pageProgress" class="pl-4 text-xs text-muted-foreground tabular-nums">
      已保存 {{ task.progress.pageProgress.adoptedPages }} /
      {{ task.progress.pageProgress.plannedPages }} 页 · 待转换
      {{ task.progress.pageProgress.awaitingConversionPages }} 页 · 失败
      {{ task.progress.pageProgress.failedPages }} 页
    </p>
    <p
      v-if="task?.waitReason === 'frontend_conversion'"
      class="pl-4 text-xs text-[var(--status-brand-fg)]"
    >
      已生成页面草稿，正在转换为可编辑页面。
    </p>
    <p
      v-else-if="task?.waitReason === 'user_decision'"
      class="pl-4 text-xs text-[var(--status-brand-fg)]"
    >
      请回答下方问题，助手将继续创作。
    </p>
  </div>
</template>
<script setup lang="ts">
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
  queued: '准备回复',
  running: '正在创作',
  pause_requested: '正在暂停',
  pausing: '正在暂停',
  paused: '已暂停',
  waiting: '等待继续',
  cancel_requested: '正在停止',
  cancelling: '正在停止',
  cancelled: '本轮已停止',
  succeeded: '本轮已完成',
  failed: '本轮未完成',
  skipped: '本轮已跳过',
}
const activity = computed(() => {
  if (props.sending) return '正在发送你的要求…'
  if (!props.task) return '已收到，正在连接创作助手…'
  if (props.task.state === 'queued') return '已收到，正在等待助手开始…'
  if (props.task.state === 'running')
    return props.task.progress.message === '任务执行进度'
      ? '助手正在规划与处理你的要求…'
      : props.task.progress.message
  return names[props.task.state]
})
</script>
