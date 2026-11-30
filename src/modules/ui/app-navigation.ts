import { computed, ref, watch, type Ref } from 'vue'
import { useSession } from '../identity/session'
import type { View } from '../shared/page-location'
import type { NavigationGroup } from './ApplicationShell.vue'

/** AI 管理的地址与页签一一对应：进入页面按地址选页签，切换页签按它改地址。 */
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
} as const satisfies Partial<Record<View, string>>
type AiView = keyof typeof aiTabs
type IdentityView = keyof typeof identityTabs

export const isAiView = (view: View): view is AiView => view in aiTabs
export const isIdentityView = (view: View): view is IdentityView => view in identityTabs
/** 任务中心与定时任务共用一个页面外壳。 */
export const isTaskView = (view: View) => view === 'tasks' || view === 'schedules'

function viewOfTab<T extends Record<string, string>>(tabs: T, tab: string, fallback: keyof T) {
  return (Object.keys(tabs).find((view) => tabs[view] === tab) ?? fallback) as View
}
export const aiViewOf = (tab: string) => viewOfTab(aiTabs, tab, 'ai')
export const identityViewOf = (tab: string) => viewOfTab(identityTabs, tab, 'settings')

const titles: Record<View, string> = {
  home: '创作工作台',
  library: '我的演示文稿',
  downloads: '下载记录',
  templates: '模板与布局',
  knowledge: '我的知识库',
  settings: '团队成员',
  'settings-users': '系统账号',
  'settings-roles': '角色与权限',
  authoring: '文稿工作区',
  tasks: '任务中心',
  schedules: '定时任务',
  runtime: '平台运行',
  ai: '模型与连接',
  'ai-models': '模型',
  'ai-features': '功能绑定',
  'ai-logs': '调用记录',
  'ai-policies': '模型运行策略',
  'ai-budgets': 'Agent 预算',
}

/**
 * 侧栏导航模型：按当前账号的权限决定有哪些入口，按当前页面决定标题、高亮项和各管理页的页签。
 * 只读不写地址；离开页面前的草稿保护和地址同步由应用根组件负责。
 */
export function useAppNavigation(view: Ref<View>) {
  const session = useSession()
  const personal = (action: string) => !!session.me?.personalActions.includes(action)
  const platform = (...actions: string[]) =>
    actions.some((action) => session.me?.platformActions.includes(action))
  // 离开管理中心再回来时回到原页签，尚未核对的模型与绑定草稿入口还在那里。
  const lastAiView = ref<AiView>('ai')
  watch(
    view,
    (value) => {
      if (isAiView(value)) lastAiView.value = value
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
  const aiEntryView = computed<View>(() => (canScopedAi.value ? 'ai' : 'ai-policies'))
  const managementMode = computed(
    () => isAiView(view.value) || isIdentityView(view.value) || view.value === 'runtime'
  )
  const navigationGroups = computed<NavigationGroup[]>(() => {
    const groups: NavigationGroup[] = managementMode.value
      ? [
          {
            label: 'AI 能力',
            items:
              canScopedAi.value || canPolicyAi.value
                ? [{ key: aiEntryView.value, label: 'AI 管理', icon: 'cpu' }]
                : [],
          },
          {
            label: '组织与访问',
            items: [
              { key: 'settings', label: '团队成员', icon: 'user' },
              ...(platform('platform.identity.read')
                ? [{ key: 'settings-users' as const, label: '系统账号', icon: 'user' as const }]
                : []),
              ...(platform('platform.roles.manage')
                ? [{ key: 'settings-roles' as const, label: '角色与权限', icon: 'shield' as const }]
                : []),
            ],
          },
          {
            label: '平台',
            items: canRuntime.value
              ? [{ key: 'runtime', label: '平台运行', icon: 'settings' }]
              : [],
          },
        ]
      : [
          {
            label: '创作',
            items: [
              { key: 'home', label: '创作工作台', icon: 'home' },
              { key: 'library', label: '我的演示文稿', icon: 'folder' },
            ],
          },
          {
            label: '资源',
            items: [
              { key: 'knowledge', label: '我的知识库', icon: 'book' },
              { key: 'templates', label: '模板与布局', icon: 'layout' },
            ],
          },
          {
            label: '任务',
            items: [
              ...(personal('task.read')
                ? [{ key: 'tasks' as const, label: '任务中心', icon: 'tasks' as const }]
                : []),
              ...(personal('schedule.read')
                ? [{ key: 'schedules' as const, label: '定时任务', icon: 'tasks' as const }]
                : []),
            ],
          },
        ]
    return groups.filter((group) => group.items.length)
  })
  const activeGroup = computed<View>(() => {
    if (isAiView(view.value)) return aiEntryView.value
    return view.value === 'authoring' || view.value === 'downloads' ? 'library' : view.value
  })
  const currentTitle = computed(() => titles[view.value])
  const aiTab = computed(() => aiTabs[isAiView(view.value) ? view.value : lastAiView.value])
  const identityTab = computed(() =>
    isIdentityView(view.value) ? identityTabs[view.value] : 'teams'
  )
  return {
    lastAiView,
    managementMode,
    navigationGroups,
    activeGroup,
    currentTitle,
    aiTab,
    identityTab,
  }
}
