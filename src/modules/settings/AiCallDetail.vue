<template>
  <AiResourceDrawer
    class="call-detail"
    title-id="call-detail-title"
    title="调用详情"
    close-label="关闭调用详情"
    :busy="busy"
    :error="error"
    @close="emit('close')"
  >
    <p v-if="busy" role="status">正在核对当前调用链…</p>
    <ElButton :disabled="busy" native-type="button" @click="read">刷新调用链</ElButton>
    <template v-if="call && chain">
      <p class="muted">{{ call.providerName }} · {{ purposeNames[call.purpose] }}</p>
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
          <dd>{{ formatDateTime(chain.deadlineAt) }}</dd>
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
            :class="{ selected: request.id === callId }"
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
  </AiResourceDrawer>
</template>
<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { ElButton } from 'element-plus'
import type { AiCallLog, AiInvocation } from '@aippt/protocol/types'
import { api, isAccessDenied } from '../shared/api'
import { formatDateTime } from '../shared/format'
import SurfaceCard from '../ui/SurfaceCard.vue'
import {
  capacityLeaseText,
  chainNames,
  dispositionNames,
  physicalNames,
  purposeNames,
  statusNames,
  stopNames,
  usageText,
} from './ai-call-view'
import AiResourceDrawer from './AiResourceDrawer.vue'

/**
 * 一次调用的详情：这条请求记录和它所在的整条调用链。只读，读取途中也可以关闭。
 * 调用方按记录给它不同的 key，一个实例只对应一条记录。
 */
const props = defineProps<{
  callId: string
  /** 列表行已经带着调用身份时传进来：调用链和记录一起读，不用等记录先返回。 */
  invocationId?: string
  workspaceId: string | null
}>()
const emit = defineEmits<{ close: [] }>()

const call = shallowRef<AiCallLog | null>(null),
  chain = shallowRef<AiInvocation | null>(null),
  busy = ref(false),
  error = ref('')
let disposed = false
const scope = () => (props.workspaceId ? { workspaceId: props.workspaceId } : {})
const readChain = (invocationId: string) =>
  api.request<AiInvocation>(`/ai/invocations/${invocationId}`, {
    schema: 'AiInvocation',
    ...scope(),
  })
async function read() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const known = call.value?.invocationId ?? props.invocationId
    const early = known ? readChain(known) : null
    // 提前发出的请求如果先失败，由下面的 await 统一处理；这里先接住，避免出现未处理的拒绝。
    early?.catch(() => undefined)
    const record = (
      await api.request<AiCallLog>(`/ai/call-logs/${props.callId}`, {
        schema: 'AiCallLog',
        ...scope(),
      })
    ).data
    const invocation = (
      await (early && record.invocationId === known ? early : readChain(record.invocationId))
    ).data
    if (disposed) return
    // 刷新时保留已读内容，读到新的再整体替换；记录和调用链不会一新一旧。
    call.value = record
    chain.value = invocation
  } catch (failure) {
    if (!disposed) {
      // 读取资格被收回后旧内容不再可信：清空详情，原因保留在顶部；其它失败继续显示上次结果。
      if (isAccessDenied(failure)) {
        call.value = null
        chain.value = null
      }
      error.value = failure instanceof Error ? failure.message : '调用链读取失败'
    }
  } finally {
    busy.value = false
  }
}
onMounted(read)
onBeforeUnmount(() => {
  disposed = true
})
</script>
<style scoped>
.call-detail dt {
  color: #52647d;
}
.call-detail dd {
  margin: 0;
  overflow-wrap: anywhere;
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
.request-card.selected {
  border-color: #8fa9e7;
  background: #f9fbff;
}
.request-card h4 {
  font-size: 17px;
  margin: 0 0 10px;
}
.request-card dl {
  display: grid;
  grid-template-columns: 150px 1fr;
  gap: 12px;
  margin: 20px 0;
}
</style>
