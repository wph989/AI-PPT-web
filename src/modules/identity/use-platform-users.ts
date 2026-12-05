import { translate } from './messages'
import { computed, reactive, ref } from 'vue'
import type { PlatformUserStatus, PlatformUserStatusList } from '@aippt/protocol/types'
import { api, isOutcomeUnknown } from '../shared/api'
import { appendPage, cursorQuery } from './cursor-pages'
import { useSession } from './session'
import type { IdentityPage } from './use-identity-page'

/** 系统账号列表与账号启停。只对有账号查看权限的账号读取，失去权限即清空。 */
export function usePlatformUsers(page: IdentityPage) {
  const session = useSession()
  const has = (action: string) => !!session.me?.platformActions.includes(action)
  const canRead = computed(() => has('platform.identity.read')),
    canManage = computed(() => has('platform.identity.manage')),
    /** 给账号分配角色，还要能读到角色目录。 */
    canAssignRoles = computed(() => has('platform.users.manage') && has('platform.roles.manage'))
  const items = ref<PlatformUserStatus[]>([]),
    cursor = ref<string | null>(null)

  function clear() {
    items.value = []
    cursor.value = null
  }
  const readPage = async (from: string | null = null) =>
    (
      await api.request<PlatformUserStatusList>(`/platform/users${cursorQuery(from)}`, {
        schema: 'PlatformUserStatusList',
      })
    ).data
  const readUser = (id: string) =>
    api.request<PlatformUserStatus>(`/platform/users/${id}`, { schema: 'PlatformUserStatus' })
  function replace(user: PlatformUserStatus) {
    items.value = items.value.map((item) => (item.id === user.id ? user : item))
  }
  page.watchAccess({
    clear,
    async read(current) {
      if (!canRead.value) {
        clear()
        return
      }
      try {
        const first = await readPage()
        if (!current()) return
        items.value = first.items
        cursor.value = first.nextCursor
      } catch (failure) {
        if (current()) clear()
        throw failure
      }
    },
  })

  async function more() {
    const from = cursor.value
    if (!from) return
    await page.run(async () => {
      const next = await readPage(from)
      items.value = appendPage(items.value, next.items, (user) => user.id)
      cursor.value = next.nextCursor
    })
  }
  /**
   * 启用或停用账号。applied 在变更确认生效后调用（包括结果未知后核对一致），用来清空本次填写的原因。
   * 结果未知时不重发：留下待核对的变更，由用户先读当前状态。
   */
  async function toggle(user: PlatformUserStatus, reason: string, applied: () => void) {
    if (page.uncertain || !reason) return
    await page.run(async () => {
      const latest = await readUser(user.id)
      // 列表里的状态已经过期时让用户重新确认目标，不能把新版本和过期列表上的反向动作拼在一起提交。
      if (latest.data.status !== user.status) {
        replace(latest.data)
        throw new Error(translate('identity.accountChanged'))
      }
      if (!latest.etag) throw new Error(translate('identity.accountRevisionMissing'))
      const status = user.status === 'active' ? 'disabled' : 'active'
      let updated: PlatformUserStatus
      try {
        updated = (
          await api.request<PlatformUserStatus>(`/platform/users/${user.id}`, {
            method: 'PATCH',
            // 原因来自管理员本次填写，不用固定文案代替。
            body: { status, reason },
            etag: latest.etag,
            schema: 'PlatformUserStatus',
          })
        ).data
      } catch (failure) {
        if (isOutcomeUnknown(failure))
          page.uncertain = {
            get label() {
              return translate('identity.accountStatusChange')
            },
            blocked: () => (canRead.value ? '' : translate('identity.accountReadDenied')),
            async verify() {
              const now = (await readUser(user.id)).data
              replace(now)
              if (now.status !== status) return translate('identity.accountStatusDifferent')
              applied()
              return translate('identity.accountStatusConfirmed')
            },
          }
        throw failure
      }
      replace(updated)
      applied()
      page.setNotice(() => translate('identity.accountStatusUpdated'))
    })
  }
  async function rename(user: PlatformUserStatus, displayName: string) {
    const trimmed = displayName.trim()
    if (page.uncertain || !trimmed) return
    await page.run(async () => {
      const latest = await readUser(user.id)
      if (!latest.etag) throw new Error(translate('identity.accountRevisionMissing'))
      const updated = (
        await api.request<PlatformUserStatus>(`/platform/users/${user.id}`, {
          method: 'PATCH',
          body: { displayName: trimmed },
          etag: latest.etag,
          schema: 'PlatformUserStatus',
        })
      ).data
      replace(updated)
      page.setNotice(() => translate('identity.accountNameUpdated'))
    })
  }

  return reactive({ canRead, canManage, canAssignRoles, items, cursor, more, toggle, rename })
}
export type PlatformUsers = ReturnType<typeof usePlatformUsers>
