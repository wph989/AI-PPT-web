<template>
  <section class="ai-catalog" aria-labelledby="call-logs-title" :aria-busy="busy">
    <header class="design-heading">
      <div>
        <h2 id="call-logs-title">调用记录</h2>
        <p class="muted">
          查看实际请求、调用链与脱敏错误。未知用量保留为空，查询不会重新发起模型请求。
        </p>
      </div>
      <div class="page-actions">
        <ElButton
          class="text-button"
          :disabled="busy || !canUse"
          native-type="button"
          link
          @click="clearFilters"
        >
          重置筛选</ElButton
        ><ElButton
          id="call-logs-refresh"
          :disabled="busy || !canUse"
          native-type="button"
          @click="resetPage"
        >
          刷新记录
        </ElButton>
      </div>
    </header>
    <form class="call-filters" @submit.prevent="search">
      <label
        >业务功能<select v-model="draft.featureKey" :disabled="busy">
          <option value="">全部功能及目录</option>
          <option v-for="(name, key) in featureNames" :key="key" :value="key">{{ name }}</option>
        </select></label
      >
      <label
        >模型 ID（可选）<input
          v-model="draft.modelId"
          maxlength="36"
          pattern="[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
          placeholder="输入确切模型 ID"
          :disabled="busy"
      /></label>
      <label
        >请求状态<select v-model="draft.status" :disabled="busy">
          <option value="">全部状态</option>
          <option v-for="(name, key) in statusNames" :key="key" :value="key">{{ name }}</option>
        </select></label
      >
      <label>开始时间<input v-model="draft.from" type="datetime-local" :disabled="busy" /></label>
      <label>结束时间<input v-model="draft.to" type="datetime-local" :disabled="busy" /></label>
      <ElButton :disabled="busy || !canUse" native-type="submit">查询</ElButton>
    </form>
    <p v-if="filterError || error" class="error" role="alert">{{ filterError || error }}</p>
    <SurfaceCard as="div" variant="resource" class="ai-table-panel">
      <ResourceTable class="design-table" :data="items" hide-empty :selected="isOpened">
        <CallColumn label="时间 / 功能" min-width="200">
          <template #default="{ row: call }">
            {{ formatDateTime(call.createdAt) }}
            <strong class="call-feature">{{
              call.featureKey
                ? featureNames[call.featureKey]
                : call.purpose === 'discovery'
                  ? '远端目录'
                  : '未绑定功能'
            }}</strong><small>{{ purposeNames[call.purpose] }}</small>
          </template>
        </CallColumn>
        <CallColumn label="供应商与模型快照" min-width="160">
          <template #default="{ row: call }">
            <strong>{{ call.modelName ?? '供应商目录' }}</strong><small>{{
              call.providerName
            }}</small
            ><small class="model-key">{{ call.modelKey ?? '不涉及模型' }}</small>
          </template>
        </CallColumn>
        <CallColumn label="请求顺序" min-width="160">
          <template #default="{ row: call }">
            总请求 #{{ call.requestOrdinal
            }}<small
              >{{
                call.candidateOrdinal === null ? '非业务候选' : `候选 #${call.candidateOrdinal}`
              }}
              · 第 {{ call.retryOrdinal + 1 }} 次</small
            >
          </template>
        </CallColumn>
        <CallColumn label="状态 / 耗时" min-width="160">
          <template #default="{ row: call }">
            <span
              class="design-pill"
              :class="{ failed: ['failed', 'unknown', 'canceled'].includes(call.status) }"
              >{{ statusNames[call.status] }}</span><small>{{
              physicalNames[call.physicalState]
            }}</small
            ><small>{{ dispositionNames[call.resultDisposition] }}</small>
            <small
              v-if="call.capacityReleaseAt"
              class="capacity-lease"
              :class="{ released: capacityReleased(call) }"
              >{{ capacityLeaseText(call) }}</small
            >
            <small>{{ call.latencyMs === null ? '耗时尚未确认' : `${call.latencyMs} ms` }}</small>
          </template>
        </CallColumn>
        <CallColumn label="适用用量与费用" min-width="160">
          <template #default="{ row: call }">
            {{ usageText(call) }}<small v-if="call.usage.estimated">供应商用量含估算</small>
          </template>
        </CallColumn>
        <CallColumn label="详情" min-width="240">
          <template #default="{ row: call }">
            <ElButton class="text-button" native-type="button" link @click="open(call, $event)">
              查看调用链
            </ElButton>
          </template>
        </CallColumn>
      </ResourceTable>
      <div v-if="!items.length" class="design-empty" role="status">{{ emptyText }}</div>
    </SurfaceCard>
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
    <p class="design-notice">
      未知或不适用用量不显示为零，估算费用不等于最终账单。请求成功与结果是否被采用分别显示；此处不提供提示词、私有资料或完整响应正文。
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
import { computed, nextTick, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import { ElButton, ElTableColumn } from 'element-plus'
import type { AiCallLog, AiCallLogList } from '@aippt/protocol/types'
import { api } from '../shared/api'
import { useCursorList } from '../shared/cursor-list'
import { formatDateTime } from '../shared/format'
import CursorPager from '../ui/CursorPager.vue'
import ResourceTable from '../ui/ResourceTable.vue'
import SurfaceCard from '../ui/SurfaceCard.vue'
import { useAiAccess } from './ai-access'
import {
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
  // 已经提交的筛选条件；表单里改了还没查询的不算。
  filters = ref<Record<string, string>>({}),
  // 筛选条件填错不是读取失败，单独说明。
  filterError = ref('')
const { items, busy, error, limit, nextCursor, pageIndex, load, resetPage, previous, next } =
  useCursorList<AiCallLog>({
    canRead: () => canUse.value,
    failureText: '调用记录读取失败',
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
    ? '当前范围没有读取调用记录的权限。'
    : busy.value
      ? '正在读取调用记录…'
      : error.value
        ? '调用记录读取失败，请重试。'
        : Object.keys(filters.value).length
          ? '当前条件没有调用记录。'
          : '当前范围暂无调用记录。拉取模型后可在这里查看实际请求。'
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
    filterError.value = '开始时间不得晚于结束时间。'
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
// 列组件独立于表格推导类型，显式绑定行类型才能保留单元格的严格检查。
const CallColumn = ElTableColumn<AiCallLog>
</script>
<style scoped>
.call-filters {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr)) auto;
  align-items: end;
  gap: 12px;
  margin: 20px 0;
}
.call-filters label {
  display: grid;
  gap: 7px;
  min-width: 0;
}
.call-filters input,
.call-filters select {
  min-width: 0;
  width: 100%;
}
.call-feature {
  /* 功能名单独一行，不跟在时间后面被折成两截。 */
  display: block;
}
.capacity-lease {
  color: #3157d5;
  overflow-wrap: anywhere;
}
.capacity-lease.released {
  color: #8a5a00;
}
</style>
