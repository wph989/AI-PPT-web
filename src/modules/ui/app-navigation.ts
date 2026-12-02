import { computed, ref, watch, type Ref } from 'vue'
import { useSession } from '../identity/session'
import { primaryWorkspaceOf, type View } from '../shared/page-location'
import type { NavItem } from './ApplicationShell.vue'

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

const titles: Record<View, string> = {
  home: '工作台',
  library: '工作台',
  authoring: '创作工作室',
  templates: '模板库',
  knowledge: '知识库',
  assets: '知识库',
  downloads: '导出与下载记录',
  console: '设置与后台',
  tasks: '任务与定时',
  schedules: '定时规则',
  ai: 'AI 引擎向导',
  'ai-models': 'AI 模型清单',
  'ai-features': 'AI 能力分配',
  'ai-logs': 'AI 调用记录',
  'ai-policies': 'AI 运行策略',
  'ai-budgets': 'Agent 预算',
  settings: '团队与账号',
  'settings-users': '平台账号',
  'settings-roles': '角色权限',
  'settings-security': '安全策略',
  runtime: '运行状态',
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
    { key: 'home', label: '工作台', icon: 'home' },
    { key: 'templates', label: '模板库', icon: 'layout' },
    { key: 'knowledge', label: '知识库', icon: 'book' },
  ])

  const activeGroup = computed<View>(() => {
    const hub = primaryWorkspaceOf(view.value)
    if (hub === 'authoring' || hub === 'home') return 'home'
    if (hub === 'templates') return 'templates'
    if (hub === 'knowledge') return 'knowledge'
    return 'console'
  })

  const managementMode = computed(() => primaryWorkspaceOf(view.value) === 'console')
  const currentTitle = computed(() => titles[view.value])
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
