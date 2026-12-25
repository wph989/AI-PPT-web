import { computed, markRaw, reactive } from 'vue'
import { useSession } from '@/modules/identity/session'
import type { PptistDocument } from '@/modules/editor/pptist-adapter'
import { clearLocalCanvas, readLocalCanvas, saveLocalCanvas } from '@/modules/exports/local-canvas'

export type StudioRoute = 'home' | 'templates' | 'knowledge' | 'tasks' | 'downloads' | 'editor'

export type SettingsTab =
  | 'providers'
  | 'defaults'
  | 'logs'
  | 'policies'
  | 'team'
  | 'profile'
  | 'users'
  | 'roles'
  | 'runtime'

export interface SelectedKnowledgeRef {
  id: string
  name: string
}

export interface LocalDeckDraft {
  title: string
  document: PptistDocument
  file?: File
}

const state = reactive({
  route: 'home' as StudioRoute,
  taskSubTab: 'queue' as 'queue' | 'schedules',
  knowledgeId: null as string | null,
  deckId: null as string | null,
  localDeck: null as LocalDeckDraft | null,
  sidebarCollapsed: false,

  // Notion / Cursor 式居中双栏设置大模态窗状态
  settingsOpen: false,
  settingsTab: 'providers' as SettingsTab,

  // 全局命令面板与登录弹窗
  commandOpen: false,
  loginOpen: false,
  loginHint: '',

  // AI 创作起稿上下文
  composerTopic: '',
  composerLibraries: [] as SelectedKnowledgeRef[],
  composerTemplateVersionId: null as string | null,
  composerTemplateName: '',
  composerSlideCount: 10,
})

function syncHashFromState(push = false) {
  if (typeof window === 'undefined') return
  let nextHash = '#/home'
  if (state.route === 'editor' && state.deckId) {
    nextHash = `#/editor?deck=${encodeURIComponent(state.deckId)}`
  } else if (state.route === 'editor' && state.localDeck) {
    nextHash = '#/editor?local=1'
  } else if (state.route === 'knowledge' && state.knowledgeId) {
    nextHash = `#/knowledge?id=${encodeURIComponent(state.knowledgeId)}`
  } else if (state.route === 'tasks' && state.taskSubTab === 'schedules') {
    nextHash = '#/schedules'
  } else if (state.route !== 'editor') {
    nextHash = `#/${state.route}`
  }
  if (window.location.hash !== nextHash) {
    if (push) {
      window.history.pushState(window.history.state, '', nextHash)
    } else {
      window.history.replaceState(window.history.state, '', nextHash)
    }
  }
}

