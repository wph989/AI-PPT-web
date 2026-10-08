import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { LoginContext, LoginRedirect, Me, WorkspaceList } from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'

export const useSession = defineStore('product-session', () => {
  const me = ref<Me | null>(null),
    ready = ref(false),
    busy = ref(false),
    error = ref('')
  const workspaces = ref<WorkspaceList['items']>([])
  async function restore() {
    error.value = ''
    try {
      me.value = (await api.request<Me>('/me', { schema: 'Me' })).data
      api.csrfToken = me.value.csrfToken
      workspaces.value = (
        await api.request<WorkspaceList>('/workspaces', { schema: 'WorkspaceList' })
      ).data.items
    } catch (failure) {
      if (!(failure instanceof ApiError) || failure.status !== 401)
        error.value = failure instanceof Error ? failure.message : '会话读取失败'
      me.value = null
      api.csrfToken = ''
    } finally {
      ready.value = true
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
    busy.value = true
    try {
      const result = (
        await api.request<{ endSessionUrl: string | null }>('/auth/logout', {
          method: 'POST',
          idempotencyKey: crypto.randomUUID(),
          schema: 'LogoutResult',
        })
      ).data
      me.value = null
      workspaces.value = []
      api.csrfToken = ''
      if (result.endSessionUrl) window.location.assign(result.endSessionUrl)
    } catch (failure) {
      error.value = failure instanceof Error ? failure.message : '退出失败'
    } finally {
      busy.value = false
    }
  }
  return { me, ready, busy, error, workspaces, restore, login, logout }
})
