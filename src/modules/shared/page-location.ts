export const views = [
  'home',
  'authoring',
  'templates',
  'knowledge',
  'console',
  'downloads',
  // 以下兼容既有直达哈希入口，分别折叠进工作台、模板库、知识库或设置后台的对应分区。
  'library',
  'assets',
  'settings',
  'settings-users',
  'settings-roles',
  'settings-security',
  'tasks',
  'runtime',
  'schedules',
  'ai',
  'ai-policies',
  'ai-models',
  'ai-features',
  'ai-logs',
  'ai-budgets',
] as const

export type View = (typeof views)[number]

/** 把兼容哈希归一到主工作区名称（供判断顶部主导航与设置后台区段）。 */
export function primaryWorkspaceOf(
  view: View
): 'home' | 'authoring' | 'templates' | 'knowledge' | 'console' {
  if (view === 'authoring') return 'authoring'
  if (view === 'templates') return 'templates'
  if (view === 'knowledge' || view === 'assets') return 'knowledge'
  if (view === 'home' || view === 'library') return 'home'
  return 'console'
}

export function readLocation(hash = window.location.hash): { view: View; deckId: string | null } {
  const [path, query] = hash.replace(/^#\/?/, '').split('?')
  const view = views.includes(path as View) ? (path as View) : 'home'
  const id = new URLSearchParams(query).get('deck')
  const deckId = id && /^[a-zA-Z0-9_-]{1,128}$/.test(id) ? id : null
  if (view === 'authoring' && !deckId) return { view: 'home', deckId: null }
  return { view, deckId }
}

export function writeLocation(view: View, deckId: string | null, replace = false) {
  const hash = `#/${view}${view === 'authoring' && deckId ? `?deck=${encodeURIComponent(deckId)}` : ''}`
  if (hash === window.location.hash) return
  window.history[replace ? 'replaceState' : 'pushState'](null, '', hash)
}
