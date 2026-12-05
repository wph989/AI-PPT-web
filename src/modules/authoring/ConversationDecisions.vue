<template>
  <section class="space-y-3" :aria-label="translate('助手待确认问题')">
    <h3 class="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
      {{ translate('需要你的决定') }}
    </h3>
    <Alert v-if="error" tone="error">{{ error }}</Alert>
    <Card v-for="decision in decisions" :key="decision.decisionId" class="p-4 space-y-3 bg-card">
      <p class="text-sm text-foreground leading-relaxed">{{ decision.message }}</p>
      <div class="flex flex-wrap gap-2">
        <Button
          v-for="option in decision.options"
          :key="option"
          variant="outline"
          size="sm"
          :disabled="disabled || !!error"
          @click="emit('answer', decision, option)"
        >
          {{ option }}
        </Button>
      </div>
      <p class="text-xs text-muted-foreground">
        {{ translate('也可以在下方补充新的要求；新要求会取代当前问题。') }}
      </p>
    </Card>
  </section>
</template>
<script setup lang="ts">
import { translate } from './messages'

import type { AgentMissingDecision } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'

defineProps<{
  decisions: AgentMissingDecision[]
  error: string
  disabled: boolean
}>()
const emit = defineEmits<{ answer: [decision: AgentMissingDecision, option: string] }>()
</script>
