export const views = [
  'home',
  'library',
  'downloads',
  'templates',
  'knowledge',
  'settings',
  'settings-users',
  'settings-roles',
  'tasks',
  'runtime',
  'schedules',
  'ai',
  'ai-policies',
  'ai-models',
  'ai-features',
  'ai-logs',
  'ai-budgets',
  'authoring',
] as const
export type View = (typeof views)[number]
export function readLocation(hash = window.location.hash): { view: View; deckId: string | null } {
  const [path, query] = hash.replace(/^#\/?/, '').split('?')
  const view = views.includes(path as View) ? (path as View) : 'home'
  const id = new URLSearchParams(query).get('deck')
  const deckId = id && /^[a-zA-Z0-9_-]{1,128}$/.test(id) ? id : null
  return { view: view === 'authoring' && !deckId ? 'library' : view, deckId }
}
export function writeLocation(view: View, deckId: string | null, replace = false) {
  const hash = `#/${view}${view === 'authoring' && deckId ? `?deck=${encodeURIComponent(deckId)}` : ''}`
  if (hash === window.location.hash) return
  window.history[replace ? 'replaceState' : 'pushState'](null, '', hash)
}
