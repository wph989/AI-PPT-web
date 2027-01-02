<template>
  <Button
    v-if="prop.status === 'applied'"
    variant="outline"
    size="sm"
    class="mt-2"
    @click="openReview"
    ><Eye class="size-4" aria-hidden="true" />{{
      isEn ? 'Preview current presentation' : '预览当前文稿'
    }}</Button
  >
  <div
    v-else-if="prop.status === 'awaiting_confirmation'"
    class="mt-2 rounded-2xl border border-blue-600/30 bg-card p-3 space-y-2 shadow-2xs text-[12px]"
  >
    <div class="flex items-center justify-between gap-2">
      <span class="min-w-0 font-semibold text-foreground [overflow-wrap:anywhere]">
        {{ prop.summary || (isEn ? 'AI Slide Edit Proposal' : 'AI 修改提案待确认') }}
      </span>
      <CapabilityBadge tone="amber">
        {{
          generating
            ? isEn
              ? 'Apply after generation'
              : '生成结束后可应用'
            : isEn
              ? 'Confirm'
              : '待应用'
        }}
      </CapabilityBadge>
    </div>
    <div class="flex flex-wrap items-center justify-end gap-1.5 pt-0.5">
      <Button size="xs" variant="outline" class="mr-auto" :disabled="!!busyId" @click="openReview"
        ><Eye class="size-3.5" aria-hidden="true" />{{
          isEn ? 'Preview changes' : '预览修改'
        }}</Button
      >
      <Button
        size="xs"
        variant="ghost"
        :disabled="locked || !!pendingId"
        @click="emit('dismiss', prop)"
      >
        {{ isEn ? 'Dismiss' : '放弃' }}
      </Button>
      <Button
        size="xs"
        :disabled="locked || readonly || (!!pendingId && pendingId !== prop.messageId)"
        @click="emit('apply', prop)"
      >
        {{
          busyId === prop.id
            ? isEn
              ? 'Applying…'
              : '应用中…'
            : isEn
              ? 'Apply to Slides'
              : '应用修改到画布'
        }}
      </Button>
    </div>
  </div>
  <ProposalReview
    v-if="trigger"
    :key="[prop.id, prop.revision, workspaceId].join('-')"
    :trigger="trigger"
    :proposal="prop"
    :workspace-id="workspaceId"
    :is-en="isEn"
    :disabled="locked || readonly || !!pendingId"
    @dismiss="trigger = null"
    @apply="confirmReview"
  />
</template>
<script setup lang="ts">
import { shallowRef } from 'vue'
import { Eye } from '@lucide/vue'
import ProposalReview from './ProposalReview.vue'
import type { ReviewedProposal } from '@/modules/authoring/use-proposal-application'
import type { Proposal } from '@aippt/protocol/types'
import CapabilityBadge from '../components/CapabilityBadge.vue'
import Button from '@/components/ui/Button.vue'
const props = defineProps<{
  prop: Proposal
  workspaceId?: string
  isEn: boolean
  generating: boolean
  locked: boolean
  readonly: boolean
  pendingId?: string
  busyId?: string | null
}>()
const emit = defineEmits<{
  dismiss: [proposal: Proposal]
  apply: [proposal: Proposal, review?: ReviewedProposal]
}>()
const trigger = shallowRef<HTMLElement | null>(null)
function openReview(event: MouseEvent) {
  trigger.value = event.currentTarget as HTMLElement
}
function confirmReview(review: ReviewedProposal) {
  trigger.value = null
  emit('apply', props.prop, review)
}
</script>
