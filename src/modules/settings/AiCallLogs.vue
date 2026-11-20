<template>
  <section class="ai-providers ai-call-logs" aria-labelledby="call-logs-title" :aria-busy="busy">
    <header class="design-heading">
      <div>
        <h2 id="call-logs-title">调用记录</h2>
        <p class="muted">
          查看实际请求、调用链与脱敏错误。未知用量保留为空，查询不会重新发起模型请求。
        </p>
      </div>
      <div class="provider-page-actions">
        <ElButton
          class="text-button"
          :disabled="busy || !canRead"
          @click="clearFilters"
          native-type="button"
          link
        >
          重置筛选</ElButton
        ><ElButton :disabled="busy || !canRead" @click="reset" native-type="button"
          >刷新记录</ElButton
        >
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
      <ElButton :disabled="busy || !canRead" native-type="submit">查询</ElButton>
    </form>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <div class="ai-table-panel">
      <ResourceTable class="design-table" :data="items" :row-class-name="uiTableRowClass0"
        ><UiTableColumn0 min-width="200"
          ><template #header>时间 / 功能</template
          ><template #default="{ row: call }">
            {{ formatTime(call.createdAt) }}
            <strong>{{
              call.featureKey
                ? featureNames[call.featureKey]
                : call.purpose === 'discovery'
                  ? '远端目录'
                  : '未绑定功能'
            }}</strong
            ><small>{{ purposeNames[call.purpose] }}</small>
          </template></UiTableColumn0
        ><UiTableColumn0 min-width="160"
          ><template #header>供应商与模型快照</template
          ><template #default="{ row: call }">
            <strong>{{ call.modelName ?? '供应商目录' }}</strong
            ><small>{{ call.providerName }}</small
            ><small class="model-key">{{ call.modelKey ?? '不涉及模型' }}</small>
          </template></UiTableColumn0
        ><UiTableColumn0 min-width="160"
          ><template #header>请求顺序</template
          ><template #default="{ row: call }">
            总请求 #{{ call.requestOrdinal
            }}<small
              >{{
                call.candidateOrdinal === null ? '非业务候选' : `候选 #${call.candidateOrdinal}`
              }}
              · 第 {{ call.retryOrdinal + 1 }} 次</small
            >
          </template></UiTableColumn0
        ><UiTableColumn0 min-width="160"
          ><template #header>状态 / 耗时</template
          ><template #default="{ row: call }">
            <span
              class="design-pill"
              :class="{ failed: ['failed', 'unknown', 'canceled'].includes(call.status) }"
              >{{ statusNames[call.status] }}</span
            ><small>{{ physicalNames[call.physicalState] }}</small
            ><small>{{ dispositionNames[call.resultDisposition] }}</small>
            <small
              v-if="call.capacityReleaseAt"
              class="capacity-lease"
              :class="{ released: capacityReleased(call) }"
              >{{ capacityLeaseText(call) }}</small
            >
            <small>{{ call.latencyMs === null ? '耗时尚未确认' : `${call.latencyMs} ms` }}</small>
          </template></UiTableColumn0
        ><UiTableColumn0 min-width="160"
          ><template #header>适用用量与费用</template
          ><template #default="{ row: call }">
            {{ usageText(call) }}<small v-if="call.usage.estimated">供应商用量含估算</small>
          </template></UiTableColumn0
        ><UiTableColumn0 min-width="240"
          ><template #header>详情</template
          ><template #default="{ row: call }">
            <ElButton
              class="text-button"
              aria-label="查看详情"
              :disabled="detailId !== null"
              @click="open(call.id, $event)"
              native-type="button"
              link
            >
              查看调用链
            </ElButton>
          </template></UiTableColumn0
        ><template #empty><span class="table-empty-placeholder" /></template
      ></ResourceTable>
      <div v-if="!items.length" class="design-empty" role="status">
        {{
          !canRead
            ? '当前范围没有读取调用记录的权限。'
            : busy
              ? '正在读取调用记录…'
              : error
                ? '调用记录读取失败，请重试。'
                : hasFilters
                  ? '当前条件没有调用记录。'
                  : '当前范围暂无调用记录。拉取模型后可在这里查看实际请求。'
        }}
      </div>
      <CursorPager
        id="aicalllogs-page-size"
        :page="pageIndex + 1"
        :count="items.length"
        v-model:size="limit"
        :has-next="!!cursor"
        :disabled="busy"
        @size="reset"
        @previous="previous"
        @next="next"
      />
    </div>
    <p class="design-notice">
      未知或不适用用量不显示为零，估算费用不等于最终账单。请求成功与结果是否被采用分别显示；此处不提供提示词、私有资料或完整响应正文。
    </p>
    <ElDrawer
      :model-value="!!detailId && drawerActive"
      :with-header="false"
      :show-close="false"
      :close-on-click-modal="false"
      :before-close="close"
      :append-to-body="false"
      size="760px"
      @opened="heading?.focus()"
      v-if="detailId"
      ref="dialog"
      class="ai-provider-editor call-detail"
      aria-labelledby="call-detail-title"
      :aria-busy="detailBusy"
      @cancel.prevent="close"
    >
      <header class="editor-topline">
        <h2 id="call-detail-title" ref="heading" tabindex="-1">调用详情</h2>
        <ElButton
          class="provider-dialog-close"
          aria-label="关闭调用详情"
          :disabled="detailBusy"
          @click="close"
          native-type="button"
        >
          <span aria-hidden="true">×</span>
        </ElButton>
      </header>
      <div class="provider-dialog-content">
        <p v-if="detailError" class="error" role="alert">{{ detailError }}</p>
        <p v-if="detailBusy" role="status">正在核对当前调用链…</p>
        <ElButton :disabled="detailBusy" @click="readDetail" native-type="button"
          >刷新调用链</ElButton
        >
        <template v-if="detail && chain">
          <p class="muted">{{ detail.providerName }} · {{ purposeNames[detail.purpose] }}</p>
          <dl class="ai-readonly-grid">
            <div>
              <dt>调用身份</dt>
              <dd>{{ chain.id }}</dd>
            </div>
            <div>
              <dt>调用状态</dt>
              <dd>{{ chainNames[chain.status] }}</dd>
            </div>
            <div>
              <dt>请求计数</dt>
              <dd>
                {{ chain.requestCount }} / {{ chain.maxTotalRequests }}；已请求候选
                {{ chain.candidateCount }} / {{ chain.failoverLimit }}
              </dd>
            </div>
            <div>
              <dt>停止原因</dt>
              <dd>{{ chain.stopReason ? stopNames[chain.stopReason] : '尚未确认结束' }}</dd>
            </div>
            <div>
              <dt>请求截止</dt>
              <dd>{{ formatTime(chain.deadlineAt) }}</dd>
            </div>
            <div>
              <dt>采用模型</dt>
              <dd>{{ chain.selectedModelName ?? '尚未采用模型结果' }}</dd>
            </div>
          </dl>
          <p v-if="chain.status === 'waiting'" class="design-notice">
            请求结果尚未确认，物理工作可能仍在进行。刷新仅查询已有记录，不重发请求。
            本地容量租约到期只释放本机并发槽，不代表供应商已结束或结果成功。
          </p>
          <h3>实际请求链</h3>
          <ol class="call-chain">
            <li v-for="request in chain.requests" :key="request.id">
              <span class="chain-number" aria-hidden="true">{{ request.requestOrdinal }}</span>
              <SurfaceCard
                variant="inline"
                class="request-card"
                :class="{ selected: request.id === detailId }"
              >
                <h4>请求 {{ request.requestOrdinal }} · {{ statusNames[request.status] }}</h4>
                <p>{{ request.providerName }} / {{ request.modelName ?? '目录' }}</p>
                <dl>
                  <dt>实际请求身份</dt>
                  <dd>{{ request.id }}</dd>
                  <dt>供应商请求身份</dt>
                  <dd>{{ request.providerRequestId ?? '未返回' }}</dd>
                  <dt>重试序号</dt>
                  <dd>{{ request.retryOrdinal }}（首次为 0）</dd>
                  <dt>物理状态 / 结果用途</dt>
                  <dd>
                    {{ physicalNames[request.physicalState] }} ·
                    {{ dispositionNames[request.resultDisposition] }}
                  </dd>
                  <template v-if="request.capacityReleaseAt">
                    <dt>本地容量租约</dt>
                    <dd>{{ capacityLeaseText(request) }}</dd>
                  </template>
                  <dt>HTTP 状态 / 耗时</dt>
                  <dd>
                    {{ request.httpStatus ?? '未收到' }} ·
                    {{ request.latencyMs === null ? '尚未确认' : `${request.latencyMs} ms` }}
                  </dd>
                  <dt>实际用量</dt>
                  <dd>{{ usageText(request) }}</dd>
                  <dt>配置 / 凭证修订</dt>
                  <dd>{{ request.providerRevision }} / {{ request.credentialRevision }}</dd>
                  <dt>适配器</dt>
                  <dd>{{ request.adapterVersion }}</dd>
                </dl>
                <p v-if="request.error" class="error">
                  {{ request.error.code }} · {{ request.error.message }}
                </p>
              </SurfaceCard>
            </li>
          </ol>
          <details v-if="chain.skippedCandidates.length">
            <summary>跳过的候选（{{ chain.skippedCandidates.length }}）</summary>
            <ul>
              <li v-for="(candidate, index) in chain.skippedCandidates" :key="index">
                {{ candidate.modelId }} · {{ candidate.reason }}
              </li>
            </ul>
          </details>
        </template>
      </div>
    </ElDrawer>
  </section>
