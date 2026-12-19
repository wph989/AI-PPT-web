<template>
  <section
    class="task-list min-w-0 space-y-4"
    :aria-label="translate('task.label.taskList')"
    :aria-busy="list.busy"
  >
    <header class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-2.5">
        <h2
          id="tasks-heading"
          tabindex="-1"
          class="m-0 text-[15px] font-semibold tracking-[-0.015em] text-foreground focus:not(:focus-visible):outline-none"
        >
          {{ translate('task.label.taskList') }}
        </h2>
        <span
          v-if="canRead"
          class="rounded-md border border-border bg-secondary px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums"
        >
          {{
            list.total !== null && list.total !== undefined
              ? `${list.total}`
              : translate('task.label.loadedCount', { count: list.items.length })
          }}
        </span>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <ToggleGroup
          v-model="layout"
          :items="layoutOptions"
          :label="translate('task.label.layout')"
        />
        <Button variant="outline" size="sm" :disabled="list.busy || !canRead" @click="list.refresh">
          <RefreshCw class="size-3.5" aria-hidden="true" />
          {{ translate('task.label.refresh') }}
        </Button>
      </div>
    </header>

    <div v-if="canRead && list.items.length" class="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <BentoMetricCard
        :label="isEn ? 'Page Tasks' : '当前页任务'"
        :value="list.items.length"
        tone="neutral"
      />
      <BentoMetricCard
        :label="isEn ? 'Active & Queued' : '执行与排队'"
        :value="activeCount"
        :tone="activeCount > 0 ? 'brand' : 'neutral'"
      />
      <BentoMetricCard
        :label="isEn ? 'Awaiting Action' : '暂停或待确认'"
        :value="waitingCount"
        :tone="waitingCount > 0 ? 'warning' : 'neutral'"
      />
      <BentoMetricCard
        :label="isEn ? 'Failed' : '异常失败'"
        :value="failedCount"
        :tone="failedCount > 0 ? 'danger' : 'neutral'"
      />
    </div>

    <form role="search" class="space-y-2.5" @submit.prevent="list.search(draft)">
      <!-- 读取途中不置灰：回车查询后焦点留在输入框里，期间改了条件会在读完后按最新的再读一次。 -->
      <fieldset
        :disabled="!canRead"
        class="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-2.5"
      >
        <label class="sr-only" :for="searchId">{{ translate('task.label.search') }}</label>
        <SearchField
          :id="searchId"
          v-model="draft.query"
          class="min-w-[220px] flex-1"
          :disabled="!canRead"
          :placeholder="translate('task.label.searchPlaceholder')"
          maxlength="200"
        />
        <Select
          v-model="draft.state"
          :aria-label="translate('task.label.status')"
          :disabled="!canRead"
          :options="stateOptions"
          size="sm"
          class="w-32"
        />
        <Select
          v-model="draft.capability"
          :aria-label="translate('task.label.type')"
          :disabled="!canRead"
          :options="capabilityOptions"
          size="sm"
          class="w-40"
        />
        <Button
          variant="outline"
          size="sm"
          :aria-expanded="advancedOpen"
          :aria-controls="advancedId"
          @click="advancedOpen = !advancedOpen"
        >
          <SlidersHorizontal class="size-3.5" aria-hidden="true" />
          {{
            translate(
              draft.queueId || draft.from || draft.to
                ? 'task.label.moreFiltersSet'
                : 'task.label.moreFilters'
            )
          }}
          <ChevronDown
            class="size-3.5 transition-transform"
            :class="{ 'rotate-180': advancedOpen }"
            aria-hidden="true"
          />
        </Button>
        <Button type="submit" size="sm">{{ translate('task.label.query') }}</Button>
        <Button v-if="hasInput || list.filtered" variant="ghost" size="sm" @click="clearFilters">
          {{ translate('task.label.clear') }}
        </Button>
      </fieldset>

      <div
        v-show="advancedOpen"
        :id="advancedId"
        class="rounded-lg border border-border bg-card p-3.5"
      >
        <div class="space-y-2.5">
          <div class="flex flex-wrap items-end gap-3">
            <FormField
              class="min-w-[160px] flex-1"
              :id="queueId"
              :label="translate('task.label.queue')"
            >
              <Input
                :id="queueId"
                v-model="draft.queueId"
                :disabled="!canRead"
                :placeholder="translate('task.label.allQueues')"
              />
            </FormField>
            <FormField
              class="min-w-[160px] flex-1"
              :id="fromId"
              :label="translate('task.label.from')"
            >
              <Input :id="fromId" v-model="draft.from" :disabled="!canRead" type="date" />
            </FormField>
            <FormField class="min-w-[160px] flex-1" :id="toId" :label="translate('task.label.to')">
              <Input :id="toId" v-model="draft.to" :disabled="!canRead" type="date" />
            </FormField>
          </div>
          <p class="m-0 text-xs text-muted-foreground">{{ translate('task.label.dateHint') }}</p>
        </div>
      </div>
    </form>

    <Alert v-if="list.filterError" tone="error">{{ list.filterError }}</Alert>
    <p v-if="list.busy" class="text-xs text-muted-foreground" role="status">
      {{ translate('task.label.loadingTasks') }}
    </p>
    <Alert v-if="list.error" tone="error">
      {{ list.error }}{{ list.items.length ? translate('task.label.staleSnapshot') : '' }}
    </Alert>

    <div v-if="list.items.length && layout === 'list'" class="data-table-frame">
      <Table
        class="task-table data-table rounded-none border-0"
        :label="translate('task.label.taskTable')"
      >
        <TableHeader>
          <TableRow>
            <TableHead class="min-w-[200px]">{{ translate('task.label.task') }}</TableHead>
            <TableHead class="w-28">{{ translate('task.label.status') }}</TableHead>
            <TableHead class="min-w-[220px]">{{ translate('task.label.progress') }}</TableHead>
            <TableHead class="w-44">{{ translate('task.label.created') }}</TableHead>
            <TableHead class="w-px whitespace-nowrap text-right">{{
              translate('task.label.actions')
            }}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow v-for="task in list.items" :key="task.id">
            <TableCell>
              <div class="flex items-center gap-2 min-w-0">
                <strong class="truncate text-[13px] font-semibold text-foreground">
                  {{ taskCapabilityLabel(task.capability) }}
                </strong>
                <code
                  class="shrink-0 rounded bg-secondary px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground"
                  :title="task.id"
                >
                  {{ task.id.slice(0, 8) }}
                </code>
              </div>
            </TableCell>
            <TableCell class="whitespace-nowrap">
              <Badge :tone="taskStateTones[task.state]">{{ taskStateLabels[task.state] }}</Badge>
            </TableCell>
            <TableCell>
              <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px]">
                <span class="truncate max-w-[320px] text-foreground">{{
                  taskWaitMessage(task, canOpenDeck)
                }}</span>
                <span class="text-xs text-muted-foreground tabular-nums">
                  · {{ progressText(task) }}
                </span>
              </div>
            </TableCell>
            <TableCell class="whitespace-nowrap text-xs text-muted-foreground tabular-nums">
              {{ formatDateTime(task.createdAt) }}
            </TableCell>
            <TableCell class="whitespace-nowrap [&>div]:flex-nowrap [&>div]:justify-end">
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
    </div>

    <div
      v-else-if="list.items.length"
      class="task-cards grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3"
    >
      <Card v-for="task in list.items" :key="task.id" class="flex flex-col gap-2.5 p-4">
        <header class="flex items-start justify-between gap-2.5">
          <div class="min-w-0">
            <h3 class="m-0 truncate text-sm font-semibold text-foreground">
              {{ taskCapabilityLabel(task.capability) }}
            </h3>
            <code class="font-mono text-[11px] text-muted-foreground" :title="task.id">
              {{ task.id.slice(0, 8) }}
            </code>
          </div>
          <Badge :tone="taskStateTones[task.state]">{{ taskStateLabels[task.state] }}</Badge>
        </header>
        <p class="m-0 text-xs text-foreground">{{ taskWaitMessage(task, canOpenDeck) }}</p>
        <div
          class="flex items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums"
        >
          <span>{{ progressText(task) }}</span>
          <time :datetime="task.createdAt">{{ formatDateTime(task.createdAt) }}</time>
        </div>
        <div class="mt-auto border-t border-border/70 pt-2.5">
          <TaskRowActions
            :task="task"
            :control-reason="controlReason(task)"
            @open="open(task, $event)"
            @control="(action, event) => open(task, event, action)"
          />
        </div>
      </Card>
    </div>

    <EmptyState
      v-else-if="!list.busy && !list.error"
      :title="emptyText"
      :visual="!canRead ? 'locked' : list.filtered ? 'no-match' : 'tray'"
      :description="canRead && !list.filtered ? translate('task.label.emptyHint') : undefined"
    >
      <template v-if="canRead && list.filtered" #actions>
        <Button variant="outline" size="sm" @click="clearFilters">{{
          translate('task.label.showAll')
        }}</Button>
      </template>
    </EmptyState>

    <CursorPager
      id="task-page-size"
      :page="list.pageIndex + 1"
      :count="list.items.length"
      :total="list.total"
      :size="list.limit"
      :has-next="!!list.nextCursor"
      :disabled="list.busy || !canRead"
      @size="list.resize"
      @first="list.first"
      @previous="list.previous"
      @next="list.next"
    />
  </section>
