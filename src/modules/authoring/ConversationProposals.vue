<template>
  <section class="proposal-panel" aria-labelledby="proposal-title">
    <header class="proposal-header">
      <div>
        <h3 id="proposal-title">待确认提案</h3>
        <p class="muted">提案只会提交受限差异，应用前会再次核对当前文稿基准。</p>
      </div>
      <ElButton :disabled="loading" @click="emit('refresh')">刷新提案</ElButton>
    </header>
    <SurfaceCard
      v-for="proposal in proposals"
      :key="proposal.id"
      variant="row"
      class="proposal-card"
    >
      <div class="proposal-card-header">
        <strong>{{ proposal.summary }}</strong>
        <span :class="['proposal-status', proposal.status]">{{
          proposalStatusNames[proposal.status]
        }}</span>
      </div>
      <p class="muted">
        {{ proposal.impact === 'high' ? '高影响操作，需要确认。' : '低影响操作，仍需确认后写入。' }}
      </p>
      <details>
        <summary>查看修改范围与内容（{{ proposal.patches.length }} 项）</summary>
        <p class="muted">
          目标：{{
            proposal.target.scope === 'deck'
              ? '整份文稿'
              : proposal.target.scope === 'page'
                ? '指定页面'
                : '指定对象'
          }}
          · 基准修订 {{ proposal.basis.contentRevision }}
        </p>
        <pre class="proposal-changes">{{ patchTexts.get(proposal.id) }}</pre>
      </details>
      <!-- 提案修订变化时按 key 重建预览，旧修订的预览摘要不会被带去确认。 -->
      <ProposalPreviewPanel
        v-if="proposal.status === 'awaiting_confirmation'"
        :key="`${proposal.id}:${proposal.revision}`"
        :proposal="proposal"
        :disabled="!canApply || !!busyId || !!pendingMessageId"
        @ready="(preview) => emit('preview', proposal.id, preview)"
      />
      <div
        v-if="
          proposal.status === 'awaiting_confirmation' || pendingMessageId === proposal.messageId
        "
        class="row-actions"
      >
        <ElButton
          type="primary"
          :disabled="!!applyReason(proposal)"
          :title="applyReason(proposal) || undefined"
          @click="emit('apply', proposal)"
        >
          {{
            busyId === proposal.id
              ? '正在应用…'
              : pendingMessageId === proposal.messageId
                ? '核对并完成原操作'
                : '确认应用'
          }}
        </ElButton>
        <ElButton
          :disabled="!!busyId || !canApply || !!pendingMessageId"
          :title="busyId || !canApply || pendingMessageId ? sharedReason() : undefined"
          @click="emit('dismiss', proposal)"
        >
          放弃提案
        </ElButton>
      </div>
    </SurfaceCard>
  </section>
</template>
<script setup lang="ts">
import { computed, defineAsyncComponent } from 'vue'
import { ElButton } from 'element-plus'
import type { Proposal } from '@aippt/protocol/types'
import SurfaceCard from '../ui/SurfaceCard.vue'
import { proposalStatusNames } from './use-proposal-application'

const ProposalPreviewPanel = defineAsyncComponent(() => import('./ProposalPreviewPanel.vue'))

type PreviewReceipt = { candidateSha256: string; etag: string } | null

// 助手提出的修改提案：先看实际页面预览，再确认应用或放弃。应用流程和原操作身份由页面持有。
const props = defineProps<{
  proposals: Proposal[]
  loading: boolean
  /** 当前账号能否写入正文，且画布上没有未确认的编辑。 */
  canApply: boolean
  /** 正在应用或放弃的提案。 */
  busyId: string | null
  /** 应用结果待核对的提案所属消息；核对完成前不能操作其他提案。 */
  pendingMessageId: string | null
  /** 各提案已核对过的预览摘要；没有预览不能确认应用。 */
  previews: Record<string, PreviewReceipt>
}>()
const emit = defineEmits<{
  refresh: []
  apply: [proposal: Proposal]
  dismiss: [proposal: Proposal]
  preview: [proposalId: string, preview: PreviewReceipt]
}>()
/** 所有提案共同的限制：有提案正在处理、没有写入资格，或有原操作待核对。 */
function sharedReason() {
  if (props.busyId) return '正在处理另一项提案，请稍候'
  if (!props.canApply) return '需要文稿编辑权限，并先保存画布上未确认的编辑'
  return props.pendingMessageId ? '请先核对并完成原提案操作' : ''
}
function applyReason(proposal: Proposal) {
  if (props.busyId || !props.canApply) return sharedReason()
  if (props.pendingMessageId)
    return props.pendingMessageId === proposal.messageId ? '' : sharedReason()
  return props.previews[proposal.id] ? '' : '页面预览就绪后才能确认应用'
}
// 补丁原文按数据各算一次，列表重绘时不逐项重算。
const patchTexts = computed(
  () =>
    new Map(
      props.proposals.map(
        (proposal) => [proposal.id, JSON.stringify(proposal.patches, null, 2)] as const
      )
    )
)
</script>
<style scoped>
.proposal-panel {
  margin: 18px 0;
}
.proposal-header,
.proposal-card-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}
.proposal-header h3 {
  margin: 0;
}
.proposal-header p {
  margin: 6px 0 0;
}
.proposal-card {
  margin-top: 12px;
}
.proposal-card p {
  margin: 8px 0;
}
.proposal-status {
  flex: 0 0 auto;
  padding: 3px 8px;
  border-radius: 999px;
  color: #27446f;
  background: #e9effa;
  font-size: 13px;
}
.proposal-status.applied {
  color: #17613a;
  background: #e5f5eb;
}
.proposal-status.dismissed,
.proposal-status.stale,
.proposal-status.failed {
  color: #7d2c2c;
  background: #fbe9e9;
}
.proposal-changes {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 280px;
  overflow-y: auto;
  font-size: 13px;
  padding: 16px;
  background: #f4f7fb;
}
</style>
