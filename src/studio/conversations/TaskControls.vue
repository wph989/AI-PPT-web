<template>
  <div
    v-if="busy && !expanded"
    role="group"
    :aria-label="isEn ? 'Task progress' : '任务进度'"
    class="mb-1 flex items-center gap-1 px-1 text-[13px]"
  >
    <LoaderCircle
      v-if="task?.state === 'running' || task?.state === 'queued'"
      class="mr-1 size-3.5 shrink-0 text-blue-700 motion-safe:animate-spin dark:text-blue-300"
      aria-hidden="true"
    />
    <div class="min-w-0 flex-1 text-muted-foreground">
      <p class="[overflow-wrap:anywhere]">
        <span>{{ authoringTaskStatus(task, isEn) }}</span>
        <span
          v-if="elapsed && task?.id === escapeReply?.id"
          aria-hidden="true"
          class="ms-1 tabular-nums"
        >
          {{ elapsed }}
        </span>
      </p>
      <p v-if="generating && pages?.plannedPages" class="text-xs tabular-nums">
        {{
          isEn
            ? `${pages.adoptedPages}/${pages.plannedPages} slides added`
            : `已写入画布 ${pages.adoptedPages}/${pages.plannedPages} 页`
        }}
      </p>
    </div>
    <button
      v-for="action in taskActions"
      :key="`composer-${action}`"
      type="button"
      :disabled="!!task && controlling.has(task.id)"
      class="min-h-7 cursor-pointer rounded-md px-2 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground"
      :title="
        action === 'cancel' && generating
          ? isEn
            ? 'Slides already added to the canvas will be kept.'
            : '停止后已写入画布的页面会保留。'
          : action === 'cancel' && escapeReply?.id === task?.id
            ? stopHint
            : undefined
      "
      :aria-label="taskActionText[action]"
      :aria-keyshortcuts="
        action === 'cancel' && escapeReply?.id === task?.id ? 'Escape' : undefined
      "
      @click="task && emit('control', action, task.id)"
    >
      {{ taskActionText[action] }}
    </button>
  </div>
  <div v-if="replies.length" class="mb-2 max-h-24 space-y-1 overflow-y-auto overscroll-contain">
    <div
      v-for="reply in replies"
      :key="reply.id"
      role="group"
      :aria-label="isEn ? 'Reply progress' : '回复进度'"
      class="flex items-center gap-2 rounded-lg bg-secondary/45 px-2 py-1 text-xs"
    >
      <LoaderCircle
        class="size-3.5 shrink-0 text-blue-700 motion-safe:animate-spin dark:text-blue-300"
        aria-hidden="true"
      />
      <span
        role="status"
        class="min-w-0 flex-1 leading-5 text-muted-foreground [overflow-wrap:anywhere]"
      >
        {{ authoringTaskStatus(reply, isEn) }}
      </span>
      <span
        v-if="elapsed && reply.id === escapeReply?.id"
        aria-hidden="true"
        class="shrink-0 text-muted-foreground tabular-nums"
      >
        {{ elapsed }}
      </span>
      <button
        v-if="
          reply.allowedActions.includes('cancel') && !(composerStop && reply.id === escapeReply?.id)
        "
        type="button"
        :disabled="controlling.has(reply.id)"
        :aria-keyshortcuts="escapeReply?.id === reply.id ? 'Escape' : undefined"
        :title="escapeReply?.id === reply.id ? stopHint : undefined"
        class="min-h-7 shrink-0 cursor-pointer rounded-md px-2 font-medium text-foreground hover:bg-secondary disabled:opacity-60"
        @click="emit('control', 'cancel', reply.id)"
      >
        {{ isEn ? 'Stop reply' : '停止回复' }}
      </button>
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed, toRef } from 'vue'
import { LoaderCircle } from '@lucide/vue'
import type { Task, TaskAction } from '@aippt/protocol/types'
import { authoringTaskStatus } from '@/modules/authoring/authoring-wait'
import { isGenerationTask } from '@/modules/authoring/agent-task-completion'
import { isTaskFinished } from '@/modules/authoring/task-state'

const props = defineProps<{
  task: Task | null
  replies: Task[]
  controlling: Set<string>
  escapeReply: Task | null
  waitSeconds: number
  composerStop: boolean
  expanded: boolean
  isEn: boolean
}>()
const emit = defineEmits<{ control: [action: TaskAction, id: string] }>()
const isEn = toRef(props, 'isEn')
const busy = computed(() => props.task && !isTaskFinished(props.task))
const generating = computed(() => !!props.task && isGenerationTask(props.task))
const elapsed = computed(() =>
  props.waitSeconds < 10 ? '' : props.waitSeconds + (isEn.value ? 's' : ' 秒')
)
const stopHint = computed(() => (isEn.value ? 'Stop reply (Esc)' : '停止回复（Esc）'))

const pages = computed(() => props.task?.progress.pageProgress)
const taskActions = computed(() =>
  (['pause', 'resume', 'cancel'] as const).filter(
    (action) =>
      props.task?.allowedActions.includes(action) &&
      !(action === 'cancel' && props.composerStop && props.escapeReply?.id === props.task.id)
  )
)
const taskActionText = computed<Record<'pause' | 'resume' | 'cancel', string>>(() =>
  generating.value
    ? {
        pause: isEn.value ? 'Pause generation' : '暂停生成',
        resume: isEn.value ? 'Continue generation' : '继续生成',
        cancel: isEn.value ? 'Stop generation' : '停止生成',
      }
    : {
        pause: isEn.value ? 'Pause' : '暂停',
        resume: isEn.value ? 'Resume' : '继续',
        cancel: isEn.value ? 'Stop reply' : '停止回复',
      }
)
</script>
