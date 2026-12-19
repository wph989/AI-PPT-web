import { translate } from './messages'
import { computed, reactive, ref } from 'vue'
import type { Permission, PermissionList, Role, RoleInput, RoleList } from '@aippt/protocol/types'
import { api } from '../shared/api'
import { cursorQuery, readAllPages } from './cursor-pages'
import { useSession } from './session'
import type { IdentityPage } from './use-identity-page'

export function useRoleDirectory(page: IdentityPage) {
  const session = useSession()
  const canManage = computed(() => !!session.me?.platformActions.includes('platform.roles.manage'))
  const roles = ref<Role[]>([])
  const roleCursor = ref<string | null>(null)
  const total = ref<number | null>(null)
  const pageIndex = ref(0)
  const limit = ref(10)
  const query = ref('')
  const scope = ref('')
  let cursors: (string | null)[] = [null]

  const permissions = ref<Permission[]>([])
  const ready = ref(false)

  function clear() {
    roles.value = []
    roleCursor.value = null
    total.value = null
    pageIndex.value = 0
    cursors = [null]
    permissions.value = []
    ready.value = false
  }

  function buildRolesQuery(cursor: string | null) {
    const params = new URLSearchParams({ limit: String(limit.value) })
    if (query.value.trim()) params.set('query', query.value.trim())
    if (scope.value) params.set('scope', scope.value)
    if (cursor) params.set('cursor', cursor)
    return `?${params}`
  }

  const readRoles = async (cursor: string | null = null) =>
    (await api.request<RoleList>(`/roles${buildRolesQuery(cursor)}`, { schema: 'RoleList' })).data

  function applyRolePage(data: RoleList) {
    roles.value = data.items
    roleCursor.value = data.nextCursor
    total.value = data.totalCount ?? null
  }

  async function loadCurrentPage() {
    const activeCursor = cursors[pageIndex.value] ?? null
    const data = await readRoles(activeCursor)
    if (!data.items.length && pageIndex.value > 0) {
      pageIndex.value = 0
      cursors = [null]
      return loadCurrentPage()
    }
    applyRolePage(data)
  }

  page.watchAccess({
    clear,
    async read(current) {
      if (!canManage.value) {
        clear()
        return
      }
      try {
        const activeCursor = cursors[pageIndex.value] ?? null
        const [first, catalog] = await Promise.all([
          readRoles(activeCursor),
          readAllPages<Permission>(
            async (cursor) =>
              (
                await api.request<PermissionList>(`/permissions${cursorQuery(cursor)}`, {
                  schema: 'PermissionList',
                })
              ).data
          ),
        ])
        if (!current()) return
        applyRolePage(first)
        permissions.value = catalog
        ready.value = true
      } catch (failure) {
        if (current()) clear()
        throw failure
      }
    },
  })

  async function search(nextQuery: string, nextScope: string) {
    query.value = nextQuery.trim()
    scope.value = nextScope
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
    if (!roleCursor.value) return
    cursors[pageIndex.value + 1] = roleCursor.value
    pageIndex.value++
    await page.run(loadCurrentPage)
  }

  async function create(input: RoleInput, created: () => void) {
    if (!ready.value) return
    const body: RoleInput = { ...input, permissionIds: [...input.permissionIds] }
    const key = crypto.randomUUID()
    await page.create({
      blocked: () => (canManage.value ? '' : translate('identity.roleCreateDenied')),
      send: () =>
        api.request<Role>('/roles', {
          method: 'POST',
          body,
          idempotencyKey: key,
          schema: 'Role',
        }),
      async done() {
        created()
        page.setNotice(() => translate('identity.roleCreated'))
        pageIndex.value = 0
        cursors = [null]
        applyRolePage(await readRoles())
      },
    })
  }

  const permissionNames = computed(
    () => new Map(permissions.value.map((permission) => [permission.id, permission.name]))
  )
  const actionNames = computed(
    () => new Map(permissions.value.map((permission) => [permission.code, permission.name]))
  )

  return reactive({
    canManage,
    roles,
    roleCursor,
    total,
    pageIndex,
    limit,
    query,
    scope,
    permissions,
    ready,
    allRoles: computed(() =>
      ready.value && !roleCursor.value && !query.value && !scope.value && pageIndex.value === 0
        ? roles.value
        : null
    ),
    search,
    resize,
    firstPage,
    previous,
    next,
    create,
    permissionName: (id: string) => permissionNames.value.get(id) ?? id,
    actionLabel: (code: string) => actionNames.value.get(code) ?? code,
  })
}
export type RoleDirectory = ReturnType<typeof useRoleDirectory>
