<template>
  <section class="space-y-4" aria-labelledby="ai-policy-title">
    <PanelHeading
      id="ai-policy-title"
      title="模型运行策略"
      description="调整新调用的默认期限和新测试证明的有效期，已有记录保留原策略。"
    >
      <Badge tone="brand">平台级策略</Badge>
    </PanelHeading>
    <p
      v-if="!access.aiPolicyRead.value"
      class="rounded-xl border border-border bg-surface-subtle px-4 py-3 text-[13px] text-muted-foreground"
      role="status"
    >
      当前账号没有读取模型策略的权限。
    </p>
    <div v-else class="grid gap-4 lg:grid-cols-2">
      <NumericSettingPanel :definition="test" />
      <NumericSettingPanel :definition="execution" />
    </div>
  </section>
</template>
<script setup lang="ts">
import Badge from '@/components/ui/Badge.vue'
import { usePlatformAccess } from './access'
import NumericSettingPanel from './NumericSettingPanel.vue'
import { aiExecutionSetting, aiTestSetting } from './numeric-settings'
import PanelHeading from './PanelHeading.vue'

const access = usePlatformAccess()
const test = aiTestSetting(access),
  execution = aiExecutionSetting(access)
</script>
