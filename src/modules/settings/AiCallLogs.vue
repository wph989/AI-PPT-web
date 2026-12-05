<template>
  <section class="space-y-4" aria-labelledby="call-logs-title" :aria-busy="busy">
    <header class="flex flex-wrap items-start justify-between gap-4">
      <div class="space-y-1">
        <h2 id="call-logs-title" class="text-base font-semibold tracking-tight text-foreground">
          {{ translate('调用记录') }}
        </h2>
        <p class="text-[13px] text-muted-foreground">
          {{
            translate(
              '查看实际请求、调用链与脱敏错误。未知用量保留为空，查询不会重新发起模型请求。'
            )
          }}
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <Button
          variant="ghost"
          size="sm"
          :disabled="busy || !canUse"
          type="button"
          @click="clearFilters"
        >
          {{ translate('重置筛选') }}
        </Button>
        <Button
          id="call-logs-refresh"
          variant="outline"
          size="sm"
          :disabled="busy || !canUse"
          type="button"
          @click="resetPage"
        >
          {{ translate('刷新记录') }}
        </Button>
      </div>
    </header>

    <form
      class="grid items-end gap-3 rounded-xl border border-border bg-card p-3.5 md:grid-cols-3 lg:grid-cols-[repeat(5,minmax(0,1fr))_auto]"
      @submit.prevent="search"
    >
      <FormField class="grid min-w-0 gap-1.5" :id="featureKeyId" :label="translate('业务功能')">
        <Select
          :id="featureKeyId"
          v-model="draft.featureKey"
          size="sm"
          class="w-full"
          :options="featureFilterOptions"
          :placeholder="translate('全部功能及目录')"
          :disabled="busy"
        />
      </FormField>
      <FormField
        class="grid min-w-0 gap-1.5"
        :id="modelFilterId"
        :label="translate('模型 ID（可选）')"
      >
        <Input
          :id="modelFilterId"
          v-model="draft.modelId"
          size="sm"
          maxlength="36"
          pattern="[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
          :placeholder="translate('输入确切模型 ID')"
          :disabled="busy"
        />
      </FormField>
      <FormField class="grid min-w-0 gap-1.5" :id="statusFilterId" :label="translate('请求状态')">
        <Select
          :id="statusFilterId"
          v-model="draft.status"
          size="sm"
          class="w-full"
          :options="statusFilterOptions"
          :placeholder="translate('全部状态')"
          :disabled="busy"
        />
      </FormField>
      <FormField class="grid min-w-0 gap-1.5" :id="fromId" :label="translate('开始时间')">
        <Input :id="fromId" v-model="draft.from" size="sm" type="datetime-local" :disabled="busy" />
      </FormField>
      <FormField class="grid min-w-0 gap-1.5" :id="toId" :label="translate('结束时间')">
        <Input :id="toId" v-model="draft.to" size="sm" type="datetime-local" :disabled="busy" />
      </FormField>
      <Button size="sm" :disabled="busy || !canUse" type="submit">{{ translate('查询') }}</Button>
    </form>

    <Alert v-if="filterError || error" tone="error" class="my-0">{{ filterError || error }}</Alert>

    <Card class="overflow-hidden">
      <Table v-if="items.length" class="rounded-none border-0">
        <TableHeader>
          <TableRow>
            <TableHead class="min-w-[180px]">{{ translate('时间 / 功能') }}</TableHead>
            <TableHead class="min-w-[180px]">{{ translate('供应商与模型快照') }}</TableHead>
            <TableHead class="min-w-[140px]">{{ translate('请求顺序') }}</TableHead>
            <TableHead class="min-w-[170px]">{{ translate('状态 / 耗时') }}</TableHead>
            <TableHead class="min-w-[160px]">{{ translate('适用用量与费用') }}</TableHead>
            <TableHead class="min-w-[110px]">{{ translate('详情') }}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow
            v-for="call in items"
            :key="call.id"
            :data-selected="isOpened(call) || undefined"
          >
            <TableCell class="space-y-1">
              <span class="block text-xs text-muted-foreground whitespace-nowrap">
                {{ formatDateTime(call.createdAt) }}
              </span>
              <strong class="block font-semibold text-foreground">
                {{
                  call.featureKey
                    ? featureNames[call.featureKey]
                    : call.purpose === 'discovery'
                      ? translate('远端目录')
                      : translate('未绑定功能')
                }}
              </strong>
              <span class="block text-xs text-muted-foreground">{{
                purposeNames[call.purpose]
              }}</span>
            </TableCell>
            <TableCell class="space-y-1">
              <strong class="block font-semibold text-foreground">
                {{ call.modelName ?? translate('供应商目录') }}
              </strong>
              <span class="block text-xs text-muted-foreground">{{ call.providerName }}</span>
              <span class="model-key block font-mono text-xs text-muted-foreground break-all">
                {{ call.modelKey ?? translate('不涉及模型') }}
              </span>
            </TableCell>
            <TableCell class="space-y-1 tabular-nums">
              <span class="block text-sm text-foreground"
                >{{ translate('总请求 #') }}{{ call.requestOrdinal }}</span
              >
              <span class="block text-xs text-muted-foreground">
                {{
                  call.candidateOrdinal === null
                    ? translate('非业务候选')
                    : translate('候选 #{value1}', { value1: call.candidateOrdinal })
                }}
                {{ translate('· 第') }} {{ call.retryOrdinal + 1 }} {{ translate('次') }}
              </span>
            </TableCell>
            <TableCell class="space-y-1">
              <div>
                <Badge :tone="callStatusTones[call.status]">{{ statusNames[call.status] }}</Badge>
              </div>
              <span class="block text-xs text-muted-foreground">
                {{ physicalNames[call.physicalState] }} ·
                {{ dispositionNames[call.resultDisposition] }}
              </span>
              <span
                v-if="call.capacityReleaseAt"
                :class="[
                  'block text-xs break-words',
                  capacityReleased(call) ? 'text-[var(--status-warning-fg)]' : 'text-primary',
                ]"
              >
                {{ capacityLeaseText(call) }}
              </span>
              <span class="block text-xs text-muted-foreground tabular-nums">
                {{ call.latencyMs === null ? translate('耗时尚未确认') : `${call.latencyMs} ms` }}
              </span>
            </TableCell>
            <TableCell class="space-y-1">
              <span class="block text-sm text-foreground">{{ usageText(call) }}</span>
              <span v-if="call.usage.estimated" class="block text-xs text-muted-foreground">
                {{ translate('供应商用量含估算') }}
              </span>
            </TableCell>
            <TableCell class="whitespace-nowrap">
              <Button variant="outline" size="sm" type="button" @click="open(call, $event)">
                {{ translate('查看调用链') }}
              </Button>
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
      <EmptyState v-if="!items.length" :title="emptyText" role="status" />
    </Card>

    <CursorPager
      id="aicalllogs-page-size"
      :page="pageIndex + 1"
      :count="items.length"
      :size="limit"
      :has-next="!!nextCursor"
      :disabled="busy"
      @size="resize"
      @previous="previous"
      @next="next"
    />

    <p
      class="rounded-xl border border-border bg-secondary px-4 py-2.5 text-xs leading-relaxed text-muted-foreground"
    >
      {{
        translate(
          '未知或不适用用量不显示为零，估算费用不等于最终账单。请求成功与结果是否被采用分别显示；此处不提供提示词、私有资料或完整响应正文。'
        )
      }}
    </p>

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
import FormField from '@/components/ui/FormField.vue'
import { translate } from './messages'

