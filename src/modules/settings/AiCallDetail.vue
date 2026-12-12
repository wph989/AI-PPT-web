<template>
  <AiResourceDrawer
    title-id="call-detail-title"
    :title="translate('调用详情')"
    :close-label="translate('关闭调用详情')"
    :busy="busy"
    :error="error"
    @close="emit('close')"
  >
    <div class="space-y-4">
      <div class="flex flex-wrap items-center gap-3">
        <Button variant="outline" size="sm" :disabled="busy" type="button" @click="read">
          {{ translate('刷新调用链') }}
        </Button>
        <p v-if="busy" class="text-sm text-muted-foreground" role="status">
          {{ translate('正在核对当前调用链…') }}
        </p>
        <p v-else-if="call && chain" class="text-[13px] text-muted-foreground">
          {{ call.providerName }} · {{ purposeNames[call.purpose] }}
        </p>
      </div>

      <template v-if="call && chain">
        <dl
          class="grid gap-3 rounded-xl border border-border bg-background/70 p-4 sm:grid-cols-2 lg:grid-cols-3 text-sm"
        >
          <div class="space-y-0.5 min-w-0">
            <dt class="text-xs text-muted-foreground">{{ translate('调用身份') }}</dt>
            <dd class="flex items-center gap-1.5 font-mono text-xs break-all text-foreground">
              <span>{{ chain.id }}</span>
              <CopyButton :text="chain.id" :target="translate('调用身份')" />
            </dd>
          </div>
          <div class="space-y-0.5 min-w-0">
            <dt class="text-xs text-muted-foreground">{{ translate('调用状态') }}</dt>
            <dd class="font-medium text-foreground">{{ chainNames[chain.status] }}</dd>
          </div>
          <div class="space-y-0.5 min-w-0">
            <dt class="text-xs text-muted-foreground">{{ translate('请求计数') }}</dt>
            <dd class="text-xs text-foreground tabular-nums">
              {{ chain.requestCount }} / {{ chain.maxTotalRequests }}{{ translate('；已请求候选') }}
              {{ chain.candidateCount }} / {{ chain.failoverLimit }}
            </dd>
          </div>
          <div class="space-y-0.5 min-w-0">
            <dt class="text-xs text-muted-foreground">{{ translate('停止原因') }}</dt>
            <dd class="text-xs text-foreground">
              {{ chain.stopReason ? stopNames[chain.stopReason] : translate('尚未确认结束') }}
            </dd>
          </div>
          <div class="space-y-0.5 min-w-0">
            <dt class="text-xs text-muted-foreground">{{ translate('请求截止') }}</dt>
            <dd class="text-xs text-foreground tabular-nums">
              {{ formatDateTime(chain.deadlineAt) }}
            </dd>
          </div>
          <div class="space-y-0.5 min-w-0">
            <dt class="text-xs text-muted-foreground">{{ translate('采用模型') }}</dt>
            <dd class="text-xs font-medium text-foreground">
              {{ chain.selectedModelName ?? translate('尚未采用模型结果') }}
            </dd>
          </div>
        </dl>

        <Alert v-if="chain.status === 'waiting'" tone="info" class="my-0">
          {{
            translate(
              '请求结果尚未确认，物理工作可能仍在进行。刷新仅查询已有记录，不重发请求。 本地容量租约到期只释放本机并发槽，不代表供应商已结束或结果成功。'
            )
          }}
        </Alert>

        <div class="space-y-3 pt-2">
          <h3 class="text-sm font-semibold text-foreground">{{ translate('实际请求链') }}</h3>
          <ol class="space-y-4 list-none p-0 m-0">
            <li
              v-for="request in chain.requests"
              :key="request.id"
              class="relative ml-3 border-l-2 border-border pl-7 pb-1 last:border-l-transparent last:pb-0"
            >
              <span
                class="absolute top-0 -left-3.5 flex size-6.5 items-center justify-center rounded-full border border-[var(--status-brand-border)] bg-[var(--status-brand-bg)] font-mono text-xs font-semibold text-[var(--status-brand-fg)]"
                aria-hidden="true"
              >
                {{ request.requestOrdinal }}
              </span>
              <Card
                :class="[
                  'p-4 space-y-3',
                  request.id === callId
                    ? 'border-[var(--status-brand-border)] bg-[var(--status-brand-bg)]'
                    : '',
                ]"
              >
                <div class="space-y-0.5">
                  <h4 class="text-sm font-semibold text-foreground">
                    {{ translate('请求') }} {{ request.requestOrdinal }} ·
                    {{ statusNames[request.status] }}
                  </h4>
                  <p class="text-xs text-muted-foreground">
                    {{ request.providerName }} / {{ request.modelName ?? translate('目录') }}
                  </p>
                </div>
                <dl class="grid gap-x-4 gap-y-2 text-xs sm:grid-cols-[136px_minmax(0,1fr)]">
                  <dt class="text-muted-foreground">{{ translate('HTTP 状态 / 耗时') }}</dt>
                  <dd class="text-foreground m-0 tabular-nums">
                    {{ request.httpStatus ?? translate('未收到') }} ·
                    {{
                      request.latencyMs === null ? translate('尚未确认') : `${request.latencyMs} ms`
                    }}
                  </dd>
                  <dt class="text-muted-foreground">{{ translate('实际用量') }}</dt>
                  <dd class="text-foreground m-0">{{ usageText(request) }}</dd>
                </dl>
                <details class="text-supporting text-muted-foreground">
                  <summary class="w-fit cursor-pointer rounded-md">
                    {{ translate('技术详情') }}
                  </summary>
                  <dl class="mt-3 grid gap-x-4 gap-y-2 sm:grid-cols-[136px_minmax(0,1fr)]">
                    <dt class="text-muted-foreground">{{ translate('实际请求身份') }}</dt>
                    <dd class="flex items-center gap-1.5 font-mono break-all text-foreground m-0">
                      <span>{{ request.id }}</span>
                      <CopyButton :text="request.id" :target="translate('实际请求身份')" />
                    </dd>
                    <dt class="text-muted-foreground">{{ translate('供应商请求身份') }}</dt>
                    <dd class="flex items-center gap-1.5 font-mono break-all text-foreground m-0">
                      <span>{{ request.providerRequestId ?? translate('未返回') }}</span>
                      <CopyButton
                        v-if="request.providerRequestId"
                        :text="request.providerRequestId"
                        :target="translate('供应商请求身份')"
                      />
                    </dd>
                    <dt class="text-muted-foreground">{{ translate('重试序号') }}</dt>
                    <dd class="text-foreground m-0">
                      {{ request.retryOrdinal }}{{ translate('（首次为 0）') }}
                    </dd>
                    <dt class="text-muted-foreground">{{ translate('物理状态 / 结果用途') }}</dt>
                    <dd class="text-foreground m-0">
                      {{ physicalNames[request.physicalState] }} ·
                      {{ dispositionNames[request.resultDisposition] }}
                    </dd>
                    <template v-if="request.capacityReleaseAt">
                      <dt class="text-muted-foreground">{{ translate('本地容量租约') }}</dt>
                      <dd class="text-foreground m-0">{{ capacityLeaseText(request) }}</dd>
                    </template>
                    <dt class="text-muted-foreground">{{ translate('配置 / 凭证修订') }}</dt>
                    <dd class="text-foreground m-0 tabular-nums">
                      {{ request.providerRevision }} / {{ request.credentialRevision }}
                    </dd>
                    <dt class="text-muted-foreground">{{ translate('适配器') }}</dt>
                    <dd class="font-mono break-all text-foreground m-0">
                      {{ request.adapterVersion }}
                    </dd>
                  </dl>
                </details>
                <Alert v-if="request.error" tone="error" class="my-0">
                  {{ request.error.code }} · {{ request.error.message }}
                  <template #actions>
                    <CopyButton :text="`${request.error.code} · ${request.error.message}`" />
                  </template>
                </Alert>
              </Card>
            </li>
          </ol>
        </div>

        <Accordion v-if="chain.skippedCandidates.length" type="multiple">
          <AccordionItem
            value="skipped"
            :title="translate('跳过的候选（{value1}）', { value1: chain.skippedCandidates.length })"
          >
            <ul class="list-disc pl-5 space-y-1 text-xs text-muted-foreground">
              <li v-for="(candidate, index) in chain.skippedCandidates" :key="index">
                {{ candidate.modelId }} · {{ candidate.reason }}
              </li>
            </ul>
          </AccordionItem>
        </Accordion>
      </template>
    </div>
  </AiResourceDrawer>
</template>
<script setup lang="ts">
import { translate } from './messages'

import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import type { AiCallLog, AiInvocation } from '@aippt/protocol/types'
import Accordion from '@/components/ui/Accordion.vue'
import AccordionItem from '@/components/ui/AccordionItem.vue'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import CopyButton from '@/components/ui/CopyButton.vue'
import { api, isAccessDenied } from '../shared/api'
import { formatDateTime } from '../shared/format'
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
      error.value = failure instanceof Error ? failure.message : translate('调用链读取失败')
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
