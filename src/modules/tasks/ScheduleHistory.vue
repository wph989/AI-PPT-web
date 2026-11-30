<template>
  <section class="history" aria-labelledby="schedule-history-title" :aria-busy="busy">
    <header class="design-heading">
      <h3 id="schedule-history-title">触发记录</h3>
      <ElButton :disabled="busy" native-type="button" @click="refresh">刷新触发记录</ElButton>
    </header>
    <p v-if="error" class="error" role="alert">
      {{ error }}{{ occurrences.length ? '；当前为上次成功读取的记录。' : '' }}
    </p>
    <!-- 读取状态只在第一次读取时占位；之后的刷新和“加载更多”不让表格上下跳动。 -->
    <p v-if="!occurrences.length && busy" class="muted">正在读取触发记录…</p>
    <p v-else-if="!occurrences.length && !error" class="muted">尚无触发记录。</p>
    <ResourceTable v-if="occurrences.length" :data="occurrences" hide-empty>
      <OccurrenceColumn min-width="200">
        <template #header>实例 / 任务</template>
        <template #default="{ row: item }">
          <strong class="record-id">{{ item.id }}</strong>
          <small>任务：{{ item.taskId }}</small>
          <TaskLink :task-id="item.taskId" :can-read="canReadTasks" label="查看触发任务" />
        </template>
      </OccurrenceColumn>
      <OccurrenceColumn min-width="160">
        <template #header>计划触发</template>
        <template #default="{ row: item }">
          {{ item.localPlannedAt.replace('T', ' ') }}<small>{{ item.timezone }}</small
          ><small v-if="item.coveredFrom"
            >覆盖：{{ formatDateTime(item.coveredFrom) }} —
            {{ formatDateTime(item.coveredTo) }}</small
          >
        </template>
      </OccurrenceColumn>
      <OccurrenceColumn min-width="160">
        <template #header>实际投递</template>
        <template #default="{ row: item }">{{
          formatDateTime(item.dispatchedAt, '尚未投递')
        }}</template>
      </OccurrenceColumn>
      <OccurrenceColumn min-width="160">
        <template #header>开始执行</template>
        <template #default="{ row: item }">{{
          formatDateTime(item.startedAt, '尚未执行')
        }}</template>
      </OccurrenceColumn>
      <OccurrenceColumn min-width="200">
        <template #header>状态</template>
        <template #default="{ row: item }">
          <span class="design-pill" :class="{ failed: item.status === 'failed' }">{{
            taskStateLabels[item.status]
          }}</span><small>{{ occurrenceDecisionLabels[item.decision] }}</small
          ><small v-if="item.mergedIntoId">合并至：{{ item.mergedIntoId }}</small>
        </template>
      </OccurrenceColumn>
    </ResourceTable>
    <LoadMoreButton v-if="nextCursor" :disabled="busy" @click="more">
      加载更多触发记录
    </LoadMoreButton>
  </section>
</template>
<script setup lang="ts">
import { onMounted } from 'vue'
import { ElButton, ElTableColumn } from 'element-plus'
import type { OccurrenceList, ScheduleOccurrence } from '@aippt/protocol/types'
import { api, isAccessDenied } from '../shared/api'
import { useAppendList } from '../shared/cursor-list'
import { holdFocus } from '../shared/focus'
import { formatDateTime } from '../shared/format'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import ResourceTable from '../ui/ResourceTable.vue'
import { occurrenceDecisionLabels } from './schedule-rule'
import { taskStateLabels } from './task-labels'
import TaskLink from './TaskLink.vue'

/** 一条定时规则的触发记录。随规则的编辑抽屉出现，每条规则各是一个实例。 */
const props = defineProps<{ scheduleId: string; canReadTasks: boolean }>()
// 列组件不随表格推导行类型，显式绑定协议类型才能保留单元格的严格检查。
const OccurrenceColumn = ElTableColumn<ScheduleOccurrence>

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
<style scoped>
.history {
  margin-top: 32px;
}
.history .design-heading {
  align-items: center;
  margin-bottom: 16px;
}
.history h3 {
  margin: 0;
}
.record-id {
  font-size: 15px;
  overflow-wrap: anywhere;
}
</style>
