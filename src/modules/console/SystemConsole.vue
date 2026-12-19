<template>
  <section
    class="system-console mx-auto w-full max-w-[1440px] px-6 py-7 xl:px-8 space-y-6"
    aria-labelledby="console-title"
  >
    <div class="border-b border-border pb-4">
      <PageHeader
        id="console-title"
        :title="sectionTitle"
        :description="isOperationsSection ? undefined : translate('navigation.settingsDescription')"
      >
        <template v-if="activeTab === 'tasks' && taskViews.length > 1" #actions>
          <ToggleGroup
            :model-value="section"
            :items="taskViews"
            :label="translate('console.taskViews')"
            @update:model-value="emit('navigate', $event as View)"
          />
        </template>
      </PageHeader>
    </div>

    <!-- 跨分区时保留 KeepAlive 实例，避免丢失未提交的定时草稿和待核对结果。 -->
    <div v-show="activeTab === 'tasks'" class="console-tasks-hub space-y-5">
      <TaskCenter v-if="section === 'tasks'" @open-deck="emit('openDeck', $event)" />
      <KeepAlive>
        <ScheduleCenter v-if="section === 'schedules'" />
      </KeepAlive>
    </div>

    <KeepAlive>
      <DownloadRecords
        v-if="activeTab === 'downloads' && (canDownloads || section === 'downloads')"
        @back="emit('navigate', 'home')"
      />
    </KeepAlive>

    <div
      v-show="!isOperationsSection"
      :class="
        cn(
          'grid items-start gap-7',
          settingsTabs.length > 1 ? 'grid-cols-1 lg:grid-cols-[220px_minmax(0,1fr)]' : 'grid-cols-1'
        )
      "
    >
      <aside
        v-if="!isOperationsSection && settingsTabs.length > 1"
        class="sticky top-6 rounded-2xl border border-border bg-[var(--surface-panel)] p-2"
      >
        <Tabs
          :model-value="activeTab"
          :items="settingsTabs"
          variant="sidebar"
          :aria-label="translate('console.sections')"
          @tab-change="switchSection($event as ConsoleSection)"
        >
          <template #icon="{ item }">
            <AppIcon :name="sectionIcons[item.value]" />
          </template>
        </Tabs>
      </aside>

      <div class="min-w-0">
        <KeepAlive>
          <AiManagement
            v-if="activeTab === 'ai' && canAiSection"
            :view="aiTab"
            @navigate="emit('navigateAi', $event)"
          />
        </KeepAlive>

        <KeepAlive>
          <IdentitySettings
            v-if="activeTab === 'identity'"
            :key="userId"
            :view="identityTab"
            @navigate="emit('navigateIdentity', $event)"
          />
        </KeepAlive>

        <RuntimeSettings v-if="activeTab === 'runtime' && canRuntime" />
      </div>
    </div>
  </section>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import ToggleGroup from '@/components/ui/ToggleGroup.vue'
import { cn } from '@/lib/utils'
import { translate } from '../i18n'
import Tabs, { type TabItem } from '@/components/ui/Tabs.vue'
import { useSession } from '../identity/session'
import type { View } from '../shared/page-location'
import type { ConsoleSection } from '../ui/app-navigation'
import { asyncView } from '../ui/async-view'
import AppIcon, { type AppIconName } from '../ui/AppIcon.vue'
import PageHeader from '../ui/PageHeader.vue'

type AiTab = 'providers' | 'models' | 'features' | 'logs' | 'policies' | 'budgets'
type IdentityTab = 'teams' | 'users' | 'roles' | 'security'

const props = defineProps<{
  section: ConsoleSection
  aiTab: AiTab
  identityTab: IdentityTab
  userId: string
  canAiSection: boolean
  canDownloads?: boolean
  canRuntime: boolean
  aiEntryView: View
}>()

const emit = defineEmits<{
  navigate: [view: View]
  navigateAi: [tab: AiTab]
  navigateIdentity: [tab: IdentityTab]
  openDeck: [deckId: string]
}>()

const session = useSession()
const canTaskRead = computed(() => !!session.me?.personalActions.includes('task.read'))
const canScheduleRead = computed(() => !!session.me?.personalActions.includes('schedule.read'))

const taskViews = computed(() => [
  ...(canTaskRead.value ? [{ value: 'tasks', label: translate('console.tasks') }] : []),
  ...(canScheduleRead.value ? [{ value: 'schedules', label: translate('console.schedules') }] : []),
])

const activeTab = computed(() => (props.section === 'schedules' ? 'tasks' : props.section))
const isOperationsSection = computed(
  () => activeTab.value === 'tasks' || activeTab.value === 'downloads'
)

const sectionIcons: Record<string, AppIconName> = {
  ai: 'cpu',
  identity: 'shield',
  runtime: 'settings',
}

const settingsTabs = computed<TabItem[]>(() => {
  const items: TabItem[] = [
    {
      value: 'identity',
      get label() {
        return translate('console.identity')
      },
    },
  ]
  if (props.canAiSection) {
    items.push({
      value: 'ai',
      get label() {
        return translate('console.ai')
      },
    })
  }
  if (props.canRuntime) {
    items.push({
      value: 'runtime',
      get label() {
        return translate('console.runtime')
      },
    })
  }
  return items
})

const sectionTitle = computed(() => {
  if (activeTab.value === 'tasks') return translate('console.tasksTab')
  if (activeTab.value === 'downloads') return translate('console.downloads')
  return (
    settingsTabs.value.find((tab) => tab.value === activeTab.value)?.label ??
    translate('console.title')
  )
})

const TaskCenter = asyncView(() => import('../tasks/TaskCenter.vue'), {
  get label() {
    return translate('console.tasks')
  },
})
const ScheduleCenter = asyncView(() => import('../tasks/ScheduleCenter.vue'), {
  get label() {
    return translate('console.schedules')
  },
})
const AiManagement = asyncView(() => import('../settings/AiManagement.vue'), {
  get label() {
    return translate('console.ai')
  },
})
const IdentitySettings = asyncView(() => import('../identity/IdentitySettings.vue'), {
  get label() {
    return translate('console.identity')
  },
})
const DownloadRecords = asyncView(() => import('../exports/DownloadRecords.vue'), {
  get label() {
    return translate('console.downloads')
  },
})
const RuntimeSettings = asyncView(() => import('../settings/RuntimeSettings.vue'), {
  get label() {
    return translate('console.runtime')
  },
})

function switchSection(target: ConsoleSection) {
  if (target === 'ai') {
    emit('navigate', props.aiEntryView)
  } else if (target === 'runtime') {
    emit('navigate', 'runtime')
  } else {
    emit('navigate', 'settings')
  }
}
</script>
