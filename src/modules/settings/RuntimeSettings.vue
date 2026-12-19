<template>
  <div class="flex min-h-full flex-col" :aria-label="translate('平台运行')">
    <WorkspaceTopbar
      :title="translate('运行监控与配额')"
      :breadcrumb="`${translate('设置')} · ${translate('平台全局')}`"
    />

    <div class="flex-1 px-6 py-5 space-y-4">
      <nav
        v-if="tabItems.length > 1"
        class="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-secondary/60 p-1 w-fit"
        :aria-label="translate('运行设置分区')"
      >
        <button
          v-for="item in tabItems"
          :key="item.value"
          type="button"
          :aria-pressed="activeSection === item.value"
          :class="[
            'h-7 cursor-pointer rounded-md px-3 text-[12px] font-medium transition-colors',
            activeSection === item.value
              ? 'bg-card text-foreground shadow-2xs'
              : 'text-muted-foreground hover:text-foreground',
          ]"
          @click="activeSection = item.value"
        >
          {{ item.label }}
        </button>
      </nav>

      <p v-if="!tabs.length" class="text-[13px] text-muted-foreground" role="status">
        {{ translate('当前账号没有读取运行设置的权限。') }}
      </p>

      <div v-if="visited.has('status')" v-show="activeSection === 'status'" class="space-y-4">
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
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import WorkspaceTopbar from '../ui/WorkspaceTopbar.vue'
import { usePlatformAccess } from './access'
import BasicStatus from './BasicStatus.vue'
import ConcurrencySettings from './ConcurrencySettings.vue'
import { translate } from './messages'
import NumericSettingPanel from './NumericSettingPanel.vue'
import { retentionSetting, runtimeSetting, waitingSetting } from './numeric-settings'
import QueueOverview from './QueueOverview.vue'
import ResourceProcessingPanel from './ResourceProcessingPanel.vue'
import SearchCredentials from './SearchCredentials.vue'

const access = usePlatformAccess()
const waiting = waitingSetting(access)
const runtime = runtimeSetting(access)
const retention = retentionSetting(access)

const tabs = computed(() => [
  ...(access.statusRead.value || access.queueRead.value
    ? [{ name: 'status', label: translate('服务与队列') }]
    : []),
  ...(access.runtimeRead.value
    ? [
        { name: 'capacity', label: translate('并发配置') },
        { name: 'search', label: translate('联网搜索') },
        { name: 'waiting', label: translate('人工等待期限') },
        { name: 'runtime', label: translate('执行与扫描') },
      ]
    : []),
  ...(access.platformManage.value
    ? [
        { name: 'retention', label: translate('数据保留期限') },
        { name: 'resources', label: translate('资源与检索策略') },
      ]
    : []),
])

const tabItems = computed(() => tabs.value.map((tab) => ({ value: tab.name, label: tab.label })))
const activeSection = ref('status')
const visited = reactive(new Set<string>())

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
