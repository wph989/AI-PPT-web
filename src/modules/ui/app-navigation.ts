import { computed, ref, watch, type Ref } from 'vue'
import { translate, type MessageKey } from '../i18n'
import { useSession } from '../identity/session'
import { primaryWorkspaceOf, type View } from '../shared/page-location'
import type { AppIconName } from './AppIcon.vue'

export type NavItem = { key: View; label: string; icon: AppIconName }

export interface SettingsNavItem {
  key: View
  labelZh: string
  labelEn: string
  activeViews: View[]
}

/** AI 管理的地址与内部视图一一对应。 */
const aiTabs = {
  ai: 'providers',
  'ai-models': 'models',
  'ai-features': 'features',
  'ai-logs': 'logs',
  'ai-policies': 'policies',
  'ai-budgets': 'budgets',
} as const satisfies Partial<Record<View, string>>

/** 成员与权限的地址与内部视图。 */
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
export const isSettingsView = (view: View): boolean =>
  isAiView(view) || isIdentityView(view) || view === 'runtime' || view === 'console'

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

/** 侧栏（工作台态 + 设置态）与命令面板共用的权限感知导航。 */
export function useAppNavigation(view: Ref<View>) {
  const session = useSession()
  const personal = (action: string) => !!session.me?.personalActions.includes(action)
  const platform = (...actions: string[]) =>
    actions.some((action) => session.me?.platformActions.includes(action))

  const lastAiView = ref<AiView>('ai')
  const lastWorkspaceView = ref<View>('home')

  watch(
    view,
    (value) => {
      if (isAiView(value)) lastAiView.value = value
      if (!isSettingsView(value) && value !== 'authoring') {
        lastWorkspaceView.value = value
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
  const canUsers = computed(() => platform('platform.identity.read'))
  const canRoles = computed(() => platform('platform.roles.manage'))
  const canSecurity = computed(() => platform('platform.security.read'))

  const taskEntryView = computed(() =>
    personal('task.read') ? 'tasks' : personal('schedule.read') ? 'schedules' : undefined
  )
  const canDownloads = computed(() => personal('deck.read') && personal('export.read'))

  const aiEntryView = computed<View>(() => (canScopedAi.value ? 'ai' : 'ai-policies'))
  const consoleEntryView = computed<View>(() => {
    if (canScopedAi.value) return 'ai'
    if (canPolicyAi.value) return 'ai-policies'
    if (canRuntime.value) return 'runtime'
    return 'settings'
  })

  const consoleSection = computed<ConsoleSection>(() => {
    const entry = view.value === 'console' ? consoleEntryView.value : view.value
    if (isAiView(entry)) return 'ai'
    if (entry === 'tasks' || entry === 'schedules' || entry === 'downloads' || entry === 'runtime')
      return entry
    return 'identity'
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

  const settingsScopeItems = computed<SettingsNavItem[]>(() => {
    const list: SettingsNavItem[] = []
    if (canScopedAi.value) {
      list.push(
        {
          key: 'ai',
          labelZh: '模型服务商',
          labelEn: 'Model Providers',
          activeViews: ['ai', 'ai-models'],
        },
        {
          key: 'ai-features',
          labelZh: '默认功能模型',
          labelEn: 'Default Models',
          activeViews: ['ai-features'],
        },
        {
          key: 'ai-logs',
          labelZh: '调用记录',
          labelEn: 'Call Activity',
          activeViews: ['ai-logs'],
        }
      )
    }
    list.push({
      key: 'settings',
      labelZh: '团队与成员',
      labelEn: 'Teams & Members',
      activeViews: ['settings'],
    })
    return list
  })

  const settingsPlatformItems = computed<SettingsNavItem[]>(() => {
    const list: SettingsNavItem[] = []
    if (canUsers.value) {
      list.push({
        key: 'settings-users',
        labelZh: '系统账号',
        labelEn: 'Platform Users',
        activeViews: ['settings-users'],
      })
    }
    if (canRoles.value) {
      list.push({
        key: 'settings-roles',
        labelZh: '角色与权限',
        labelEn: 'Roles & Access',
        activeViews: ['settings-roles'],
      })
    }
    if (canSecurity.value) {
      list.push({
        key: 'settings-security',
        labelZh: '登录安全策略',
        labelEn: 'Auth Security',
        activeViews: ['settings-security'],
      })
    }
    if (canPolicyAi.value) {
      list.push({
        key: 'ai-policies',
        labelZh: 'AI 策略与预算',
        labelEn: 'AI Policies & Budgets',
        activeViews: ['ai-policies', 'ai-budgets'],
      })
    }
    if (canRuntime.value) {
      list.push({
        key: 'runtime',
        labelZh: '运行监控与配额',
        labelEn: 'Runtime & Quotas',
        activeViews: ['runtime'],
      })
    }
    return list
  })

  const activeGroup = computed<View>(() => {
    const hub = primaryWorkspaceOf(view.value)
    if (hub === 'authoring' || hub === 'home') return 'home'
    if (hub === 'templates') return 'templates'
    if (hub === 'knowledge') return 'knowledge'
    return 'console'
  })

  const settingsMode = computed(() => isSettingsView(view.value))
  const managementMode = computed(() => primaryWorkspaceOf(view.value) === 'console')
  const currentTitle = computed(() => translate(titles[view.value]))
  const aiTab = computed(() => aiTabs[isAiView(view.value) ? view.value : lastAiView.value])
  const identityTab = computed(() =>
    isIdentityView(view.value) ? identityTabs[view.value] : 'teams'
  )

  return {
    lastAiView,
    lastWorkspaceView,
    settingsMode,
    managementMode,
    taskEntryView,
    canAiSection,
    canScopedAi,
    canPolicyAi,
    canDownloads,
    canRuntime,
    aiEntryView,
    consoleEntryView,
    consoleSection,
    navItems,
    settingsScopeItems,
    settingsPlatformItems,
    activeGroup,
    currentTitle,
    aiTab,
    identityTab,
  }
}