import { computed, nextTick, onMounted, reactive, ref, shallowRef, useId, watch } from 'vue'
import type { AiCallLog, AiCallLogList } from '@aippt/protocol/types'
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
import { api } from '../shared/api'
import { useCursorList } from '../shared/cursor-list'
import { formatDateTime } from '../shared/format'
import CursorPager from '../ui/CursorPager.vue'
import { useAiAccess } from './ai-access'
import {
  callStatusTones,
  capacityLeaseText,
  capacityReleased,
  dispositionNames,
  featureNames,
  physicalNames,
  purposeNames,
  statusNames,
  usageText,
} from './ai-call-view'
import AiCallDetail from './AiCallDetail.vue'

const props = defineProps<{ workspaceId: string | null; actions: string[] }>()
const emit = defineEmits<{ loading: [boolean]; editing: [boolean] }>()
// 调用记录只对有使用权限的人开放；只有管理权限读不到。
const { canUse } = useAiAccess(() => props.actions)

const emptyDraft = () => ({ featureKey: '', modelId: '', status: '', from: '', to: '' })
const draft = reactive(emptyDraft()),
  featureKeyId = useId(),
  modelFilterId = useId(),
  statusFilterId = useId(),
  fromId = useId(),
  toId = useId(),
  // 已经提交的筛选条件；表单里改了还没查询的不算。
  filters = ref<Record<string, string>>({}),
  // 筛选条件填错不是读取失败，单独说明。
  filterError = ref('')
const featureFilterOptions = computed(() => [
  {
    get label() {
      return translate('全部功能及目录')
    },
    value: '',
  },
  ...Object.entries(featureNames).map(([value, label]) => ({ label, value })),
])
const statusFilterOptions = computed(() => [
  {
    get label() {
      return translate('全部状态')
    },
    value: '',
  },
  ...Object.entries(statusNames).map(([value, label]) => ({ label, value })),
])
const { items, busy, error, limit, nextCursor, pageIndex, load, resetPage, previous, next } =
  useCursorList<AiCallLog>({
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
// 无权限、读取中、失败、筛选无结果、确实为空分别说明。
const emptyText = computed(() =>
  !canUse.value
    ? translate('当前范围没有读取调用记录的权限。')
    : busy.value
      ? translate('正在读取调用记录…')
      : error.value
        ? translate('调用记录读取失败，请重试。')
        : Object.keys(filters.value).length
          ? translate('当前条件没有调用记录。')
          : translate('当前范围暂无调用记录。拉取模型后可在这里查看实际请求。')
)

function resize(value: number) {
  limit.value = value
  resetPage()
}
function clearFilters() {
  Object.assign(draft, emptyDraft())
  filters.value = {}
  filterError.value = ''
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
      .filter(([, value]) => value)
      .map(([key, value]) => [
        key,
        // 表单里是本地时间，接口按带时区的时刻筛选。
        key === 'from' || key === 'to' ? new Date(value).toISOString() : value,
      ])
  )
  resetPage()
}

/** 正在看详情的那条记录。 */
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
  // 列表在此期间重读过，原来那一行的按钮可能已经不在了。
  if (trigger?.isConnected) trigger.focus()
  else document.getElementById('call-logs-refresh')?.focus()
}
watch(busy, (value) => emit('loading', value))
watch([() => props.workspaceId, canUse], ([workspaceId, allowed], [before]) => {
  if (workspaceId !== before) {
    Object.assign(draft, emptyDraft())
    filters.value = {}
    filterError.value = ''
    // 上一个范围的记录不留到新范围的读取期间。
    items.value = []
    nextCursor.value = null
  }
  if (!allowed && opened.value) void close()
  // 换了范围，或读取权限有变化（重新核对后恢复、被撤销）都从第一页重读；没有权限时这一步只清空。
  resetPage()
})
onMounted(load)
</script>
