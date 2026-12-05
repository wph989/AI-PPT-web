import { translate } from './messages'
import { computed, reactive, ref } from 'vue'
import type { Permission, PermissionList, Role, RoleInput, RoleList } from '@aippt/protocol/types'
import { api } from '../shared/api'
import { appendPage, cursorQuery, readAllPages } from './cursor-pages'
import { useSession } from './session'
import type { IdentityPage } from './use-identity-page'

/**
 * 平台的角色列表与权限目录。角色按页读取；权限目录要完整才能用来勾选和显示名称，一次读完。
 * 只对有角色管理权限的账号读取，失去权限即清空。
 */
export function useRoleDirectory(page: IdentityPage) {
  const session = useSession()
  const canManage = computed(() => !!session.me?.platformActions.includes('platform.roles.manage'))
  const roles = ref<Role[]>([]),
    roleCursor = ref<string | null>(null),
    permissions = ref<Permission[]>([]),
    /** 角色第一页和完整的权限目录都已读到。 */
    ready = ref(false)

  function clear() {
    roles.value = []
    roleCursor.value = null
    permissions.value = []
    ready.value = false
  }
  const readRoles = async (cursor: string | null = null) =>
    (await api.request<RoleList>(`/roles${cursorQuery(cursor)}`, { schema: 'RoleList' })).data
  function showFirstPage(first: RoleList) {
    roles.value = first.items
    roleCursor.value = first.nextCursor
  }
  page.watchAccess({
    clear,
    async read(current) {
      if (!canManage.value) {
        clear()
        return
      }
      try {
        const [first, catalog] = await Promise.all([
          readRoles(),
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
        showFirstPage(first)
        permissions.value = catalog
        ready.value = true
      } catch (failure) {
        if (current()) clear()
        throw failure
      }
    },
  })

  async function more() {
    const cursor = roleCursor.value
    if (!cursor) return
    await page.run(async () => {
      const next = await readRoles(cursor)
      roles.value = appendPage(roles.value, next.items, (role) => role.id)
      roleCursor.value = next.nextCursor
    })
  }
  /** 创建自定义角色。created 在创建确认后调用（包括结果未知后的重试），用来清空表单。 */
  async function create(input: RoleInput, created: () => void) {
    if (!ready.value) return
    const body: RoleInput = { ...input, permissionIds: [...input.permissionIds] },
      key = crypto.randomUUID()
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
        showFirstPage(await readRoles())
      },
    })
  }

  const permissionNames = computed(
      () => new Map(permissions.value.map((permission) => [permission.id, permission.name]))
    ),
    actionNames = computed(
      () => new Map(permissions.value.map((permission) => [permission.code, permission.name]))
    )

  return reactive({
    canManage,
    roles,
    roleCursor,
    permissions,
    ready,
    /** 已经读到全部角色时就是完整的角色目录，否则为 null。 */
    allRoles: computed(() => (ready.value && !roleCursor.value ? roles.value : null)),
    more,
    create,
    /** 权限标识对应的名称；目录里没有时原样显示标识。 */
    permissionName: (id: string) => permissionNames.value.get(id) ?? id,
    /** 权限代码对应的名称；目录里没有时原样显示代码。 */
    actionLabel: (code: string) => actionNames.value.get(code) ?? code,
  })
}
export type RoleDirectory = ReturnType<typeof useRoleDirectory>
