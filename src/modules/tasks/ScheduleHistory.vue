<template>
  <section class="mt-8 space-y-4" aria-labelledby="schedule-history-title" :aria-busy="busy">
    <header class="flex items-center justify-between gap-4">
      <h3 id="schedule-history-title" class="text-base font-semibold text-foreground">触发记录</h3>
      <Button variant="outline" size="sm" :disabled="busy" @click="refresh">刷新触发记录</Button>
    </header>
    <Alert v-if="error" tone="error">
      {{ error }}{{ occurrences.length ? '；当前为上次成功读取的记录。' : '' }}
    </Alert>
    <!-- 读取状态只在第一次读取时占位；之后的刷新和“加载更多”不让表格上下跳动。 -->
    <p v-if="!occurrences.length && busy" class="text-sm text-muted-foreground">
      正在读取触发记录…
    </p>
    <p v-else-if="!occurrences.length && !error" class="text-sm text-muted-foreground">
      尚无触发记录。
    </p>
    <Table v-if="occurrences.length">
      <TableHeader>
        <TableRow>
          <TableHead class="min-w-[200px]">实例 / 任务</TableHead>
          <TableHead class="min-w-[160px]">计划触发</TableHead>
          <TableHead class="min-w-[150px]">实际投递</TableHead>
          <TableHead class="min-w-[150px]">开始执行</TableHead>
          <TableHead class="min-w-[180px]">状态</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow v-for="item in occurrences" :key="item.id">
          <TableCell>
            <div class="space-y-1">
              <strong class="block break-words text-sm font-semibold text-foreground">{{
                item.id
              }}</strong>
              <small class="block text-xs text-muted-foreground">任务：{{ item.taskId }}</small>
              <TaskLink :task-id="item.taskId" :can-read="canReadTasks" label="查看触发任务" />
            </div>
          </TableCell>
          <TableCell>
            <span class="block whitespace-nowrap text-sm text-foreground tabular-nums">
              {{ item.localPlannedAt.replace('T', ' ') }}
            </span>
            <small class="block text-xs text-muted-foreground">{{ item.timezone }}</small>
            <small v-if="item.coveredFrom" class="block text-xs text-muted-foreground tabular-nums">
              覆盖：{{ formatDateTime(item.coveredFrom) }} — {{ formatDateTime(item.coveredTo) }}
            </small>
          </TableCell>
          <TableCell class="whitespace-nowrap text-muted-foreground tabular-nums">
            {{ formatDateTime(item.dispatchedAt, '尚未投递') }}
          </TableCell>
          <TableCell class="whitespace-nowrap text-muted-foreground tabular-nums">
            {{ formatDateTime(item.startedAt, '尚未执行') }}
          </TableCell>
          <TableCell>
            <div class="space-y-1">
              <Badge :tone="taskStateTones[item.status]">{{ taskStateLabels[item.status] }}</Badge>
              <small class="block text-xs text-muted-foreground">
                {{ occurrenceDecisionLabels[item.decision] }}
              </small>
              <small v-if="item.mergedIntoId" class="block text-xs text-muted-foreground">
                合并至：{{ item.mergedIntoId }}
              </small>
            </div>
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
    <LoadMoreButton v-if="nextCursor" :disabled="busy" @click="more">
      加载更多触发记录
    </LoadMoreButton>
  </section>
</template>
<script setup lang="ts">
import { onMounted } from 'vue'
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
  failureText: '触发记录读取失败，请重试。',
  dropOnFailure: isAccessDenied,
  async read(cursor) {
    const path = `/schedules/${props.scheduleId}/occurrences${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`
    const page = (await api.request<OccurrenceList>(path, { schema: 'OccurrenceList' })).data
    if (page.items.some((item) => item.scheduleId !== props.scheduleId))
      throw new Error('触发记录与当前定时定义不一致。')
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
