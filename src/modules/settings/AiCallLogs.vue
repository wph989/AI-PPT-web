<template>
  <section class="space-y-4" aria-labelledby="call-logs-title" :aria-busy="busy">
    <h2 id="call-logs-title" class="sr-only">{{ translate('调用记录') }}</h2>

    <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <BentoMetricCard
        :label="translate('匹配调用总数')"
        :value="total ?? items.length"
        :meta="translate('按当前筛选范围统计')"
      />
      <BentoMetricCard
        :label="translate('本页成功率')"
        :value="successRateLabel"
        :badge="items.length ? `${succeededCount}/${items.length}` : undefined"
        :badge-tone="succeededCount === items.length && items.length > 0 ? 'success' : 'neutral'"
      />
      <BentoMetricCard
        :label="translate('平均响应耗时')"
        :value="avgLatencyLabel"
        :meta="translate('已确认耗时的请求均值')"
      />
      <BentoMetricCard
        :label="translate('异常 / 处理中')"
        :value="issueOrPendingCount"
        :badge="issueOrPendingCount > 0 ? translate('需关注') : translate('正常')"
        :badge-tone="issueOrPendingCount > 0 ? 'warning' : 'success'"
      />
    </div>

    <DataToolbar>
      <template #search>
        <form class="flex items-center gap-2" @submit.prevent="search">
          <div class="relative min-w-[220px] flex-1">
            <Search
              class="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              :id="queryFilterId"
              v-model="draft.query"
              size="sm"
              clearable
              maxlength="200"
              class="pl-8"
              :aria-label="translate('搜索服务商、模型或请求 ID')"
              :placeholder="translate('搜索服务商、模型或调用 ID…')"
              :disabled="busy"
              @clear="search"
            />
          </div>
          <Button variant="outline" size="sm" :disabled="busy || !canUse" type="submit">
            {{ translate('查询') }}
          </Button>
        </form>
      </template>

      <template #filters>
        <Select
          :id="featureKeyId"
          v-model="draft.featureKey"
          size="sm"
          class="w-[144px]"
          :aria-label="translate('业务功能')"
          :options="featureFilterOptions"
          :disabled="busy"
          @change="search"
        />
        <Select
          :id="statusFilterId"
          v-model="draft.status"
          size="sm"
          class="w-[124px]"
          :aria-label="translate('请求状态')"
          :options="statusFilterOptions"
          :disabled="busy"
          @change="search"
        />
        <Button
          variant="outline"
          size="sm"
          type="button"
          :aria-expanded="showTimeRange"
          @click="showTimeRange = !showTimeRange"
        >
          <CalendarClock class="size-3.5" aria-hidden="true" />
          {{ translate('时间范围') }}
        </Button>
      </template>

      <template #actions>
        <Button
          v-if="hasActiveFilters"
          variant="ghost"
          size="sm"
          :disabled="busy || !canUse"
          type="button"
          @click="clearFilters"
        >
          {{ translate('重置') }}
        </Button>
        <Button
          id="call-logs-refresh"
          variant="outline"
          size="sm"
          :disabled="busy || !canUse"
          type="button"
          @click="resetPage"
        >
          <RefreshCw :class="['size-3.5', busy ? 'animate-spin' : '']" aria-hidden="true" />
          {{ translate('刷新') }}
        </Button>
      </template>
    </DataToolbar>

    <form
      v-if="showTimeRange"
      class="flex flex-wrap items-end gap-3 rounded-lg border border-border bg-card p-3"
      @submit.prevent="search"
    >
      <FormField class="grid min-w-[200px] gap-1" :id="fromId" :label="translate('开始时间')">
        <Input :id="fromId" v-model="draft.from" size="sm" type="datetime-local" :disabled="busy" />
      </FormField>
      <FormField class="grid min-w-[200px] gap-1" :id="toId" :label="translate('结束时间')">
        <Input :id="toId" v-model="draft.to" size="sm" type="datetime-local" :disabled="busy" />
      </FormField>
      <Button size="sm" :disabled="busy || !canUse" type="submit">
        {{ translate('应用时间') }}
      </Button>
    </form>

    <Alert v-if="filterError || error" tone="error" class="my-0">{{ filterError || error }}</Alert>

    <div class="data-table-frame">
      <table v-if="items.length" class="data-table">
        <thead>
          <tr>
            <th class="w-[16%]">{{ translate('时间') }}</th>
            <th class="w-[16%]">{{ translate('业务功能') }}</th>
            <th class="w-[24%]">{{ translate('模型与服务商') }}</th>
            <th class="w-[12%]">{{ translate('状态') }}</th>
            <th class="w-[10%] text-right">{{ translate('耗时') }}</th>
            <th class="w-[14%]">{{ translate('Token / 用量') }}</th>
            <th class="w-[84px] text-right">{{ translate('详情') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="call in items" :key="call.id" :data-selected="isOpened(call) || undefined">
            <td class="whitespace-nowrap font-mono text-[12px] text-muted-foreground tabular-nums">
              {{ formatDateTime(call.createdAt) }}
            </td>
            <td class="max-w-0">
              <div class="flex items-center gap-1.5 min-w-0">
                <span class="truncate font-medium text-foreground">
                  {{
                    call.featureKey
                      ? featureNames[call.featureKey]
                      : call.purpose === 'discovery'
                        ? translate('远端目录')
                        : purposeNames[call.purpose]
                  }}
                </span>
              </div>
            </td>
            <td class="max-w-0">
              <div class="flex items-center gap-1.5 min-w-0">
                <span class="truncate font-medium text-foreground">
                  {{ call.modelName ?? translate('模型目录') }}
                </span>
                <span class="truncate text-[12px] text-muted-foreground">
                  · {{ call.providerName }}
                </span>
              </div>
            </td>
            <td class="whitespace-nowrap">
              <Badge :tone="callStatusTones[call.status]">{{ statusNames[call.status] }}</Badge>
            </td>
            <td
              class="whitespace-nowrap text-right font-mono text-[12px] text-muted-foreground tabular-nums"
            >
              {{ call.latencyMs === null ? '—' : `${call.latencyMs} ms` }}
            </td>
            <td class="max-w-0">
              <span
                class="block truncate text-[12px] text-muted-foreground tabular-nums"
                :title="usageText(call)"
              >
                {{ usageText(call) }}
              </span>
            </td>
            <td class="whitespace-nowrap text-right">
              <Button
                variant="ghost"
                size="sm"
                class="h-7 px-2 text-[12px]"
                type="button"
                @click="open(call, $event)"
              >
                {{ translate('详情') }}
              </Button>
            </td>
          </tr>
        </tbody>
      </table>
      <EmptyState v-else :title="emptyText" role="status" class="border-0 py-10" />
    </div>

    <CursorPager
      id="aicalllogs-page-size"
      :page="pageIndex + 1"
      :count="items.length"
      :total="total"
      :size="limit"
      :has-next="!!nextCursor"
      :disabled="busy"
      @size="resize"
      @first="first"
      @previous="previous"
      @next="next"
    />

    <AiCallDetail
      v-if="opened"
      :key="opened.id"
      :call-id="opened.id"
      :invocation-id="opened.invocationId"
      :workspace-id="workspaceId"
      @close="close"
    />
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, shallowRef, useId, watch } from 'vue'
import { CalendarClock, RefreshCw, Search } from '@lucide/vue'
import type { AiCallLog, AiCallLogList } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import FormField from '@/components/ui/FormField.vue'
import Input from '@/components/ui/Input.vue'
import Select from '@/components/ui/Select.vue'
import { api } from '../shared/api'
import { useCursorList } from '../shared/cursor-list'
import { formatDateTime } from '../shared/format'
import BentoMetricCard from '../ui/BentoMetricCard.vue'
import CursorPager from '../ui/CursorPager.vue'
import DataToolbar from '../ui/DataToolbar.vue'
import { useAiAccess } from './ai-access'
import { callStatusTones, featureNames, purposeNames, statusNames, usageText } from './ai-call-view'
import AiCallDetail from './AiCallDetail.vue'
import { translate } from './messages'

const props = defineProps<{ workspaceId: string | null; actions: string[] }>()
const emit = defineEmits<{ loading: [boolean]; editing: [boolean] }>()
const { canUse } = useAiAccess(() => props.actions)

const emptyDraft = () => ({ query: '', featureKey: '', status: '', from: '', to: '' })
const draft = reactive(emptyDraft())
const queryFilterId = useId()
const featureKeyId = useId()
const statusFilterId = useId()
const fromId = useId()
const toId = useId()
const showTimeRange = ref(false)
const filters = ref<Record<string, string>>({})
const filterError = ref('')

const hasActiveFilters = computed(() => Object.keys(filters.value).length > 0)

const featureFilterOptions = computed(() => [
  { label: translate('全部业务功能'), value: '' },
  ...Object.entries(featureNames).map(([value, label]) => ({ label, value })),
])
const statusFilterOptions = computed(() => [
  { label: translate('全部状态'), value: '' },
  ...Object.entries(statusNames).map(([value, label]) => ({ label, value })),
])

const {
  items,
  busy,
  error,
  limit,
  nextCursor,
  pageIndex,
  total,
  load,
  resetPage,
  first,
  previous,
  next,
} = useCursorList<AiCallLog>({
  canRead: () => canUse.value,
  get failureText() {
    return translate('调用记录读取失败')
  },
  async read(cursor, size) {
    const params = new URLSearchParams({ ...filters.value, limit: String(size) })
    if (cursor) params.set('cursor', cursor)
    return (
      await api.request<AiCallLogList>(`/ai/call-logs?${params}`, {
        schema: 'AiCallLogList',
        ...(props.workspaceId ? { workspaceId: props.workspaceId } : {}),
      })
    ).data
  },
})

const succeededCount = computed(
  () => items.value.filter((item) => item.status === 'succeeded').length
)
const successRateLabel = computed(() =>
  items.value.length ? `${Math.round((succeededCount.value / items.value.length) * 100)}%` : '—'
)
const avgLatencyLabel = computed(() => {
  const valid = items.value.filter((item) => item.latencyMs !== null)
  if (!valid.length) return '—'
  const sum = valid.reduce((acc, item) => acc + (item.latencyMs ?? 0), 0)
  return `${Math.round(sum / valid.length)} ms`
})
const issueOrPendingCount = computed(
  () => items.value.filter((item) => item.status !== 'succeeded').length
)

const emptyText = computed(() =>
  !canUse.value
    ? translate('当前范围没有读取调用记录的权限。')
    : busy.value
      ? translate('正在读取调用记录…')
      : error.value
        ? translate('调用记录读取失败，请重试。')
        : Object.keys(filters.value).length
          ? translate('当前筛选条件下没有调用记录。')
          : translate('当前空间暂无调用记录。')
)

function resize(value: number) {
  limit.value = value
  resetPage()
}
function clearFilters() {
  Object.assign(draft, emptyDraft())
  filters.value = {}
  filterError.value = ''
  showTimeRange.value = false
  resetPage()
}
function search() {
  if (draft.from && draft.to && draft.from > draft.to) {
    filterError.value = translate('开始时间不得晚于结束时间。')
    return
  }
  filterError.value = ''
  filters.value = Object.fromEntries(
    Object.entries(draft)
      .map(([key, value]) => [key, value.trim()])
      .filter(([, value]) => value)
      .map(([key, value]) => [
        key,
        key === 'from' || key === 'to' ? new Date(value).toISOString() : value,
      ])
  )
  resetPage()
}

const opened = shallowRef<AiCallLog | null>(null)
let trigger: HTMLElement | null = null
const isOpened = (call: AiCallLog) => call.id === opened.value?.id
function open(call: AiCallLog, event: Event) {
  trigger = event.currentTarget as HTMLElement
  opened.value = call
  emit('editing', true)
}
async function close() {
  opened.value = null
  emit('editing', false)
  await nextTick()
  if (trigger?.isConnected) trigger.focus()
  else document.getElementById('call-logs-refresh')?.focus()
}
watch(busy, (value) => emit('loading', value))
watch([() => props.workspaceId, canUse], ([workspaceId, allowed], [before]) => {
  if (workspaceId !== before) {
    Object.assign(draft, emptyDraft())
    filters.value = {}
    filterError.value = ''
    items.value = []
    nextCursor.value = null
  }
  if (!allowed && opened.value) void close()
  resetPage()
})
onMounted(load)
</script>
