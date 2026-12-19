import { translate } from './messages'
import { computed, reactive, ref } from 'vue'
import type { PlatformUserStatus, PlatformUserStatusList } from '@aippt/protocol/types'
import { api, isOutcomeUnknown } from '../shared/api'
import { useSession } from './session'
import type { IdentityPage } from './use-identity-page'

export function usePlatformUsers(page: IdentityPage) {
  const session = useSession()
  const has = (action: string) => !!session.me?.platformActions.includes(action)
  const canRead = computed(() => has('platform.identity.read'))
  const canManage = computed(() => has('platform.identity.manage'))
  const canAssignRoles = computed(
    () => has('platform.users.manage') && has('platform.roles.manage')
  )

  const items = ref<PlatformUserStatus[]>([])
  const cursor = ref<string | null>(null)
  const total = ref<number | null>(null)
  const pageIndex = ref(0)
  const limit = ref(10)
  const query = ref('')
  const status = ref('')
  let cursors: (string | null)[] = [null]

  function clear() {
    items.value = []
    cursor.value = null
    total.value = null
    pageIndex.value = 0
    cursors = [null]
  }

  function buildQuery(from: string | null) {
    const params = new URLSearchParams({ limit: String(limit.value) })
    if (query.value.trim()) params.set('query', query.value.trim())
    if (status.value) params.set('status', status.value)
    if (from) params.set('cursor', from)
    return `?${params}`
  }

  const readPage = async (from: string | null = null) =>
    (
      await api.request<PlatformUserStatusList>(`/platform/users${buildQuery(from)}`, {
        schema: 'PlatformUserStatusList',
      })
    ).data

  const readUser = (id: string) =>
    api.request<PlatformUserStatus>(`/platform/users/${id}`, { schema: 'PlatformUserStatus' })

  function replace(user: PlatformUserStatus) {
    items.value = items.value.map((item) => (item.id === user.id ? user : item))
  }

  async function loadCurrentPage() {
    const activeCursor = cursors[pageIndex.value] ?? null
    const data = await readPage(activeCursor)
    if (!data.items.length && pageIndex.value > 0) {
      pageIndex.value = 0
      cursors = [null]
      return loadCurrentPage()
    }
    items.value = data.items
    cursor.value = data.nextCursor
    total.value = data.totalCount ?? null
  }

  page.watchAccess({
    clear,
    async read(current) {
      if (!canRead.value) {
        clear()
        return
      }
      try {
        const activeCursor = cursors[pageIndex.value] ?? null
        const first = await readPage(activeCursor)
        if (!current()) return
        items.value = first.items
        cursor.value = first.nextCursor
        total.value = first.totalCount ?? null
      } catch (failure) {
        if (current()) clear()
        throw failure
      }
    },
  })

  async function search(nextQuery: string, nextStatus: string) {
    query.value = nextQuery.trim()
    status.value = nextStatus
    pageIndex.value = 0
    cursors = [null]
    await page.run(loadCurrentPage)
  }

  async function resize(nextLimit: number) {
    limit.value = nextLimit
    pageIndex.value = 0
    cursors = [null]
    await page.run(loadCurrentPage)
  }

  async function firstPage() {
    if (pageIndex.value === 0) return
    pageIndex.value = 0
    await page.run(loadCurrentPage)
  }

  async function previous() {
    if (pageIndex.value === 0) return
    pageIndex.value--
    await page.run(loadCurrentPage)
  }

  async function next() {
    if (!cursor.value) return
    cursors[pageIndex.value + 1] = cursor.value
    pageIndex.value++
    await page.run(loadCurrentPage)
  }

  async function toggle(user: PlatformUserStatus, reason: string) {
    if (page.uncertain || !reason) return
    await page.run(async () => {
      const latest = await readUser(user.id)
      if (latest.data.status !== user.status) {
        replace(latest.data)
        throw new Error(translate('identity.accountChanged'))
      }
      if (!latest.etag) throw new Error(translate('identity.accountRevisionMissing'))
      const nextStatus = user.status === 'active' ? 'disabled' : 'active'
      let updated: PlatformUserStatus
      try {
        updated = (
          await api.request<PlatformUserStatus>(`/platform/users/${user.id}`, {
            method: 'PATCH',
            body: { status: nextStatus, reason },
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
              if (now.status !== nextStatus) return translate('identity.accountStatusDifferent')
              return translate('identity.accountStatusConfirmed')
            },
          }
        throw failure
      }
      replace(updated)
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

  return reactive({
    canRead,
    canManage,
    canAssignRoles,
    items,
    cursor,
    total,
    pageIndex,
    limit,
    query,
    status,
    search,
    resize,
    firstPage,
    previous,
    next,
    toggle,
    rename,
  })
}
export type PlatformUsers = ReturnType<typeof usePlatformUsers>
