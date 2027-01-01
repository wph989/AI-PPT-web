<template>
  <div
    v-for="prop in items"
    :key="prop.id"
    class="rounded-2xl border border-blue-600/30 bg-card p-3 space-y-2 shadow-2xs text-[12px]"
  >
    <div class="flex items-center justify-between gap-2">
      <span class="font-semibold text-foreground">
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
    <div class="flex items-center justify-end gap-1.5 pt-0.5">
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
</template>
<script setup lang="ts">
import type { Proposal } from '@aippt/protocol/types'
import CapabilityBadge from '../components/CapabilityBadge.vue'
import Button from '@/components/ui/Button.vue'
defineProps<{
  items: Proposal[]
  isEn: boolean
  generating: boolean
  locked: boolean
  readonly: boolean
  pendingId?: string
  busyId?: string | null
}>()
const emit = defineEmits<{ dismiss: [proposal: Proposal]; apply: [proposal: Proposal] }>()
</script>