</template>
<script setup lang="ts">
import SurfaceCard from '../ui/SurfaceCard.vue'
import ResourceTable from '../ui/ResourceTable.vue'
import CursorPager from '../ui/CursorPager.vue'
import { ElTableColumn, ElButton, ElDrawer } from 'element-plus'

import { computed, nextTick, onActivated, onDeactivated, onMounted, ref, watch } from 'vue'
import type { AiCallLog, AiCallLogList, AiInvocation, AiFeature } from '@aippt/protocol/types'
import { api } from '../shared/api'
import { formatTime } from './ai-provider-view'
import './ai-providers.css'
const props = defineProps<{ workspaceId: string | null; actions: string[] }>()
const drawerActive = ref(true)
const emit = defineEmits<{ loading: [boolean]; editing: [boolean] }>()
const featureNames: Record<AiFeature['key'], string> = {
  conversation: '创作 Agent',
  outline: '大纲规划',
  slide_generation: '页面生成',
  slide_edit: '页面修改',
  content_review: '内容检查',
  document_understanding: '资料理解',
  embedding: '向量检索',
  rerank: '检索重排',
  image_generation: '图片生成',
}
const statusNames: Record<AiCallLog['status'], string> = {
  prepared: '待发送',
  in_flight: '请求中',
  succeeded: '成功',
  failed: '失败',
  unknown: '结果未知',
  canceled: '已取消',
}
const physicalNames: Record<AiCallLog['physicalState'], string> = {
  not_started: '尚未开始',
  active: '仍在执行',
  unknown: '物理状态未知',
  ended: '已结束',
}
const dispositionNames: Record<AiCallLog['resultDisposition'], string> = {
  pending: '待决定用途',
  used: '已采用',
  discarded: '已丢弃',
  not_applicable: '不涉及正文采用',
}
const purposeNames: Record<AiCallLog['purpose'], string> = {
  execute: '业务执行',
  repair: '质量修复',
  test: '能力测试',
  discovery: '目录读取',
}
const chainNames: Record<AiInvocation['status'], string> = {
  running: '进行中',
  waiting: '等待结果核对',
  succeeded: '成功',
  failed: '失败',
  canceled: '已取消',
  stale: '资格已失效',
}
const stopNames: Record<NonNullable<AiInvocation['stopReason']>, string> = {
  completed: '已完成',
  candidates_exhausted: '候选已耗尽',
  requests_exhausted: '请求次数已耗尽',
  deadline: '超过截止时间',
  budget: '预算不足',
  no_available_model: '没有可用模型',
  unconfigured: '尚未配置',
  canceled: '已取消',
  authorization: '授权已失效',
  source_policy: '来源策略拒绝',
  stale: '输入版本已失效',
  terminal_error: '不可继续的错误',
}
function usageText(call: AiCallLog) {
  const u = call.usage,
    parts: string[] = []
  if (u.promptTokens !== null) parts.push(`输入 ${u.promptTokens} tokens`)
  if (u.completionTokens !== null) parts.push(`输出 ${u.completionTokens} tokens`)
  if (u.imageCount !== null) parts.push(`${u.imageCount} 张图片`)
  if (u.vectorCount !== null) parts.push(`${u.vectorCount} 个向量`)
  if (u.documentCount !== null) parts.push(`${u.documentCount} 份文档`)
  if (u.costAmount !== null && u.currency)
    parts.push(`${u.estimated ? '估算 ' : ''}${u.costAmount} ${u.currency}`)
  return parts.length ? parts.join('；') : '未知或不适用'
}
const capacityReleased = (call: AiCallLog) =>
  Boolean(call.capacityReleaseAt && Date.parse(call.capacityReleaseAt) <= Date.now())
