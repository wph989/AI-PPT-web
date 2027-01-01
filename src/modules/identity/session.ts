import { clearChatRecovery } from '../conversations/recovery'
import { translate } from '../shared/messages'
import { defineStore } from 'pinia'
import { ref } from 'vue'
import type {
  LoginContext,
  LoginRedirect,
  LocalLoginResult,
  Me,
  Workspace,
  WorkspaceList,
} from '@aippt/protocol/types'
import { api, ApiError, isForbidden } from '../shared/api'
import { isUuid } from '../shared/identity'
import { appendPage, cursorQuery } from './cursor-pages'
import { clientRuntime } from '../shared/runtime-protocol'

const scopeKey = 'pagecraft:active-workspace-scope'

function readScope() {
  try {
    const value = window.sessionStorage.getItem(scopeKey)
    return isUuid(value) ? value : 'personal'
  } catch {
    return 'personal'
  }
}

export const useSession = defineStore('product-session', () => {
  const me = ref<Me | null>(null),
    ready = ref(false),
    busy = ref(false),
    error = ref('')
  const workspaces = ref<WorkspaceList['items']>([])
  const workspaceCursor = ref<string | null>(null)
  const activeScope = ref(readScope())
  function setWorkspaceScope(next: string) {
    activeScope.value = next || 'personal'
    try {
      window.sessionStorage.setItem(scopeKey, activeScope.value)
    } catch {
      // 存储不可用时仍保留当前页面的选择。
    }
  }
  let logoutKey: string | null = null
  let sessionRead = 0,
    teamRead = 0
  function readFailed(failure: unknown) {
    // 保留已挂载编辑器，让协议阻断流程先完成本地落盘。
    if (clientRuntime.state.blocked) return
    if (!(failure instanceof ApiError) || failure.status !== 401)
      error.value = failure instanceof Error ? failure.message : translate('会话读取失败')
    me.value = null
    if (failure instanceof ApiError && failure.status === 401) setWorkspaceScope('personal')
    workspaces.value = []
    workspaceCursor.value = null
    api.csrfToken = ''
  }
  async function readWorkspacePage(cursor: string | null) {
    return (
      await api.request<WorkspaceList>(`/workspaces${cursorQuery(cursor)}`, {
        schema: 'WorkspaceList',
      })
    ).data
  }
  async function restoreWorkspace(available: WorkspaceList, current: () => boolean) {
    // 首屏只补读已选团队；核对期间若用户另选了团队，按最新选择重新判断。
    while (current() && activeScope.value !== 'personal') {
      const selected = activeScope.value
      if (available.items.some((team) => team.id === selected)) return
      if (!available.nextCursor) {
        setWorkspaceScope('personal')
        return
      }
      try {
        const { data: team } = await api.request<Workspace>(`/workspaces/${selected}`, {
          workspaceId: selected,
          schema: 'Workspace',
        })
        if (team.id !== selected) throw new Error(translate('团队列表读取失败'))
        if (current() && selected === activeScope.value) available.items.push(team)
      } catch (failure) {
        if (!current() || activeScope.value !== selected) continue
        if (isForbidden(failure)) {
          setWorkspaceScope('personal')
          return
        }
        if (failure instanceof ApiError && failure.status === 401) throw failure
        // 单个团队详情暂不可用时，仍可由已授权的分页目录确认选择。
        while (current() && selected === activeScope.value && available.nextCursor) {
          const cursor: string = available.nextCursor
          const page = await readWorkspacePage(cursor)
          if (page.nextCursor === cursor) throw failure
          available.items = appendPage(available.items, page.items, (item) => item.id)
          available.nextCursor = page.nextCursor
          if (page.items.some((item) => item.id === selected)) break
        }
      }
    }
  }
  async function readSession(refreshTeams: boolean) {
    const request = ++sessionRead
    let teams: number | undefined
    error.value = ''
    try {
      const { data } = await api.request<Me>('/me', { schema: 'Me' })
      if (request !== sessionRead) return
      const changed =
        data.user.id !== me.value?.user.id ||
        data.session.authorizationRevision !== me.value?.session.authorizationRevision
      if (changed) {
        if (me.value && me.value.user.id !== data.user.id) setWorkspaceScope('personal')
        // 先撤下旧权限对应的团队，避免切换账号或撤权时同步监听器读到过期资源。
        workspaces.value = []
        workspaceCursor.value = null
      }
      me.value = data
      api.csrfToken = data.csrfToken
      if (!changed && !refreshTeams) return
      teams = ++teamRead
      const current = () => teams === teamRead && me.value?.user.id === data.user.id
      const available = await readWorkspacePage(null)
      await restoreWorkspace(available, current)
      if (!current()) return
      workspaces.value = available.items
      workspaceCursor.value = available.nextCursor
    } catch (failure) {
      if (teams === undefined ? request !== sessionRead : teams !== teamRead) return
      teamRead++
      readFailed(failure)
    }
  }
  async function restore() {
    await readSession(true)
    ready.value = true
  }
  // 账号和授权修订均未变化时，轻量核对保留之前追加的团队页。
  const verify = () => readSession(false)
  async function moreWorkspaces() {
    if (!workspaceCursor.value || busy.value) return
    const teams = teamRead,
      cursor = workspaceCursor.value
    busy.value = true
    error.value = ''
    try {
      const page = await readWorkspacePage(cursor)
      if (teams !== teamRead || cursor !== workspaceCursor.value) return
      workspaces.value = appendPage(workspaces.value, page.items, (item) => item.id)
      workspaceCursor.value = page.nextCursor
    } catch (failure) {
      if (teams === teamRead)
        error.value = failure instanceof Error ? failure.message : translate('团队列表读取失败')
    } finally {
      busy.value = false
    }
  }
  async function login() {
    busy.value = true
    error.value = ''
    try {
      const context = (
        await api.request<LoginContext>('/auth/login-context', { schema: 'LoginContext' })
      ).data
      const redirect = (
        await api.request<LoginRedirect>('/auth/login-requests', {
          method: 'POST',
          schema: 'LoginRedirect',
          body: {
            returnPath: window.location.hash === '#/chat' ? '/#/chat' : '/',
            loginCsrfToken: context.loginCsrfToken,
          },
        })
      ).data
      window.location.assign(redirect.redirectUrl)
    } catch (failure) {
      error.value = failure instanceof Error ? failure.message : translate('登录启动失败')
      busy.value = false
    }
  }
  async function logout() {
    if (busy.value) return
    busy.value = true
    error.value = ''
    logoutKey ??= crypto.randomUUID()
    const ownerId = me.value?.user.id
    try {
      const result = (
        await api.request<{ endSessionUrl: string | null }>('/auth/logout', {
          method: 'POST',
          idempotencyKey: logoutKey,
          schema: 'LogoutResult',
        })
      ).data
      sessionRead++
      teamRead++
      setWorkspaceScope('personal')
      me.value = null
      workspaces.value = []
      workspaceCursor.value = null
      logoutKey = null
      api.csrfToken = ''
      await clearPrivatePreview(ownerId)
      if (result.endSessionUrl) window.location.assign(result.endSessionUrl)
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) {
        await restore()
        // 会话已经过期的退出也需清理；重新核对出另一主体时仅清理原账号。
        if (me.value?.user.id !== ownerId) await clearPrivatePreview(ownerId)
        return
      }
      error.value = failure instanceof Error ? failure.message : translate('退出失败')
    } finally {
      busy.value = false
    }
  }
  async function loginLocal(loginName: string, password: string) {
    if (busy.value) return
    busy.value = true
    error.value = ''
    try {
      const context = (
        await api.request<LoginContext>('/auth/login-context', { schema: 'LoginContext' })
      ).data
      await api.request<LocalLoginResult>('/auth/local-login', {
        method: 'POST',
        schema: 'LocalLoginResult',
        body: { loginName, password, loginCsrfToken: context.loginCsrfToken, returnPath: '/' },
      })
      // 本地登录签发同一Cookie，立即复核现有用户权限及团队，不调用组织身份服务。
      await restore()
    } catch (failure) {
      error.value = failure instanceof Error ? failure.message : translate('账号密码登录失败')
    } finally {
      busy.value = false
    }
  }
  async function clearPrivatePreview(ownerId?: string) {
    if (!ownerId) return
    try {
      // 身份先撤掉，页面同步失去写入资格，再清理账号隔离的私密预览和原请求。
      // 清理模块在退出时加载，避免登录首屏提前下载所有业务的恢复存储。
      const results = await Promise.allSettled([
        import('../workbench/deck-create-recovery').then(({ clearDeckCreateRecovery }) =>
          clearDeckCreateRecovery(ownerId)
        ),
        import('../workbench/topic-creation-recovery').then(({ clearTopicCreation }) =>
          clearTopicCreation(ownerId)
        ),
        import('../workbench/deck-lifecycle-recovery').then(({ clearDeckLifecycleRecovery }) =>
          clearDeckLifecycleRecovery(ownerId)
        ),
        import('../knowledge/image-search-recovery').then(({ clearImageSearchRecovery }) =>
          clearImageSearchRecovery(ownerId)
        ),
        import('../knowledge/source-policy-recovery').then(({ clearSourcePolicyRecovery }) =>
          clearSourcePolicyRecovery(ownerId)
        ),
        import('../knowledge/knowledge-command-recovery').then(({ clearKnowledgeCommands }) =>
          clearKnowledgeCommands(ownerId)
        ),
        import('../knowledge/knowledge-create-recovery').then(({ clearKnowledgeCreations }) =>
          clearKnowledgeCreations(ownerId)
        ),
        import('../tasks/task-command-recovery').then(({ clearTaskControls }) =>
          clearTaskControls(ownerId)
        ),
        import('../tasks/schedule-create-recovery').then(({ clearScheduleCreation }) =>
          clearScheduleCreation(ownerId)
        ),
        import('../knowledge/source-upload-recovery').then(({ clearSourceUploads }) =>
          clearSourceUploads(ownerId)
        ),
        Promise.resolve().then(() => clearChatRecovery(ownerId)),
        import('../authoring/authoring-recovery').then(({ clearAuthoringRecovery }) =>
          clearAuthoringRecovery(ownerId)
        ),
        import('../authoring/preview-recovery').then(({ clearPreviewRecovery }) =>
          clearPreviewRecovery(ownerId)
        ),
        import('../authoring/quality-check-recovery').then(({ clearQualityCheckRecovery }) =>
          clearQualityCheckRecovery(ownerId)
        ),
        import('../editor/editor-recovery').then(({ clearEditorRecovery }) =>
          clearEditorRecovery(ownerId)
        ),
        import('../templates/template-import-recovery').then(({ removeTemplateImport }) =>
          removeTemplateImport(ownerId)
        ),
        import('../templates/template-catalog-recovery').then(({ clearTemplateCatalogRecovery }) =>
          clearTemplateCatalogRecovery(ownerId)
        ),
        import('../templates/template-edit-save').then(({ clearTemplateEdits }) =>
          clearTemplateEdits(ownerId)
        ),
        import('../exports/export-recovery').then(({ clearExportRecovery }) =>
          clearExportRecovery(ownerId)
        ),
        import('../exports/deck-import-recovery').then(({ clearDeckImports }) =>
          clearDeckImports(ownerId)
        ),
      ])
      if (results.some((result) => result.status === 'rejected'))
        throw new Error(translate('本地缓存清理失败'))
    } catch {
      error.value = translate('已退出登录，但本地页面预览缓存未能完全清理，请检查浏览器存储。')
    }
  }
  return {
    me,
    ready,
    busy,
    error,
    workspaces,
    activeScope,
    setWorkspaceScope,
    workspaceCursor,
    moreWorkspaces,
    restore,
    verify,
    login,
    loginLocal,
    logout,
  }
})