</template>
<script setup lang="ts">
import FormField from '@/components/ui/FormField.vue'
import { computed, reactive, ref, useId } from 'vue'
import type { Task, TaskAction } from '@aippt/protocol/types'
import { ChevronDown, RefreshCw, SlidersHorizontal } from '@lucide/vue'
import SearchField from '@/components/ui/SearchField.vue'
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
import BentoMetricCard from '../ui/BentoMetricCard.vue'
import CursorPager from '../ui/CursorPager.vue'
import {
  taskCapabilityLabel,
  taskCapabilityLabels,
  taskStateLabels,
  taskStateTones,
  taskWaitMessage,
} from './task-labels'
import TaskRowActions from './TaskRowActions.vue'
import { useLocale } from './messages'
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
  advancedId = useId(),
  queueId = useId(),
  fromId = useId(),
  toId = useId()
const { locale, translate } = useLocale()
const isEn = computed(() => locale.value === 'en-US')
const layout = ref<'list' | 'cards'>('list')
const layoutOptions = computed(() => [
  { value: 'list', label: translate('task.label.list') },
  { value: 'cards', label: translate('task.label.cards') },
])
const advancedOpen = ref(false)
const stateOptions = computed(() => [
  { label: translate('task.label.allStates'), value: '' },
  ...Object.entries(taskStateLabels).map(([value, label]) => ({ value, label })),
])
const capabilityOptions = computed(() => [
  { label: translate('task.label.allTypes'), value: '' },
  ...Object.entries(taskCapabilityLabels).map(([value, label]) => ({ value, label })),
])