export function initStudioRouter() {
  if (typeof window === 'undefined') return
  const session = useSession()
  const applyCurrentHash = () => {
    const raw = window.location.hash.replace(/^#\/?/, '')
    const [pathPart = 'home', queryPart = ''] = raw.split('?')
    const params = new URLSearchParams(queryPart)

    if (pathPart === 'ai' || pathPart.startsWith('ai-')) {
      state.settingsOpen = true
      if (pathPart === 'ai-features') state.settingsTab = 'defaults'
      else if (pathPart === 'ai-logs') state.settingsTab = 'logs'
      else if (pathPart === 'ai-policies' || pathPart === 'ai-budgets')
        state.settingsTab = 'policies'
      else state.settingsTab = 'providers'
      return
    }
    if (pathPart === 'settings' || pathPart.startsWith('settings-') || pathPart === 'console') {
      state.settingsOpen = true
      if (pathPart === 'settings-users') state.settingsTab = 'users'
      else if (pathPart === 'settings-roles') state.settingsTab = 'roles'
      else if (pathPart === 'settings-security') state.settingsTab = 'profile'
      else state.settingsTab = 'team'
      return
    }
    if (pathPart === 'runtime') {
      state.settingsOpen = true
      state.settingsTab = 'runtime'
      return
    }

    if (pathPart === 'authoring' || pathPart === 'editor') {
      const deck = params.get('deck')
      if (deck) {
        state.deckId = deck
        state.localDeck = null
        state.route = 'editor'
        return
      }
      if (params.get('local') === '1') {
        if (!state.localDeck) {
          const cached = readLocalCanvas(session.me?.user.id)
          if (cached) {
            state.localDeck = {
              title: cached.title,
              document: markRaw(cached.document),
            }
          }
        }
        if (state.localDeck) {
          state.deckId = null
          state.route = 'editor'
          return
        }
      }
    }
    state.localDeck = null
    if (pathPart === 'templates') {
      state.route = 'templates'
      return
    }
    if (pathPart === 'knowledge' || pathPart === 'assets') {
      state.route = 'knowledge'
      state.knowledgeId = params.get('id')
      return
    }
    if (pathPart === 'tasks' || pathPart === 'schedules') {
      state.route = 'tasks'
      state.taskSubTab = pathPart === 'schedules' ? 'schedules' : 'queue'
      return
    }
    if (pathPart === 'downloads') {
      state.route = 'downloads'
      return
    }
    state.route = 'home'
  }

  applyCurrentHash()
  window.addEventListener('hashchange', applyCurrentHash)
  return () => window.removeEventListener('hashchange', applyCurrentHash)
}

export function useStudioStore() {
  function navigate(route: StudioRoute, options?: { knowledgeId?: string | null }) {
    const leavingEditor = state.route === 'editor' && route !== 'editor'
    state.route = route
    if (route === 'tasks') state.taskSubTab = 'queue'
    if (route === 'knowledge') {
      state.knowledgeId = options?.knowledgeId ?? null
    } else {
      state.knowledgeId = null
    }
    if (route !== 'editor') {
      state.localDeck = null
      state.deckId = null
      if (leavingEditor) clearLocalCanvas()
    }
    syncHashFromState(leavingEditor)
  }

  function setTaskSubTab(tab: 'queue' | 'schedules') {
    if (state.taskSubTab === tab) return
    state.taskSubTab = tab
    syncHashFromState(true)
  }

  function openCloudDeck(deckId: string) {
    clearLocalCanvas()
    state.deckId = deckId
    state.localDeck = null
    state.route = 'editor'
    syncHashFromState(true)
  }

  function openLocalCanvas(draft: LocalDeckDraft, ownerId?: string) {
    const rawDoc = markRaw(draft.document)
    state.localDeck = {
      title: draft.title,
      document: rawDoc,
      ...(draft.file ? { file: markRaw(draft.file) } : {}),
    }
    state.deckId = null
    state.route = 'editor'
    saveLocalCanvas(rawDoc, draft.title, ownerId ?? useSession().me?.user.id)
    syncHashFromState(true)
  }

  function openSettings(tab: SettingsTab = 'providers') {
    state.settingsTab = tab
    state.settingsOpen = true
  }

  function closeSettings() {
    state.settingsOpen = false
    syncHashFromState()
  }

  function openLogin(hint = '') {
    state.loginHint = hint
    state.loginOpen = true
  }

  function closeLogin() {
    state.loginOpen = false
    state.loginHint = ''
  }

  function composeWithKnowledge(kb: SelectedKnowledgeRef) {
    if (!state.composerLibraries.some((item) => item.id === kb.id)) {
      state.composerLibraries = [...state.composerLibraries, kb]
    }
    navigate('home')
  }

  function composeWithTemplate(versionId: string, name: string) {
    state.composerTemplateVersionId = versionId
    state.composerTemplateName = name
    navigate('home')
  }

  return {
    state,
    isFullscreenEditor: computed(() => state.route === 'editor'),
    navigate,
    setTaskSubTab,
    openCloudDeck,
    openLocalCanvas,
    openSettings,
    closeSettings,
    openLogin,
    closeLogin,
    composeWithKnowledge,
    composeWithTemplate,
  }
}
