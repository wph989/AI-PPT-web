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
        throw new Error('账号状态已变化，已更新当前状态，请重新选择操作。')
      }
      if (!latest.etag) throw new Error('账号缺少修订回执，请刷新后重试。')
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
            label: '账号状态变更',
            blocked: () => (canRead.value ? '' : '当前账号已没有查看系统账号的权限，无法核对'),
            async verify() {
              const now = (await readUser(user.id)).data
              replace(now)
              if (now.status !== status) return '当前账号状态与发送目标不同，请重新选择操作。'
              applied()
              return '已核对：当前账号状态与发送目标一致。'
            },
          }
        throw failure
      }
      replace(updated)
      applied()
      page.notice = '账号状态已更新'
    })
  }
  async function rename(user: PlatformUserStatus, displayName: string) {
    const trimmed = displayName.trim()
    if (page.uncertain || !trimmed) return
    await page.run(async () => {
      const latest = await readUser(user.id)
      if (!latest.etag) throw new Error('账号缺少修订回执，请刷新后重试。')
      const updated = (
        await api.request<PlatformUserStatus>(`/platform/users/${user.id}`, {
          method: 'PATCH',
          body: { displayName: trimmed },
          etag: latest.etag,
          schema: 'PlatformUserStatus',
        })
      ).data
      replace(updated)
      page.notice = '账号姓名已更新'
    })
  }

  return reactive({ canRead, canManage, canAssignRoles, items, cursor, more, toggle, rename })
}
export type PlatformUsers = ReturnType<typeof usePlatformUsers>