function capacityLeaseText(call: AiCallLog) {
  if (!call.capacityReleaseAt) return ''
  return capacityReleased(call)
    ? `已于 ${formatTime(call.capacityReleaseAt)} 到期；供应商结果仍未知，不能视为成功`
    : `将于 ${formatTime(call.capacityReleaseAt)} 到期；供应商结果仍未知`
}
const canRead = computed(() => props.actions.includes('ai.use'))
const busy = ref(false),
  error = ref(''),
  items = ref<AiCallLog[]>([]),
  limit = ref(10),
  cursor = ref<string | null>(null),
  pageIndex = ref(0),
  cursors = ref<(string | null)[]>([null])
const draft = ref({ featureKey: '', modelId: '', status: '', from: '', to: '' }),
  filters = ref<Record<string, string>>({})
const hasFilters = computed(() => Object.keys(filters.value).length > 0)
const detailId = ref<string | null>(null),
  detailBusy = ref(false),
  detailError = ref(''),
  detail = ref<AiCallLog | null>(null),
  chain = ref<AiInvocation | null>(null),
  heading = ref<HTMLElement>(),
  dialog = ref<InstanceType<typeof ElDrawer>>()
let trigger: HTMLElement | null = null
const workspace = () => (props.workspaceId ? { workspaceId: props.workspaceId } : {})
async function load() {
  if (busy.value) return
  error.value = ''
  if (!canRead.value) {
    items.value = []
    cursor.value = null
    return
  }
  busy.value = true
  try {
    const params = new URLSearchParams({ ...filters.value, limit: String(limit.value) })
    if (cursors.value[pageIndex.value]) params.set('cursor', cursors.value[pageIndex.value]!)
    const result = await api.request<AiCallLogList>(`/ai/call-logs?${params}`, {
      schema: 'AiCallLogList',
      ...workspace(),
    })
    items.value = result.data.items
    cursor.value = result.data.nextCursor
  } catch (value) {
    items.value = []
    cursor.value = null
    error.value = value instanceof Error ? value.message : '调用记录读取失败'
  } finally {
    busy.value = false
  }
}
function reset() {
  pageIndex.value = 0
  cursors.value = [null]
  void load()
}
function clearFilters() {
  draft.value = { featureKey: '', modelId: '', status: '', from: '', to: '' }
  filters.value = {}
  reset()
}
function search() {
  const value = draft.value
  if (value.from && value.to && value.from > value.to) {
    error.value = '开始时间不得晚于结束时间。'
    return
  }
  filters.value = Object.fromEntries(
    Object.entries(value)
      .filter(([, v]) => v)
      .map(([key, v]) => [key, key === 'from' || key === 'to' ? new Date(v).toISOString() : v])
  )
  reset()
}
function previous() {
  pageIndex.value--
  void load()
}
function next() {
  if (cursor.value) {
    cursors.value[++pageIndex.value] = cursor.value
    void load()
  }
}
async function open(id: string, event: Event) {
  trigger = event.currentTarget as HTMLElement
  detailId.value = id
  emit('editing', true)
  await nextTick()
  heading.value?.focus()
  await readDetail()
}
async function readDetail() {
  if (!detailId.value || detailBusy.value) return
  detailBusy.value = true
  detailError.value = ''
  detail.value = null
  chain.value = null
  try {
    const call = (
      await api.request<AiCallLog>(`/ai/call-logs/${detailId.value}`, {
        schema: 'AiCallLog',
        ...workspace(),
      })
    ).data
    const invocation = (
      await api.request<AiInvocation>(`/ai/invocations/${call.invocationId}`, {
        schema: 'AiInvocation',
        ...workspace(),
      })
    ).data
    detail.value = call
    chain.value = invocation
  } catch (value) {
    detailError.value = value instanceof Error ? value.message : '调用链读取失败'
  } finally {
    detailBusy.value = false
  }
}
async function close() {
  if (detailBusy.value) return
  detailId.value = null
  detail.value = null
  chain.value = null
  emit('editing', false)
  await nextTick()
  trigger?.focus()
}
watch(busy, (value) => emit('loading', value))
watch(
  () => props.workspaceId,
  () => {
    items.value = []
    draft.value = { featureKey: '', modelId: '', status: '', from: '', to: '' }
    filters.value = {}
    reset()
  }
)
watch(canRead, (value) => {
  if (!value) {
    items.value = []
    cursor.value = null
    detail.value = null
    chain.value = null
  }
})
onMounted(load)
onDeactivated(() => (drawerActive.value = false))
onActivated(() => (drawerActive.value = true))
const uiTableRows0 = () => items.value
type UiTableRow0 = ReturnType<typeof uiTableRows0>[number]
function uiTableRowClass0({ row: call }: { row: UiTableRow0 }) {
  return detailId.value === call.id ? 'is-selected' : ''
}
// 列组件独立于表格推导类型，显式绑定协议行类型才能保留单元格的严格检查。
const UiTableColumn0 = ElTableColumn<UiTableRow0>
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
.request-card dl {
  display: grid;
  grid-template-columns: 150px 1fr;
  gap: 12px;
  margin: 20px 0;
}
.capacity-lease {
  color: #3157d5;
  overflow-wrap: anywhere;
}
.capacity-lease.released {
  color: #8a5a00;
}
.call-detail dd {
  margin: 0;
  overflow-wrap: anywhere;
}
.call-detail dt {
  color: #52647d;
}
.request-card {
  margin-top: 16px;
}
.request-card h4 {
  font-size: 17px;
  margin: 0 0 10px;
}
.call-detail pre {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.ai-call-logs .design-table th:first-child {
  width: 25%;
}
.ai-call-logs .design-table th:nth-child(2) {
  width: 18%;
}
.ai-call-logs .design-table th:last-child {
  width: 110px;
}
.call-chain {
  list-style: none;
  margin: 24px 0;
  padding: 0;
}
.call-chain > li {
  position: relative;
  margin-left: 12px;
  padding: 0 0 20px 30px;
  border-left: 2px solid #dce4f2;
}
.call-chain > li:last-child {
  border-left-color: transparent;
  padding-bottom: 0;
}
.chain-number {
  position: absolute;
  top: 0;
  left: -14px;
  width: 26px;
  height: 26px;
  border: 1px solid #c9d6f2;
  border-radius: 50%;
  background: #edf2ff;
  color: #3157d5;
  line-height: 24px;
  text-align: center;
  font-family: Consolas, monospace;
}
.call-chain .request-card {
  margin-top: 0;
}
.request-card.selected {
  border-color: #8fa9e7;
  background: #f9fbff;
}
</style>
