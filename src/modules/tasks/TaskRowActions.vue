<template>
  <div class="flex flex-wrap items-center gap-1.5">
    <Button
      variant="outline"
      size="sm"
      :aria-label="`${taskCapabilityLabel(task.capability)} ${taskStateLabels[task.state]} ${translate('task.schedule.entryDetails')}`"
      @click="emit('open', $event)"
    >
      {{ translate('task.schedule.entryDetails') }}
    </Button>
    <Button
      v-for="action in task.allowedActions"
      :key="action"
      variant="ghost"
      size="sm"
      :disabled="!!controlReason"
      :title="controlReason || undefined"
      @click="emit('control', action, $event)"
    >
      {{ taskActionLabels[action] }}
    </Button>
  </div>
</template>
<script setup lang="ts">
import type { Task, TaskAction } from '@aippt/protocol/types'
import { translate } from './messages'
import Button from '@/components/ui/Button.vue'
import { taskActionLabels, taskCapabilityLabel, taskStateLabels } from './task-labels'

/** 任务列表里一项任务的操作：表格行和卡片共用。控制先进入详情，在那里读到最新版本后再发出。 */
defineProps<{
  task: Task
  /** 控制按钮现在不能用的原因；可以用时为空。 */
  controlReason: string
}>()
const emit = defineEmits<{
  open: [event: MouseEvent]
  control: [action: TaskAction, event: MouseEvent]
}>()
</script>
