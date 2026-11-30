<template>
  <section class="task-list" aria-label="任务列表" :aria-busy="list.busy">
    <header class="design-heading">
      <div>
        <h2 id="tasks-heading" class="sr-only" tabindex="-1">任务列表</h2>
        <p class="muted">已加载 {{ list.items.length }} 项任务</p>
      </div>
      <CollectionViewToggle v-model="layout" label="显示方式">
        <ElButton :disabled="list.busy || !canRead" native-type="button" @click="list.refresh">
          刷新
        </ElButton>
      </CollectionViewToggle>
    </header>
    <form class="resource-toolbar task-filters" @submit.prevent="list.search(draft)">
      <!-- 读取途中不置灰：回车查询后焦点留在输入框里，期间改了条件会在读完后按最新的再读一次。 -->
      <fieldset :disabled="!canRead" class="task-filter-fields">
        <label class="search-field"
          >搜索任务<input v-model="draft.query" placeholder="搜索任务类型或编号" maxlength="200"
        /></label>
        <label
          >状态<select v-model="draft.state">
            <option value="">全部状态</option>
            <option v-for="(name, value) in taskStateLabels" :key="value" :value="value">
              {{ name }}
            </option>
          </select></label
        >
        <label
          >任务类型<select v-model="draft.capability">
            <option value="">全部类型</option>
            <option v-for="(name, value) in taskCapabilityLabels" :key="value" :value="value">
              {{ name }}
            </option>
          </select></label
        >
        <details class="advanced-filters">
          <summary>
            更多筛选{{ draft.queueId || draft.from || draft.to ? '（已设置）' : '' }}
          </summary>
          <div class="row-actions">
            <label>队列<input v-model="draft.queueId" placeholder="全部队列" /></label>
            <label>起始日期<input v-model="draft.from" type="date" /></label>
            <label>结束日期<input v-model="draft.to" type="date" /></label>
          </div>
          <p class="muted">日期包含起止当天，按 UTC+08:00 筛选。</p>
        </details>
        <ElButton native-type="submit">查询</ElButton>
        <ElButton v-if="hasInput || list.filtered" native-type="button" @click="clearFilters">
          清除筛选
        </ElButton>
      </fieldset>
    </form>
    <p v-if="list.filterError" role="alert" class="error">{{ list.filterError }}</p>
    <p v-if="list.busy" role="status">正在读取任务…</p>
    <p v-if="list.error" role="alert" class="error">
      {{ list.error }}{{ list.items.length ? '；当前为上次成功读取的快照。' : '' }}
    </p>
    <ResourceTable
      v-if="list.items.length && layout === 'list'"
      class="task-table"
      :data="list.items"
      hide-empty
    >
      <TaskColumn min-width="200">
        <template #header>任务</template>
        <template #default="{ row: task }">
          <strong class="task-capability">{{ taskCapabilityLabel(task.capability) }}</strong>
          <span class="task-id" :title="task.id">编号 {{ task.id.slice(0, 8) }}</span>
        </template>
      </TaskColumn>
      <TaskColumn min-width="160">
        <template #header>状态</template>
        <template #default="{ row: task }">
          <span class="design-pill" :class="{ failed: task.state === 'failed' }">{{
            taskStateLabels[task.state]
          }}</span>
        </template>
      </TaskColumn>
      <TaskColumn min-width="160">
        <template #header>进度</template>
        <template #default="{ row: task }">
          {{ taskWaitMessage(task, canOpenDeck) }}<small>{{ progressText(task) }}</small>
        </template>
      </TaskColumn>
      <TaskColumn min-width="160">
        <template #header>创建时间</template>
        <template #default="{ row: task }">{{ formatDateTime(task.createdAt) }}</template>
      </TaskColumn>
      <TaskColumn min-width="240">
        <template #header>操作</template>
        <template #default="{ row: task }">
          <TaskRowActions
            :task="task"
            :control-reason="controlReason(task)"
            @open="open(task, $event)"
            @control="(action, event) => open(task, event, action)"
          />
        </template>
      </TaskColumn>
    </ResourceTable>
    <ResourceGrid v-else-if="list.items.length" class="task-cards">
      <ResourceCard v-for="task in list.items" :key="task.id">
        <header>
          <h3>{{ taskCapabilityLabel(task.capability) }}</h3>
          <span class="design-pill" :class="{ failed: task.state === 'failed' }">{{
            taskStateLabels[task.state]
          }}</span>
        </header>
        <p class="muted">{{ taskWaitMessage(task, canOpenDeck) }}</p>
        <p class="task-progress">{{ progressText(task) }}</p>
        <time :datetime="task.createdAt">{{ formatDateTime(task.createdAt) }}</time>
        <TaskRowActions
          :task="task"
          :control-reason="controlReason(task)"
          @open="open(task, $event)"
          @control="(action, event) => open(task, event, action)"
        />
      </ResourceCard>
    </ResourceGrid>
    <p v-else-if="!list.busy && !list.error" class="design-empty">
      {{ emptyText }}
    </p>
    <CursorPager
      id="task-page-size"
      :page="list.pageIndex + 1"
      :count="list.items.length"
      :total="list.total"
      :size="list.limit"
      :has-next="!!list.nextCursor"
      :disabled="list.busy || !canRead"
      @size="list.resize"
      @previous="list.previous"
      @next="list.next"
    />
  </section>
