<template>
  <section class="space-y-4" aria-label="模型运行策略">
    <p
      v-if="!access.aiPolicyRead.value"
      class="rounded-xl border border-border bg-secondary px-4 py-3 text-[13px] text-muted-foreground"
      role="status"
    >
      {{ translate('当前账号没有读取模型策略的权限。') }}
    </p>
    <div v-else class="grid items-start gap-4 lg:grid-cols-2">
      <NumericSettingPanel :definition="test" />
      <NumericSettingPanel :definition="execution" />
    </div>
  </section>
</template>
<script setup lang="ts">
import { usePlatformAccess } from './access'
import { translate } from './messages'
import NumericSettingPanel from './NumericSettingPanel.vue'
import { aiExecutionSetting, aiTestSetting } from './numeric-settings'

const access = usePlatformAccess()
const test = aiTestSetting(access)
const execution = aiExecutionSetting(access)
</script>
