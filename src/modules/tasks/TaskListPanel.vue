<template>
  <section
    class="task-list min-w-0 space-y-4"
    :aria-label="translate('task.label.taskList')"
    :aria-busy="list.busy"
  >
    <PageHeader id="tasks-heading" tag="h2" :title="translate('task.label.taskList')">
      <template #summary>
        <p class="text-sm text-muted-foreground">
          {{ translate('task.label.loadedCount', { count: list.items.length }) }}
        </p>
      </template>
      <template #actions>
        <ToggleGroup
          v-model="layout"
          :items="layoutOptions"
          :label="translate('task.label.layout')"
        />
        <Button variant="ghost" size="sm" :disabled="list.busy || !canRead" @click="list.refresh">
          <RefreshCw class="size-4" aria-hidden="true" />
          {{ translate('task.label.refresh') }}
        </Button>
      </template>
    </PageHeader>
    <form role="search" class="space-y-3" @submit.prevent="list.search(draft)">
      <!-- 读取途中不置灰：回车查询后焦点留在输入框里，期间改了条件会在读完后按最新的再读一次。 -->
      <fieldset :disabled="!canRead" class="workspace-toolbar">
        <label class="sr-only" :for="searchId">{{ translate('task.label.search') }}</label>
        <SearchField
          :id="searchId"
          v-model="draft.query"
          :disabled="!canRead"
          :placeholder="translate('task.label.searchPlaceholder')"
          maxlength="200"
        />
        <Select
          v-model="draft.state"
          :aria-label="translate('task.label.status')"
          :disabled="!canRead"
          :options="stateOptions"
          class="w-36"
        />
        <Select
          v-model="draft.capability"
          :aria-label="translate('task.label.type')"
          :disabled="!canRead"
          :options="capabilityOptions"
          class="w-44"
        />
        <Button
          variant="outline"
          class="min-h-10"
          :aria-expanded="advancedOpen"
          :aria-controls="advancedId"
          @click="advancedOpen = !advancedOpen"
        >
          <SlidersHorizontal class="size-4" aria-hidden="true" />
          {{
            translate(
              draft.queueId || draft.from || draft.to
                ? 'task.label.moreFiltersSet'
                : 'task.label.moreFilters'
            )
          }}
          <ChevronDown class="size-4" :class="{ 'rotate-180': advancedOpen }" aria-hidden="true" />
        </Button>
        <Button type="submit" class="min-h-10">{{ translate('task.label.query') }}</Button>
        <Button v-if="hasInput || list.filtered" variant="ghost" @click="clearFilters">
          {{ translate('task.label.clear') }}
        </Button>
      </fieldset>
      <div
        v-show="advancedOpen"
        :id="advancedId"
        class="rounded-xl border border-border bg-card p-4"
      >
        <div class="space-y-3">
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
          <p class="text-xs text-muted-foreground">{{ translate('task.label.dateHint') }}</p>
        </div>
      </div>
    </form>
    <Alert v-if="list.filterError" tone="error">{{ list.filterError }}</Alert>
    <p v-if="list.busy" class="text-sm text-muted-foreground" role="status">
      {{ translate('task.label.loadingTasks') }}
    </p>
    <Alert v-if="list.error" tone="error">
      {{ list.error }}{{ list.items.length ? translate('task.label.staleSnapshot') : '' }}
    </Alert>
    <Card v-if="list.items.length && layout === 'list'" class="overflow-hidden">
      <Table class="task-table rounded-none border-0" :label="translate('task.label.taskTable')">
        <TableHeader>
          <TableRow>
            <TableHead class="min-w-[150px]">{{ translate('task.label.task') }}</TableHead>
            <TableHead class="min-w-[105px]">{{ translate('task.label.status') }}</TableHead>
            <TableHead class="min-w-[180px]">{{ translate('task.label.progress') }}</TableHead>
            <TableHead class="min-w-[160px]">{{ translate('task.label.created') }}</TableHead>
            <TableHead class="w-px whitespace-nowrap text-right">{{
              translate('task.label.actions')
            }}</TableHead>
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
                {{ translate('task.label.id') }} {{ task.id.slice(0, 8) }}
              </span>
            </TableCell>
            <TableCell class="whitespace-nowrap">
              <Badge :tone="taskStateTones[task.state]">{{ taskStateLabels[task.state] }}</Badge>
            </TableCell>
            <TableCell>
              <span class="block text-sm text-foreground">{{
                taskWaitMessage(task, canOpenDeck)
              }}</span>
              <small class="block text-xs text-muted-foreground tabular-nums">{{
                progressText(task)
              }}</small>
            </TableCell>
            <TableCell class="whitespace-nowrap text-muted-foreground tabular-nums">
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
    </Card>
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
    <EmptyState
      v-else-if="!list.busy && !list.error"
      :title="emptyText"
      :visual="!canRead ? 'locked' : list.filtered ? 'no-match' : 'tray'"
      :description="canRead && !list.filtered ? translate('task.label.emptyHint') : undefined"
    >
      <template v-if="canRead && list.filtered" #actions>
        <Button variant="outline" @click="clearFilters">{{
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
import CursorPager from '../ui/CursorPager.vue'
import PageHeader from '../ui/PageHeader.vue'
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
const { translate } = useLocale()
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
