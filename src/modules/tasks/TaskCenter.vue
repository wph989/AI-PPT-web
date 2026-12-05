<template>
  <section class="min-w-0 space-y-4" :aria-label="translate('task.label.taskCenter')">
    <h2 class="sr-only">{{ translate('task.label.taskCenter') }}</h2>
    <Alert v-if="error" tone="error">{{ error }}</Alert>
    <!-- 打开详情时列表区只是隐藏：筛选输入、所在页和触发按钮都留着，返回时原样回到这里。 -->
    <div v-show="!opened" class="space-y-4">
      <Alert v-if="records.error" tone="error">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span>{{ records.error }}</span>
          <Button variant="outline" size="sm" @click="records.sync">{{
            translate('task.label.reloadCommands')
          }}</Button>
        </div>
      </Alert>
      <Alert v-if="canRead && !canControl" tone="info" role="status">
        {{ translate('task.label.controlPermission') }}
      </Alert>
      <Alert
        v-if="records.items.length"
        tone="warning"
        class="space-y-2.5"
        :aria-label="translate('task.label.pendingCommands')"
      >
        <p>{{ translate('task.label.pendingHint') }}</p>
        <div class="flex flex-wrap items-center gap-2">
          <Button
            v-for="command in records.items"
            :key="command.taskId"
            variant="outline"
            size="sm"
            @click="open(command.taskId, $event.currentTarget)"
          >
            {{ translate('task.label.verifyTaskId', { id: command.taskId }) }}
          </Button>
        </div>
      </Alert>
      <TaskListPanel
        :list="list"
        :can-read="canRead"
        :can-open-deck="canOpenDeck"
        :control-reason="controlReason"
        @open="(task, trigger, intent) => open(task.id, trigger, task, intent)"
      />
    </div>
    <TaskDetailPanel
      v-if="opened"
      :key="opened.key"
      :task-id="opened.id"
      :initial="opened.initial"
      :intent="opened.intent"
      :records="records"
      closable
      @close="close"
      @open-deck="emit('openDeck', $event)"
      @updated="list.replace"
      @unavailable="unavailable"
    />
  </section>
</template>
<script setup lang="ts">
import { translate } from './messages'
import { nextTick, ref, shallowRef, watch } from 'vue'
import type { Task, TaskAction } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import { useTaskAccess } from './task-access'
import TaskDetailPanel from './TaskDetailPanel.vue'
import TaskListPanel from './TaskListPanel.vue'
import { useTaskControlRecords } from './use-task-controls'
import { useTaskList } from './use-task-list'

/** 任务中心：任务列表，以及替换列表显示的任务详情。 */
const emit = defineEmits<{ openDeck: [deckId: string] }>()

const { ownerId, canRead, canControl, canOpenDeck } = useTaskAccess()
const list = useTaskList(() => canRead.value)
const records = useTaskControlRecords(ownerId, () => canRead.value)

interface Opening {
  /** 每次打开加一：详情随之换成新的实例。 */
  key: number
  id: string
  initial?: Task
  intent?: TaskAction
}
const opened = shallowRef<Opening | null>(null),
  /** 详情被迫收起（任务已不可读）的原因。 */
  error = ref('')
let openings = 0,
  trigger: HTMLElement | null = null,
  scrollTop = 0

/** 行上的控制按钮现在不能用的原因；可以用时为空。 */
function controlReason(task: Task) {
  if (!canControl.value) return translate('task.message.taskReadDenied')
  if (records.error) return translate('task.message.reloadControlRecords')
  return records.find(task.id) ? translate('task.message.verifyInDetails') : ''
}
async function open(id: string, origin: EventTarget | null, initial?: Task, intent?: TaskAction) {
  if (!canRead.value) return
  trigger = origin instanceof HTMLElement ? origin : null
  scrollTop = window.scrollY
  error.value = ''
  opened.value = { key: ++openings, id, initial, intent }
  // 详情替换了主内容：把焦点交给它的标题，键盘和读屏用户都能立刻知道进入了新的上下文。
  await nextTick()
  const heading = document.getElementById('detail-heading')
  heading?.focus({ preventScroll: true })
  heading?.scrollIntoView({ block: 'start' })
}
async function close() {
  opened.value = null
  await nextTick()
  window.scrollTo({ top: scrollTop })
  // 原来的入口还在就回到它上面；它已经不在（例如那条待核对记录已确认）时落到列表标题。
  const target = trigger?.isConnected ? trigger : document.getElementById('tasks-heading')
  target?.focus({ preventScroll: true })
  trigger = null
}
async function unavailable(message: string) {
  await close()
  error.value = message
}
// 读取权限被收回：详情不留在屏幕上。列表和控制记录各自清空。
watch(
  canRead,
  (allowed) => {
    if (allowed) return
    opened.value = null
    error.value = ''
  },
  { flush: 'sync' }
)
// 列表重新读取之后，上一次“详情已收起”的说明不再对应眼前的内容。
watch(
  () => list.busy,
  (busy) => {
    if (busy) error.value = ''
  }
)
</script>
