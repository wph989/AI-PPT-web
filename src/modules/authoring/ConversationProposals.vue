<template>
  <section class="space-y-3 pt-2" aria-labelledby="proposal-title">
    <header class="flex items-start justify-between gap-3">
      <div>
        <h3 id="proposal-title" class="text-sm font-semibold text-foreground">文稿修改提案</h3>
        <p class="mt-0.5 text-xs text-muted-foreground">
          局部内容修改会自动应用；涉及删页、重排或换模板的操作可在此一键确认应用。
        </p>
      </div>
      <Button variant="outline" size="sm" :disabled="loading" @click="emit('refresh')"
        >刷新提案</Button
      >
    </header>

    <Card
      v-for="proposal in proposals"
      :key="proposal.id"
      class="proposal-card p-4 space-y-3 bg-card"
    >
      <div class="flex items-start justify-between gap-3">
        <strong class="text-sm font-semibold text-foreground">{{ proposal.summary }}</strong>
        <Badge :tone="proposalStatusTone(proposal.status)">
          {{ proposalStatusNames[proposal.status] }}
        </Badge>
      </div>
      <p class="text-xs text-muted-foreground">
        {{
          proposal.status === 'applied'
            ? '已应用到当前文稿。'
            : proposal.impact === 'high'
              ? '结构或模板修改，可一键确认应用。'
              : '局部修改（非破坏性操作）。'
        }}
      </p>

      <Accordion class="bg-secondary">
        <AccordionItem
          value="patches"
          :title="`查看修改范围与内容（${proposal.patches.length} 项）`"
        >
          <div class="space-y-2">
            <p class="text-xs text-muted-foreground">
              目标：{{
                proposal.target.scope === 'deck'
                  ? '整份文稿'
                  : proposal.target.scope === 'page'
                    ? '指定页面'
                    : '指定对象'
              }}
            </p>
            <pre
              class="max-h-64 overflow-y-auto rounded-lg bg-card border border-border p-3 font-mono text-xs whitespace-pre-wrap break-words"
              >{{ patchTexts.get(proposal.id) }}</pre>
          </div>
        </AccordionItem>
      </Accordion>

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
        class="flex flex-wrap items-center gap-2 pt-1"
      >
        <Button
          size="sm"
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
        </Button>
        <Button
          variant="outline"
          size="sm"
          :disabled="!!busyId || !canApply || !!pendingMessageId"
          :title="busyId || !canApply || pendingMessageId ? sharedReason() : undefined"
          @click="emit('dismiss', proposal)"
        >
          放弃提案
        </Button>
      </div>
    </Card>
  </section>
</template>
<script setup lang="ts">
import { computed, defineAsyncComponent } from 'vue'
import type { Proposal } from '@aippt/protocol/types'
import Accordion from '@/components/ui/Accordion.vue'
import AccordionItem from '@/components/ui/AccordionItem.vue'
import Badge, { type BadgeTone } from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import { proposalStatusNames } from './use-proposal-application'

const ProposalPreviewPanel = defineAsyncComponent(() => import('./ProposalPreviewPanel.vue'))

type PreviewReceipt = { candidateSha256: string; etag: string } | null

const props = defineProps<{
  proposals: Proposal[]
  loading: boolean
  canApply: boolean
  busyId: string | null
  pendingMessageId: string | null
  previews: Record<string, PreviewReceipt>
}>()
const emit = defineEmits<{
  refresh: []
  apply: [proposal: Proposal]
  dismiss: [proposal: Proposal]
  preview: [proposalId: string, preview: PreviewReceipt]
}>()

const proposalStatusTones: Record<Proposal['status'], BadgeTone> = {
  preparing: 'neutral',
  awaiting_confirmation: 'brand',
  applying: 'brand',
  applied: 'success',
  dismissed: 'neutral',
  stale: 'warning',
  failed: 'danger',
}
const proposalStatusTone = (status: Proposal['status']): BadgeTone =>
  proposalStatusTones[status] ?? 'neutral'

function sharedReason() {
  if (props.busyId) return '正在处理另一项提案，请稍候'
  if (!props.canApply) return '需要文稿编辑权限，并先保存画布上未确认的编辑'
  return props.pendingMessageId ? '请先核对并完成原提案操作' : ''
}
function applyReason(proposal: Proposal) {
  if (props.busyId || !props.canApply) return sharedReason()
  if (props.pendingMessageId)
    return props.pendingMessageId === proposal.messageId ? '' : sharedReason()
  return ''
}
const patchTexts = computed(
  () =>
    new Map(
      props.proposals.map(
        (proposal) => [proposal.id, JSON.stringify(proposal.patches, null, 2)] as const
      )
    )
)
</script>
