<template>
  <section
    class="system-console mx-auto w-full max-w-[1680px] px-[var(--workspace-gutter)] py-8 space-y-6"
    aria-labelledby="console-title"
  >
    <PageHeader
      id="console-title"
      title="设置与后台"
      description="统一管理任务队列、定时规则、AI 服务配置、导出下载与组织权限。"
    />

    <Tabs
      :model-value="activeTab"
      :items="consoleTabs"
      variant="underline"
      aria-label="设置与后台分区"
      @tab-change="switchSection($event as ConsoleSection)"
    />

    <div class="console-body pt-1">
      <!-- 切换后台分区时保留内部缓存，收起的定时草稿仍可继续编辑。 -->
      <div v-show="activeTab === 'tasks'" class="console-tasks-hub space-y-5">
        <div
          class="inline-flex items-center gap-0.5 rounded-[10px] bg-black/[0.05] p-[3px]"
          role="group"
          aria-label="任务视图"
        >
          <button
            v-if="canTaskRead"
            type="button"
            :aria-pressed="section !== 'schedules'"
            :class="[
              'inline-flex h-[28px] items-center justify-center rounded-[8px] px-3 text-[13px] font-medium transition-all duration-[180ms] ease-[var(--ease-apple)] cursor-pointer',
              section !== 'schedules'
                ? 'bg-card text-foreground shadow-[0_1px_3px_rgba(0,0,0,0.08)]'
                : 'text-muted-foreground hover:text-foreground',
            ]"
            @click="emit('navigate', 'tasks')"
          >
            任务队列
          </button>
          <button
            v-if="canScheduleRead"
            type="button"
            :aria-pressed="section === 'schedules'"
            :class="[
              'inline-flex h-[28px] items-center justify-center rounded-[8px] px-3 text-[13px] font-medium transition-all duration-[180ms] ease-[var(--ease-apple)] cursor-pointer',
              section === 'schedules'
                ? 'bg-card text-foreground shadow-[0_1px_3px_rgba(0,0,0,0.08)]'
                : 'text-muted-foreground hover:text-foreground',
            ]"
            @click="emit('navigate', 'schedules')"
          >
            定时规则
          </button>
        </div>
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
  </section>
</template>
<script setup lang="ts">
import { computed } from 'vue'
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

const activeTab = computed(() => (props.section === 'schedules' ? 'tasks' : props.section))

const consoleTabs = computed<TabItem[]>(() => {
  const items: TabItem[] = []
  if (props.canTasksSection) items.push({ value: 'tasks', label: '任务与定时' })
  if (props.canAiSection) items.push({ value: 'ai', label: 'AI 配置与模型' })
  items.push({ value: 'identity', label: '团队与权限' })
  if (props.canDownloads || props.section === 'downloads') {
    items.push({ value: 'downloads', label: '下载记录' })
  }
  if (props.canRuntime) items.push({ value: 'runtime', label: '平台运行状态' })
  return items
})

const TaskCenter = asyncView(() => import('../tasks/TaskCenter.vue'), { label: '任务队列' })
const ScheduleCenter = asyncView(() => import('../tasks/ScheduleCenter.vue'), { label: '定时规则' })
const AiManagement = asyncView(() => import('../settings/AiManagement.vue'), { label: 'AI 配置' })
const IdentitySettings = asyncView(() => import('../identity/IdentitySettings.vue'), {
  label: '团队与权限',
})
const DownloadRecords = asyncView(() => import('../exports/DownloadRecords.vue'), {
  label: '下载记录',
})
const RuntimeSettings = asyncView(() => import('../settings/RuntimeSettings.vue'), {
  label: '平台运行状态',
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
