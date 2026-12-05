<template>
  <section class="mt-8 space-y-4" aria-labelledby="schedule-history-title" :aria-busy="busy">
    <header class="flex items-center justify-between gap-4">
      <h3 id="schedule-history-title" class="text-base font-semibold text-foreground">
        {{ translate('task.scheduleForm.occurrenceHistory') }}
      </h3>
      <Button variant="outline" size="sm" :disabled="busy" @click="refresh">
        {{ translate('task.scheduleForm.refreshOccurrences') }}
      </Button>
    </header>
    <Alert v-if="error" tone="error">
      {{ error }}{{ occurrences.length ? translate('task.scheduleForm.historyStale') : '' }}
    </Alert>
    <!-- 读取状态只在第一次读取时占位；之后的刷新和“加载更多”不让表格上下跳动。 -->
    <p v-if="!occurrences.length && busy" class="text-sm text-muted-foreground">
      {{ translate('task.scheduleForm.historyLoading') }}
    </p>
    <p v-else-if="!occurrences.length && !error" class="text-sm text-muted-foreground">
      {{ translate('task.scheduleForm.noOccurrences') }}
    </p>
    <Table v-if="occurrences.length">
      <TableHeader>
        <TableRow>
          <TableHead class="min-w-[200px]">{{
            translate('task.scheduleForm.instanceTask')
          }}</TableHead>
          <TableHead class="min-w-[160px]">{{
            translate('task.scheduleForm.plannedRun')
          }}</TableHead>
          <TableHead class="min-w-[150px]">{{
            translate('task.scheduleForm.dispatchedAt')
          }}</TableHead>
          <TableHead class="min-w-[150px]">{{
            translate('task.scheduleForm.startedAt')
          }}</TableHead>
          <TableHead class="min-w-[180px]">{{ translate('task.scheduleForm.status') }}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow v-for="item in occurrences" :key="item.id">
          <TableCell>
            <div class="space-y-1">
              <strong class="block break-words text-sm font-semibold text-foreground">{{
                item.id
              }}</strong>
              <small class="block text-xs text-muted-foreground">
                {{ translate('task.scheduleForm.taskId', { id: item.taskId }) }}
              </small>
              <TaskLink
                :task-id="item.taskId"
                :can-read="canReadTasks"
                :label="translate('task.scheduleForm.viewTriggeredTask')"
              />
            </div>
          </TableCell>
          <TableCell>
            <span class="block whitespace-nowrap text-sm text-foreground tabular-nums">
              {{ item.localPlannedAt.replace('T', ' ') }}
            </span>
            <small class="block text-xs text-muted-foreground">{{ item.timezone }}</small>
            <small v-if="item.coveredFrom" class="block text-xs text-muted-foreground tabular-nums">
              {{ translate('task.scheduleForm.coveredRange') }}
              {{ formatDateTime(item.coveredFrom) }} — {{ formatDateTime(item.coveredTo) }}
            </small>
          </TableCell>
          <TableCell class="whitespace-nowrap text-muted-foreground tabular-nums">
            {{ formatDateTime(item.dispatchedAt, translate('task.scheduleForm.notDispatched')) }}
          </TableCell>
          <TableCell class="whitespace-nowrap text-muted-foreground tabular-nums">
            {{ formatDateTime(item.startedAt, translate('task.scheduleForm.notStarted')) }}
          </TableCell>
          <TableCell>
            <div class="space-y-1">
              <Badge :tone="taskStateTones[item.status]">{{ taskStateLabels[item.status] }}</Badge>
              <small class="block text-xs text-muted-foreground">
                {{ occurrenceDecisionLabels[item.decision] }}
              </small>
              <small v-if="item.mergedIntoId" class="block text-xs text-muted-foreground">
                {{ translate('task.scheduleForm.mergedInto', { id: item.mergedIntoId }) }}
              </small>
            </div>
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
    <LoadMoreButton v-if="nextCursor" :disabled="busy" @click="more">
      {{ translate('task.scheduleForm.moreOccurrences') }}
    </LoadMoreButton>
  </section>
</template>
<script setup lang="ts">
import { onMounted } from 'vue'
import { useLocale } from './messages'
import type { OccurrenceList, ScheduleOccurrence } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Table from '@/components/ui/Table.vue'
import TableBody from '@/components/ui/TableBody.vue'
import TableCell from '@/components/ui/TableCell.vue'
import TableHead from '@/components/ui/TableHead.vue'
import TableHeader from '@/components/ui/TableHeader.vue'
import TableRow from '@/components/ui/TableRow.vue'
import { api, isAccessDenied } from '../shared/api'
import { useAppendList } from '../shared/cursor-list'
import { holdFocus } from '../shared/focus'
import { formatDateTime } from '../shared/format'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import { occurrenceDecisionLabels } from './schedule-rule'
import { taskStateLabels, taskStateTones } from './task-labels'
import TaskLink from './TaskLink.vue'

/** 一条定时规则的触发记录。随规则的编辑抽屉出现，每条规则各是一个实例。 */
const props = defineProps<{ scheduleId: string; canReadTasks: boolean }>()
const { translate } = useLocale()

const {
  items: occurrences,
  busy,
  error,
  nextCursor,
  more,
  reload,
  refresh: follow,
} = useAppendList<ScheduleOccurrence>({
  // 抽屉只在有读取权限时存在。
  canRead: () => true,
  key: (item) => item.id,
  get failureText() {
    return translate('task.scheduleForm.historyReadFailed')
  },
  dropOnFailure: isAccessDenied,
  async read(cursor) {
    const path = `/schedules/${props.scheduleId}/occurrences${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`
    const page = (await api.request<OccurrenceList>(path, { schema: 'OccurrenceList' })).data
    if (page.items.some((item) => item.scheduleId !== props.scheduleId))
      throw new Error(translate('task.scheduleForm.historyMismatch'))
    return page
  },
})

async function refresh() {
  // 读取期间按钮置灰：结束后把焦点交还给它。已经展开的后续记录原样留着。
  const releaseFocus = holdFocus()
  await follow()
  void releaseFocus()
}
onMounted(reload)
</script>