</template>
<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { ElButton, ElTableColumn } from 'element-plus'
import type { Task, TaskAction } from '@aippt/protocol/types'
import { formatDateTime } from '../shared/format'
import CollectionViewToggle from '../ui/CollectionViewToggle.vue'
import CursorPager from '../ui/CursorPager.vue'
import ResourceCard from '../ui/ResourceCard.vue'
import ResourceGrid from '../ui/ResourceGrid.vue'
import ResourceTable from '../ui/ResourceTable.vue'
import {
  taskCapabilityLabel,
  taskCapabilityLabels,
  taskStateLabels,
  taskWaitMessage,
} from './task-labels'
import TaskRowActions from './TaskRowActions.vue'
import { noTaskFilters, type TaskListModel } from './use-task-list'

/**
 * 任务列表：筛选、表格或卡片、分页。
 * 打开详情时这个面板只是被隐藏，筛选输入、所在页和触发按钮都留着，返回时原样回到这里。
 */
const props = defineProps<{
  list: TaskListModel
  canRead: boolean
  canOpenDeck: boolean
  /** 某项任务的控制按钮现在不能用的原因；可以用时返回空串。 */
  controlReason: (task: Task) => string
}>()
const emit = defineEmits<{
  /** 打开任务详情。intent：用户在行上直接点了某个控制，进入详情后接着发起。 */
  open: [task: Task, trigger: HTMLElement | null, intent?: TaskAction]
}>()
// 列组件不随表格推导行类型，显式绑定协议类型才能保留单元格的严格检查。
const TaskColumn = ElTableColumn<Task>

const layout = ref<'list' | 'cards'>('list')
/** 筛选表单里还没有提交的输入：点“查询”才生效。 */
const draft = reactive(noTaskFilters())
const hasInput = computed(() => Object.values(draft).some(Boolean))
const emptyText = computed(() => {
  if (!props.canRead) return '当前没有读取任务的权限。'
  return '暂无符合条件的任务。创作和内容检查任务会显示在这里。'
})

const progressText = (task: Task) =>
  `已完成 ${task.progress.completedUnits} / ${task.progress.totalUnits ?? '待确定'} 执行记录`
function clearFilters() {
  Object.assign(draft, noTaskFilters())
  props.list.search(draft)
}
function open(task: Task, event: MouseEvent, intent?: TaskAction) {
  // 事件派发结束后 currentTarget 会被清空，这里立刻取出触发按钮，返回列表时焦点要回到它上面。
  const trigger = event.currentTarget instanceof HTMLElement ? event.currentTarget : null
  emit('open', task, trigger, intent)
}
</script>
<style scoped>
.task-list {
  min-width: 0;
}
.task-filters {
  flex-wrap: wrap;
  gap: 14px 12px;
}
.task-filter-fields {
  display: contents;
}
.task-filters label {
  flex: 1 1 132px;
  max-width: 180px;
  font-size: 15px;
}
.task-filters .search-field {
  flex: 2 1 260px;
  max-width: 360px;
}
.task-filters input,
.task-filters select {
  padding: 9px 8px;
  font-size: 15px;
}
.advanced-filters {
  flex-basis: 100%;
  order: 1;
}
.advanced-filters summary {
  padding: 10px 0;
  color: var(--ui-muted);
  cursor: pointer;
}
.task-capability {
  display: block;
  font-size: 16px;
}
.task-id {
  display: block;
  max-width: 200px;
  margin-top: 6px;
  color: #52647d;
  font-size: 13px;
  overflow-wrap: anywhere;
}
.task-cards header {
  display: flex;
  align-items: start;
  justify-content: space-between;
  gap: 14px;
}
.task-cards h3 {
  margin: 0;
}
.task-cards time,
.task-progress {
  color: var(--ui-muted);
  font-size: 14px;
}
.task-cards .row-actions {
  margin-top: 20px;
}
</style>
