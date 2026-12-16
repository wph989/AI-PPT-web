<template>
  <section class="space-y-5" :aria-label="translate('平台运行')">
    <h2 class="sr-only">{{ translate('平台运行') }}</h2>
    <nav v-if="tabItems.length > 1" :aria-label="translate('运行设置分区')">
      <Tabs
        v-model="activeSection"
        :items="tabItems"
        variant="underline"
        :aria-label="translate('运行设置分区')"
      />
    </nav>
    <p v-if="!tabs.length" class="text-sm text-muted-foreground" role="status">
      {{ translate('当前账号没有读取运行设置的权限。') }}
    </p>
    <!-- 分区第一次打开才挂载并读取；之后切换只隐藏，草稿和待核对的写入都留在原处。 -->
    <div v-if="visited.has('status')" v-show="activeSection === 'status'" class="space-y-6">
      <BasicStatus v-if="access.statusRead.value" />
      <QueueOverview v-if="access.queueRead.value" />
    </div>
    <template v-if="access.runtimeRead.value">
      <ConcurrencySettings v-if="visited.has('capacity')" v-show="activeSection === 'capacity'" />
      <SearchCredentials v-if="visited.has('search')" v-show="activeSection === 'search'" />
      <NumericSettingPanel
        v-if="visited.has('waiting')"
        v-show="activeSection === 'waiting'"
        :definition="waiting"
      />
      <NumericSettingPanel
        v-if="visited.has('runtime')"
        v-show="activeSection === 'runtime'"
        :definition="runtime"
      />
    </template>
    <NumericSettingPanel
      v-if="access.platformManage.value && visited.has('retention')"
      v-show="activeSection === 'retention'"
      :definition="retention"
    />
    <ResourceProcessingPanel
      v-if="access.platformManage.value && visited.has('resources')"
      v-show="activeSection === 'resources'"
    />
  </section>
</template>
<script setup lang="ts">
import { translate } from './messages'

import { computed, reactive, ref, watch } from 'vue'
import Tabs from '@/components/ui/Tabs.vue'
import { usePlatformAccess } from './access'
import BasicStatus from './BasicStatus.vue'
import ConcurrencySettings from './ConcurrencySettings.vue'
import NumericSettingPanel from './NumericSettingPanel.vue'
import { retentionSetting, runtimeSetting, waitingSetting } from './numeric-settings'
import QueueOverview from './QueueOverview.vue'
import ResourceProcessingPanel from './ResourceProcessingPanel.vue'
import SearchCredentials from './SearchCredentials.vue'

const access = usePlatformAccess()
const waiting = waitingSetting(access),
  runtime = runtimeSetting(access),
  retention = retentionSetting(access)
const tabs = computed(() => [
  ...(access.statusRead.value || access.queueRead.value
    ? [
        {
          name: 'status',
          get label() {
            return translate('服务与队列')
          },
        },
      ]
    : []),
  ...(access.runtimeRead.value
    ? [
        {
          name: 'capacity',
          get label() {
            return translate('并发配置')
          },
        },
        {
          name: 'search',
          get label() {
            return translate('联网搜索')
          },
        },
        {
          name: 'waiting',
          get label() {
            return translate('人工等待期限')
          },
        },
        {
          name: 'runtime',
          get label() {
            return translate('执行与扫描')
          },
        },
      ]
    : []),
  ...(access.platformManage.value
    ? [
        {
          name: 'retention',
          get label() {
            return translate('数据保留期限')
          },
        },
        {
          name: 'resources',
          get label() {
            return translate('资源与检索策略')
          },
        },
      ]
    : []),
])
const tabItems = computed(() => tabs.value.map((tab) => ({ value: tab.name, label: tab.label })))
const activeSection = ref('status')
const visited = reactive(new Set<string>())
// 权限变化后只停留在仍可访问的分区，不留在已经看不到的旧分区上。
watch(
  tabs,
  (allowed) => {
    if (!allowed.some((tab) => tab.name === activeSection.value))
      activeSection.value = allowed[0]?.name ?? ''
  },
  { immediate: true }
)
watch(activeSection, (section) => visited.add(section), { immediate: true })
</script>
