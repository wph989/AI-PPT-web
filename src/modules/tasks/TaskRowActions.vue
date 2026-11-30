<template>
  <div class="row-actions">
    <ElButton
      :aria-label="`${taskCapabilityLabel(task.capability)} ${taskStateLabels[task.state]} 详情`"
      native-type="button"
      @click="emit('open', $event)"
    >
      详情
    </ElButton>
    <ElButton
      v-for="action in task.allowedActions"
      :key="action"
      :disabled="!!controlReason"
      :title="controlReason || undefined"
      native-type="button"
      @click="emit('control', action, $event)"
    >
      {{ taskActionLabels[action] }}
    </ElButton>
  </div>
</template>
<script setup lang="ts">
import { ElButton } from 'element-plus'
import type { Task, TaskAction } from '@aippt/protocol/types'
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
