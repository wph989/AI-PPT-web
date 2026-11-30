import { defineStore } from 'pinia'
import { ref } from 'vue'
import type {
  LoginContext,
  LoginRedirect,
  LocalLoginResult,
  Me,
  WorkspaceList,
} from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
import { clientRuntime } from '../shared/runtime-protocol'
import { clearDeckCreateRecovery } from '../workbench/deck-create-recovery'
import { clearDeckLifecycleRecovery } from '../workbench/deck-lifecycle-recovery'
import { clearImageSearchRecovery } from '../knowledge/image-search-recovery'
import { clearSourcePolicyRecovery } from '../knowledge/source-policy-recovery'
import { clearTopicCreation } from '../workbench/topic-creation-recovery'
import { clearKnowledgeCommands } from '../knowledge/knowledge-command-recovery'
import { clearKnowledgeCreations } from '../knowledge/knowledge-create-recovery'
import { clearTaskControls } from '../tasks/task-command-recovery'
import { clearScheduleCreation } from '../tasks/schedule-create-recovery'
import { clearAuthoringRecovery } from '../authoring/authoring-recovery'
import { removeTemplateImport } from '../templates/template-import-recovery'

export const useSession = defineStore('product-session', () => {
  const me = ref<Me | null>(null),
    ready = ref(false),
    busy = ref(false),
    error = ref('')
  const workspaces = ref<WorkspaceList['items']>([])
  const workspaceCursor = ref<string | null>(null)
  let logoutKey: string | null = null
  let sessionRead = 0,
    teamRead = 0
  function readFailed(failure: unknown) {
    // 保留已挂载编辑器，让协议阻断流程先完成本地落盘。
    if (clientRuntime.state.blocked) return
    if (!(failure instanceof ApiError) || failure.status !== 401)
      error.value = failure instanceof Error ? failure.message : '会话读取失败'
    me.value = null
    workspaces.value = []
    workspaceCursor.value = null
    api.csrfToken = ''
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
        // 先撤下旧权限对应的团队，避免切换账号或撤权时同步监听器读到过期资源。
        workspaces.value = []
        workspaceCursor.value = null
      }
      me.value = data
      api.csrfToken = data.csrfToken
      if (!changed && !refreshTeams) return
      teams = ++teamRead
      const available = (
        await api.request<WorkspaceList>('/workspaces', { schema: 'WorkspaceList' })
      ).data
      if (teams !== teamRead || me.value?.user.id !== data.user.id) return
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
      const page = (
        await api.request<WorkspaceList>(`/workspaces?cursor=${encodeURIComponent(cursor)}`, {
          schema: 'WorkspaceList',
        })
      ).data
      if (teams !== teamRead || cursor !== workspaceCursor.value) return
      workspaces.value.push(...page.items)
      workspaceCursor.value = page.nextCursor
    } catch (failure) {
      if (teams === teamRead)
        error.value = failure instanceof Error ? failure.message : '团队列表读取失败'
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
          body: { returnPath: '/', loginCsrfToken: context.loginCsrfToken },
        })
      ).data
      window.location.assign(redirect.redirectUrl)
    } catch (failure) {
      error.value = failure instanceof Error ? failure.message : '登录启动失败'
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
      error.value = failure instanceof Error ? failure.message : '退出失败'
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
      error.value = failure instanceof Error ? failure.message : '账号密码登录失败'
    } finally {
      busy.value = false
    }
  }
  async function clearPrivatePreview(ownerId?: string) {
    if (!ownerId) return
    try {
      // 身份先撤掉，页面同步失去写入资格，再清理账号隔离的私密预览和原请求。
      const results = await Promise.allSettled([
        Promise.resolve().then(() => clearDeckCreateRecovery(ownerId)),
        Promise.resolve().then(() => clearTopicCreation(ownerId)),
        Promise.resolve().then(() => clearDeckLifecycleRecovery(ownerId)),
        Promise.resolve().then(() => clearImageSearchRecovery(ownerId)),
        Promise.resolve().then(() => clearSourcePolicyRecovery(ownerId)),
        Promise.resolve().then(() => clearKnowledgeCommands(ownerId)),
        Promise.resolve().then(() => clearKnowledgeCreations(ownerId)),
        Promise.resolve().then(() => clearTaskControls(ownerId)),
        Promise.resolve().then(() => clearScheduleCreation(ownerId)),
        import('../knowledge/source-upload-recovery').then(({ clearSourceUploads }) =>
          clearSourceUploads(ownerId)
        ),
        Promise.resolve().then(() => clearAuthoringRecovery(ownerId)),
        import('../authoring/preview-recovery').then(({ clearPreviewRecovery }) =>
          clearPreviewRecovery(ownerId)
        ),
        import('../authoring/quality-check-recovery').then(({ clearQualityCheckRecovery }) =>
          clearQualityCheckRecovery(ownerId)
        ),
        import('../editor/editor-recovery').then(({ clearEditorRecovery }) =>
          clearEditorRecovery(ownerId)
        ),
        Promise.resolve().then(() => removeTemplateImport(ownerId)),
        import('../templates/template-catalog-recovery').then(({ clearTemplateCatalogRecovery }) =>
          clearTemplateCatalogRecovery(ownerId)
        ),
        import('../templates/template-edit-save').then(({ clearTemplateEdits }) =>
          clearTemplateEdits(ownerId)
        ),
        import('../templates/template-preview-recovery').then(({ clearTemplatePreviews }) =>
          clearTemplatePreviews(ownerId)
        ),
        import('../exports/export-recovery').then(({ clearExportRecovery }) =>
          clearExportRecovery(ownerId)
        ),
        import('../exports/deck-import-recovery').then(({ clearDeckImports }) =>
          clearDeckImports(ownerId)
        ),
      ])
      if (results.some((result) => result.status === 'rejected'))
        throw new Error('本地缓存清理失败')
    } catch {
      error.value = '已退出登录，但本地页面预览缓存未能完全清理，请检查浏览器存储。'
    }
  }
  return {
    me,
    ready,
    busy,
    error,
    workspaces,
    workspaceCursor,
    moreWorkspaces,
    restore,
    verify,
    login,
    loginLocal,
    logout,
  }
})
