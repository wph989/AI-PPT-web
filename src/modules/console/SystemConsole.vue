<template>
  <section
    class="system-console mx-auto w-full max-w-[1680px] px-[var(--workspace-gutter)] py-5 space-y-4"
    aria-labelledby="console-title"
  >
    <PageHeader class="mb-3" id="console-title" :title="translate('console.title')" />

    <div class="grid grid-cols-1 items-start gap-6 lg:grid-cols-[224px_minmax(0,1fr)]">
      <aside
        class="rounded-2xl border border-border bg-card p-2 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)] lg:sticky lg:top-[calc(var(--app-topbar-height)+20px)]"
      >
        <Tabs
          :model-value="activeTab"
          :items="consoleTabs"
          variant="sidebar"
          :aria-label="translate('console.sections')"
          @tab-change="switchSection($event as ConsoleSection)"
        />
      </aside>

      <div class="console-body min-w-0">
        <!-- 切换后台分区时保留内部缓存，收起的定时草稿仍可继续编辑。 -->
        <div v-show="activeTab === 'tasks'" class="console-tasks-hub space-y-5">
          <ToggleGroup
            v-if="taskViews.length > 1"
            :model-value="section"
            :items="taskViews"
            :label="translate('console.taskViews')"
            @update:model-value="emit('navigate', $event as View)"
          />
          <TaskCenter v-if="section === 'tasks'" @open-deck="emit('openDeck', $event)" />
          <KeepAlive>
            <ScheduleCenter v-if="section === 'schedules'" />
          </KeepAlive>
        </div>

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

        <KeepAlive>
          <DownloadRecords
            v-if="activeTab === 'downloads' && (canDownloads || section === 'downloads')"
            embedded
            @back="emit('navigate', 'home')"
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
import { translate } from '../i18n'
import Tabs, { type TabItem } from '@/components/ui/Tabs.vue'
import { useSession } from '../identity/session'
import type { View } from '../shared/page-location'
import type { ConsoleSection } from '../ui/app-navigation'
import { asyncView } from '../ui/async-view'
import PageHeader from '../ui/PageHeader.vue'

type AiTab = 'providers' | 'models' | 'features' | 'logs' | 'policies' | 'budgets'
type IdentityTab = 'teams' | 'users' | 'roles' | 'security'

const props = defineProps<{
  section: ConsoleSection
  aiTab: AiTab
  identityTab: IdentityTab
  userId: string
  canTasksSection: boolean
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

const consoleTabs = computed<TabItem[]>(() => {
  const items: TabItem[] = []
  if (props.canTasksSection)
    items.push({
      value: 'tasks',
      get label() {
        return translate('console.tasksTab')
      },
    })
  if (props.canAiSection)
    items.push({
      value: 'ai',
      get label() {
        return translate('console.ai')
      },
    })
  items.push({
    value: 'identity',
    get label() {
      return translate('console.identity')
    },
  })
  if (props.canDownloads || props.section === 'downloads') {
    items.push({
      value: 'downloads',
      get label() {
        return translate('console.downloads')
      },
    })
  }
  if (props.canRuntime)
    items.push({
      value: 'runtime',
      get label() {
        return translate('console.runtime')
      },
    })
  return items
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
  if (target === 'tasks') {
    emit('navigate', canTaskRead.value ? 'tasks' : 'schedules')
  } else if (target === 'ai') {
    emit('navigate', props.aiEntryView)
  } else if (target === 'downloads') {
    emit('navigate', 'downloads')
  } else if (target === 'runtime') {
    emit('navigate', 'runtime')
  } else {
    emit('navigate', 'settings')
  }
}
</script>
<style scoped>
.console-body :deep(.design-page) {
  padding: 0;
  max-width: none;
}
</style>