const activeCount = computed(
  () => props.list.items.filter((item) => ['queued', 'running'].includes(item.state)).length
)
const waitingCount = computed(
  () => props.list.items.filter((item) => item.state === 'paused' || !!item.waitReason).length
)
const failedCount = computed(
  () => props.list.items.filter((item) => item.state === 'failed').length
)

/** 筛选表单里还没有提交的输入：点“查询”才生效。 */
const draft = reactive(noTaskFilters())
const hasInput = computed(() => Object.values(draft).some(Boolean))
const emptyText = computed(() => {
  if (!props.canRead) return translate('task.label.readDenied')
  return translate(props.list.filtered ? 'task.label.filterEmpty' : 'task.label.empty')
})

const progressText = (task: Task) =>
  translate('task.label.completedUnits', {
    completed: task.progress.completedUnits,
    total: task.progress.totalUnits ?? translate('task.label.undetermined'),
  })
function clearFilters() {
  Object.assign(draft, noTaskFilters())
  document.getElementById(searchId)?.focus()
  props.list.search(draft)
}
function open(task: Task, event: MouseEvent, intent?: TaskAction) {
  // 事件派发结束后 currentTarget 会被清空，这里立刻取出触发按钮，返回列表时焦点要回到它上面。
  const trigger = event.currentTarget instanceof HTMLElement ? event.currentTarget : null
  emit('open', task, trigger, intent)
}
</script>
