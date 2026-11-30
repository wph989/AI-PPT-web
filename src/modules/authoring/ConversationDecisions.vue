<template>
  <section class="decision-panel" aria-label="助手待确认问题">
    <h3>需要你的决定</h3>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <SurfaceCard
      v-for="decision in decisions"
      :key="decision.decisionId"
      variant="row"
      class="decision-card"
    >
      <p>{{ decision.message }}</p>
      <div class="row-actions">
        <ElButton
          v-for="option in decision.options"
          :key="option"
          :disabled="disabled || !!error"
          @click="emit('answer', decision, option)"
        >
          {{ option }}
        </ElButton>
      </div>
      <p class="muted">也可以在下方补充新的要求；新要求会取代当前问题。</p>
    </SurfaceCard>
  </section>
</template>
<script setup lang="ts">
import { ElButton } from 'element-plus'
import type { AgentMissingDecision } from '@aippt/protocol/types'
import SurfaceCard from '../ui/SurfaceCard.vue'

// 助手在创作途中提出、需要用户回答后才能继续的问题。
defineProps<{
  decisions: AgentMissingDecision[]
  /** 问题没有读全时的说明；此时选项不可用，避免按过期的问题作答。 */
  error: string
  disabled: boolean
}>()
const emit = defineEmits<{ answer: [decision: AgentMissingDecision, option: string] }>()
</script>
<style scoped>
.decision-panel {
  margin: 18px 0;
}
.decision-card {
  margin-top: 12px;
}
.decision-card p {
  margin: 8px 0;
}
</style>
