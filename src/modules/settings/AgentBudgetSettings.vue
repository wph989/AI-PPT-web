<template>
  <NumericSettingPanel :definition="definition" />
</template>
<script setup lang="ts">
import { usePlatformAccess } from './access'
import NumericSettingPanel from './NumericSettingPanel.vue'
import { agentBudgetSetting } from './numeric-settings'

const definition = agentBudgetSetting(usePlatformAccess())
</script>
