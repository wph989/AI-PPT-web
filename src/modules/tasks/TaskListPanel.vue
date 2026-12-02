<template>
  <section class="task-list min-w-0 space-y-4" aria-label="任务列表" :aria-busy="list.busy">
    <header class="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h2 id="tasks-heading" class="sr-only" tabindex="-1">任务列表</h2>
        <p class="text-sm text-muted-foreground">已加载 {{ list.items.length }} 项任务</p>
      </div>
      <div class="flex items-center gap-2">
        <ToggleGroup v-model="layout" :items="layoutOptions" label="显示方式" />
        <Button variant="outline" size="sm" :disabled="list.busy || !canRead" @click="list.refresh">
          刷新
        </Button>
      </div>
    </header>
    <form
      class="space-y-3 rounded-xl border border-border bg-secondary p-4"
      @submit.prevent="list.search(draft)"
    >
      <!-- 读取途中不置灰：回车查询后焦点留在输入框里，期间改了条件会在读完后按最新的再读一次。 -->
      <fieldset :disabled="!canRead" class="flex flex-wrap items-end gap-3">
        <div class="min-w-[220px] max-w-sm flex-[2] space-y-1.5">
          <label :for="searchId" class="block text-xs font-medium text-muted-foreground"
            >搜索任务</label
          >
          <Input
            :id="searchId"
            v-model="draft.query"
            :disabled="!canRead"
            clearable
            placeholder="搜索任务类型或编号"
            maxlength="200"
          />
        </div>
        <div class="w-40 space-y-1.5">
          <label :for="stateId" class="block text-xs font-medium text-muted-foreground">状态</label>
          <Select
            :id="stateId"
            v-model="draft.state"
            :disabled="!canRead"
            :options="stateOptions"
            placeholder="全部状态"
            class="w-full"
          />
        </div>
        <div class="w-44 space-y-1.5">
          <label :for="capabilityId" class="block text-xs font-medium text-muted-foreground">
            任务类型
          </label>
          <Select
            :id="capabilityId"
            v-model="draft.capability"
            :disabled="!canRead"
            :options="capabilityOptions"
            placeholder="全部类型"
            class="w-full"
          />
        </div>
        <Button type="submit" variant="secondary">查询</Button>
        <Button v-if="hasInput || list.filtered" variant="outline" @click="clearFilters">
          清除筛选
        </Button>
      </fieldset>
      <Accordion v-model="advancedOpen">
        <AccordionItem
          value="advanced"
          :title="`更多筛选${draft.queueId || draft.from || draft.to ? '（已设置）' : ''}`"
        >
          <div class="space-y-3">
            <div class="flex flex-wrap items-end gap-3">
              <div class="min-w-[160px] flex-1 space-y-1.5">
                <label :for="queueId" class="block text-xs font-medium text-muted-foreground"
                  >队列</label
                >
                <Input
                  :id="queueId"
                  v-model="draft.queueId"
                  :disabled="!canRead"
                  placeholder="全部队列"
                />
              </div>
              <div class="min-w-[160px] flex-1 space-y-1.5">
                <label :for="fromId" class="block text-xs font-medium text-muted-foreground"
                  >起始日期</label
                >
                <Input :id="fromId" v-model="draft.from" :disabled="!canRead" type="date" />
              </div>
              <div class="min-w-[160px] flex-1 space-y-1.5">
                <label :for="toId" class="block text-xs font-medium text-muted-foreground"
                  >结束日期</label
                >
                <Input :id="toId" v-model="draft.to" :disabled="!canRead" type="date" />
              </div>
            </div>
            <p class="text-xs text-muted-foreground">日期包含起止当天，按 UTC+08:00 筛选。</p>
          </div>
        </AccordionItem>
      </Accordion>
    </form>
    <Alert v-if="list.filterError" tone="error">{{ list.filterError }}</Alert>
    <p v-if="list.busy" class="text-sm text-muted-foreground" role="status">正在读取任务…</p>
    <Alert v-if="list.error" tone="error">
      {{ list.error }}{{ list.items.length ? '；当前为上次成功读取的快照。' : '' }}
    </Alert>
    <Table v-if="list.items.length && layout === 'list'" class="task-table">
      <TableHeader>
        <TableRow>
          <TableHead class="min-w-[180px]">任务</TableHead>
          <TableHead class="min-w-[120px]">状态</TableHead>
          <TableHead class="min-w-[180px]">进度</TableHead>
          <TableHead class="min-w-[160px]">创建时间</TableHead>
          <TableHead class="min-w-[200px]">操作</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow v-for="task in list.items" :key="task.id">
          <TableCell>
            <strong class="block text-sm font-semibold text-foreground">
              {{ taskCapabilityLabel(task.capability) }}
            </strong>
            <span
              class="mt-1 block break-all font-mono text-xs text-muted-foreground"
              :title="task.id"
            >
              编号 {{ task.id.slice(0, 8) }}
            </span>
          </TableCell>
          <TableCell class="whitespace-nowrap">
            <Badge :tone="taskStateTones[task.state]">{{ taskStateLabels[task.state] }}</Badge>
          </TableCell>
          <TableCell>
            <span class="block text-sm text-foreground">{{
              taskWaitMessage(task, canOpenDeck)
            }}</span>
            <small class="block text-xs text-muted-foreground">{{ progressText(task) }}</small>
          </TableCell>
          <TableCell class="whitespace-nowrap text-muted-foreground">
            {{ formatDateTime(task.createdAt) }}
          </TableCell>
          <TableCell class="whitespace-nowrap">
            <TaskRowActions
              :task="task"
              :control-reason="controlReason(task)"
              @open="open(task, $event)"
              @control="(action, event) => open(task, event, action)"
            />
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
    <div
      v-else-if="list.items.length"
      class="task-cards grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
    >
      <Card v-for="task in list.items" :key="task.id" class="flex flex-col gap-3 p-5">
        <header class="flex items-start justify-between gap-3">
          <h3 class="text-base font-semibold text-foreground">
            {{ taskCapabilityLabel(task.capability) }}
          </h3>
          <Badge :tone="taskStateTones[task.state]">{{ taskStateLabels[task.state] }}</Badge>
        </header>
        <p class="text-sm text-muted-foreground">{{ taskWaitMessage(task, canOpenDeck) }}</p>
        <p class="text-xs text-muted-foreground">{{ progressText(task) }}</p>
        <time :datetime="task.createdAt" class="text-xs text-muted-foreground">
          {{ formatDateTime(task.createdAt) }}
        </time>
        <div class="mt-auto pt-2">
          <TaskRowActions
            :task="task"
            :control-reason="controlReason(task)"
            @open="open(task, $event)"
            @control="(action, event) => open(task, event, action)"
          />
        </div>
      </Card>
    </div>
    <EmptyState v-else-if="!list.busy && !list.error" :title="emptyText" />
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
import { computed, reactive, ref, useId } from 'vue'
import type { Task, TaskAction } from '@aippt/protocol/types'
import Accordion from '@/components/ui/Accordion.vue'
import AccordionItem from '@/components/ui/AccordionItem.vue'
import Alert from '@/components/ui/Alert.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import Input from '@/components/ui/Input.vue'
import Select from '@/components/ui/Select.vue'
import Table from '@/components/ui/Table.vue'
import TableBody from '@/components/ui/TableBody.vue'
import TableCell from '@/components/ui/TableCell.vue'
import TableHead from '@/components/ui/TableHead.vue'
import TableHeader from '@/components/ui/TableHeader.vue'
import TableRow from '@/components/ui/TableRow.vue'
import ToggleGroup from '@/components/ui/ToggleGroup.vue'
import { formatDateTime } from '../shared/format'
import CursorPager from '../ui/CursorPager.vue'
import {
  taskCapabilityLabel,
  taskCapabilityLabels,
  taskStateLabels,
  taskStateTones,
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

const searchId = useId(),
  stateId = useId(),
  capabilityId = useId(),
  queueId = useId(),
  fromId = useId(),
  toId = useId()
const layout = ref<'list' | 'cards'>('list')
const layoutOptions = [
  { value: 'list', label: '列表' },
  { value: 'cards', label: '卡片' },
]
const advancedOpen = ref<string[]>([])
const stateOptions = [
  { label: '全部状态', value: '' },
  ...Object.entries(taskStateLabels).map(([value, label]) => ({ value, label })),
]
const capabilityOptions = [
  { label: '全部类型', value: '' },
  ...Object.entries(taskCapabilityLabels).map(([value, label]) => ({ value, label })),
]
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
