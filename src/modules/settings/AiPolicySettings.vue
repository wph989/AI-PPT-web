<template>
  <section class="ai-policies" aria-labelledby="ai-policy-title">
    <PanelHeading
      id="ai-policy-title"
      title="模型运行策略"
      description="调整新调用的默认期限和新测试证明的有效期，已有记录保留原策略。"
    >
      <span class="design-pill">平台级策略</span>
    </PanelHeading>
    <p v-if="!access.aiPolicyRead.value" role="status">当前账号没有读取模型策略的权限。</p>
    <template v-else>
      <NumericSettingPanel :definition="test" />
      <NumericSettingPanel :definition="execution" />
    </template>
  </section>
</template>
<script setup lang="ts">
import { usePlatformAccess } from './access'
import NumericSettingPanel from './NumericSettingPanel.vue'
import { aiExecutionSetting, aiTestSetting } from './numeric-settings'
import PanelHeading from './PanelHeading.vue'

const access = usePlatformAccess()
const test = aiTestSetting(access),
  execution = aiExecutionSetting(access)
</script>
