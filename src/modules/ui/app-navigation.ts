import { computed, ref, watch, type Ref } from 'vue'
import { translate, type MessageKey } from '../i18n'
import { useSession } from '../identity/session'
import { primaryWorkspaceOf, type View } from '../shared/page-location'
import type { AppIconName } from './AppIcon.vue'

export type NavItem = { key: View; label: string; icon: AppIconName }

/** AI 管理的地址与页签一一对应。 */
const aiTabs = {
  ai: 'providers',
  'ai-models': 'models',
  'ai-features': 'features',
  'ai-logs': 'logs',
  'ai-policies': 'policies',
  'ai-budgets': 'budgets',
} as const satisfies Partial<Record<View, string>>

/** 成员与权限的地址与页签。 */
const identityTabs = {
  settings: 'teams',
  'settings-users': 'users',
  'settings-roles': 'roles',
  'settings-security': 'security',
} as const satisfies Partial<Record<View, string>>

type AiView = keyof typeof aiTabs
type IdentityView = keyof typeof identityTabs

export type ConsoleSection = 'tasks' | 'schedules' | 'ai' | 'identity' | 'downloads' | 'runtime'

export const isAiView = (view: View): view is AiView => view in aiTabs
export const isIdentityView = (view: View): view is IdentityView => view in identityTabs
export const isTaskView = (view: View) => view === 'tasks' || view === 'schedules'

function viewOfTab<T extends Record<string, string>>(tabs: T, tab: string, fallback: keyof T) {
  return (Object.keys(tabs).find((view) => tabs[view] === tab) ?? fallback) as View
}

export const aiViewOf = (tab: string) => viewOfTab(aiTabs, tab, 'ai')
export const identityViewOf = (tab: string) => viewOfTab(identityTabs, tab, 'settings')

const titles: Record<View, MessageKey> = {
  home: 'navigation.home',
  library: 'navigation.home',
  authoring: 'view.authoring',
  templates: 'navigation.templates',
  knowledge: 'navigation.knowledge',
  assets: 'navigation.knowledge',
  downloads: 'view.downloads',
  console: 'navigation.settingsAndAdmin',
  tasks: 'view.tasks',
  schedules: 'view.schedules',
  ai: 'view.ai',
  'ai-models': 'view.aiModels',
  'ai-features': 'view.aiFeatures',
  'ai-logs': 'view.aiLogs',
  'ai-policies': 'view.aiPolicies',
  'ai-budgets': 'view.aiBudgets',
  settings: 'view.identity',
  'settings-users': 'view.users',
  'settings-roles': 'view.roles',
  'settings-security': 'view.security',
  runtime: 'view.runtime',
}

/**
 * 极简日常三入口 + 角落设置后台模型：
 * 顶部日常导航只保留「工作台 / 模板库 / 知识库」；
 * 低频的任务调度、AI 配置、权限管理与下载记录全部下沉到右上角「设置与后台」。
 */
export function useAppNavigation(view: Ref<View>) {
  const session = useSession()
  const personal = (action: string) => !!session.me?.personalActions.includes(action)
  const platform = (...actions: string[]) =>
    actions.some((action) => session.me?.platformActions.includes(action))

  const lastAiView = ref<AiView>('ai')
  const lastConsoleView = ref<View>('tasks')

  watch(
    view,
    (value) => {
      if (isAiView(value)) lastAiView.value = value
      if (primaryWorkspaceOf(value) === 'console' && value !== 'console') {
        lastConsoleView.value = value
      }
    },
    { immediate: true }
  )

  const canRuntime = computed(() =>
    platform('runtime.read', 'platform.status.read', 'queue.read', 'platform.manage')
  )
  const canScopedAi = computed(
    () =>
      personal('ai.use') ||
      personal('ai.manage') ||
      session.workspaces.some(
        (team) => team.actions.includes('ai.use') || team.actions.includes('ai.manage')
      )
  )
  const canPolicyAi = computed(
    () =>
      personal('ai.read') || platform('platform.ai.read', 'platform.ai.manage', 'platform.manage')
  )
  const canAiSection = computed(() => canScopedAi.value || canPolicyAi.value)
  const canTasksSection = computed(() => personal('task.read') || personal('schedule.read'))
  const canDownloads = computed(() => personal('deck.read') && personal('export.read'))

  const aiEntryView = computed<View>(() => (canScopedAi.value ? 'ai' : 'ai-policies'))
  const consoleEntryView = computed<View>(() => {
    if (canTasksSection.value) return personal('task.read') ? 'tasks' : 'schedules'
    if (canAiSection.value) return aiEntryView.value
    if (canDownloads.value) return 'downloads'
    if (canRuntime.value) return 'runtime'
    return 'settings'
  })

  const consoleSection = computed<ConsoleSection>(() => {
    if (view.value === 'schedules') return 'schedules'
    if (view.value === 'tasks') return 'tasks'
    if (view.value === 'downloads') return 'downloads'
    if (isAiView(view.value)) return 'ai'
    if (view.value === 'runtime') return 'runtime'
    if (isIdentityView(view.value)) return 'identity'
    const entry = consoleEntryView.value
    if (entry === 'schedules') return 'schedules'
    if (entry === 'downloads') return 'downloads'
    if (isAiView(entry)) return 'ai'
    if (entry === 'runtime') return 'runtime'
    if (isIdentityView(entry)) return 'identity'
    return 'tasks'
  })

  const navItems = computed<NavItem[]>(() => [
    {
      key: 'home',
      get label() {
        return translate('navigation.home')
      },
      icon: 'home',
    },
    {
      key: 'templates',
      get label() {
        return translate('navigation.templates')
      },
      icon: 'layout',
    },
    {
      key: 'knowledge',
      get label() {
        return translate('navigation.knowledge')
      },
      icon: 'book',
    },
  ])

  const activeGroup = computed<View>(() => {
    const hub = primaryWorkspaceOf(view.value)
    if (hub === 'authoring' || hub === 'home') return 'home'
    if (hub === 'templates') return 'templates'
    if (hub === 'knowledge') return 'knowledge'
    return 'console'
  })

  const managementMode = computed(() => primaryWorkspaceOf(view.value) === 'console')
  const currentTitle = computed(() => translate(titles[view.value]))
  const aiTab = computed(() => aiTabs[isAiView(view.value) ? view.value : lastAiView.value])
  const identityTab = computed(() =>
    isIdentityView(view.value) ? identityTabs[view.value] : 'teams'
  )

  return {
    lastAiView,
    lastConsoleView,
    managementMode,
    canTasksSection,
    canAiSection,
    canScopedAi,
    canDownloads,
    canRuntime,
    aiEntryView,
    consoleEntryView,
    consoleSection,
    navItems,
    activeGroup,
    currentTitle,
    aiTab,
    identityTab,
  }
}
