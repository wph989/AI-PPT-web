import { translate } from './messages'
import { computed, nextTick, onDeactivated, onUnmounted, reactive, ref, shallowRef } from 'vue'
import type {
  Membership,
  MembershipList,
  Role,
  RoleList,
  Workspace,
  WorkspaceList,
} from '@aippt/protocol/types'
import { api, ApiError, isForbidden, isOutcomeUnknown } from '../shared/api'
import { appendPage, cursorQuery, readAllPages } from './cursor-pages'
import { useSession } from './session'
import type { CreateCommand, IdentityPage } from './use-identity-page'
import type { RoleDirectory } from './use-role-directory'

/**
 * 团队列表上的操作，以及选中团队的成员快照（成员和这个团队允许分配的角色）。
 * 表单填写、候选查找和成员编辑属于成员面板自己，这里只保留随授权核对重读的内容。
 */
export function useTeamMembers(page: IdentityPage, directory: RoleDirectory) {
  const session = useSession()
  const workspaces = ref<Workspace[]>([])
  const workspaceCursor = ref<string | null>(null)
  const current = shallowRef<Workspace | null>(null)
  /** 每次选中团队加一：成员面板随之换成新实例，面板里的表单、候选和成员编辑一并丢弃。 */
  const opening = ref(0)
  const members = ref<Membership[]>([]),
    memberCursor = ref<string | null>(null),
    assignableRoles = ref<Role[]>([]),
    loading = ref(false),
    /** 成员和可分配角色都已读到，可以进行成员操作。 */
    ready = ref(false),
    /** 快照没有读到的原因：显示在成员面板里，并提供原位重读。 */
    loadError = ref(''),
    /** 成员面板里有结果待核对的修改时，不能换团队的原因。 */
    lock = ref('')
  const addCommand = shallowRef<CreateCommand<unknown> | null>(null)
  let request = 0

  const canManageMembers = computed(() => {
    const actions = current.value?.actions ?? []
    return (
      actions.includes('workspace.members.manage') && actions.includes('workspace.roles.assign')
    )
  })
  const canManageTeam = computed(() => !!current.value?.actions.includes('workspace.manage'))
  const canCreate = computed(() => !!session.me?.personalActions.includes('workspace.create'))
  const roleNames = computed(
    () =>
      new Map([...assignableRoles.value, ...directory.roles].map((role) => [role.id, role.name]))
  )
  /** 现在不能换团队的原因；可以换时为空。 */
  const switchReason = computed(() => {
    if (lock.value) return lock.value
    if (page.pendingCreate) return translate('identity.pendingCreateReason')
    return page.busy ? translate('identity.busy') : ''
  })

  const readWorkspace = (id: string) =>
    api.request<Workspace>(`/workspaces/${id}?includeDisabled=true`, {
      workspaceId: id,
      schema: 'Workspace',
    })
  async function fetchAllWorkspaces(cursor: string | null = null) {
    return (
      await api.request<WorkspaceList>(
        `/workspaces?includeDisabled=true${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
        { schema: 'WorkspaceList' }
      )
    ).data
  }
  async function readWorkspaceAny(id: string): Promise<{ data: Workspace; etag: string }> {
    const response = await readWorkspace(id)
    return { data: response.data, etag: response.etag ?? `"${response.data.revision}"` }
  }
  const memberPath = (teamId: string, userId: string) => `/workspaces/${teamId}/members/${userId}`
  function forget(id: string) {
    if (session.activeScope === id) session.setWorkspaceScope('personal')
    workspaces.value = workspaces.value.filter((team) => team.id !== id)
    session.workspaces = session.workspaces.filter((team) => team.id !== id)
  }
  function clearSnapshot() {
    members.value = []
    memberCursor.value = null
    assignableRoles.value = []
    ready.value = false
  }
  /** 收起选中的团队，作废在途读取。 */
  function close() {
    request++
    current.value = null
    clearSnapshot()
    loading.value = false
    loadError.value = ''
    lock.value = ''
  }
  /**
   * 读取团队的成员和可分配角色。两者属于同一份快照：迟到的旧响应不能覆盖新的选择。
   * keep 为 true 时读到之前保留已经显示的成员。返回是否读到；读不到时抛出。
   */
  async function readSnapshot(team: Workspace, keep = false) {
    const turn = ++request
    current.value = team
    if (!keep) clearSnapshot()
    if (team.status === 'disabled') {
      loadError.value = ''
      loading.value = false
      return true
    }
    loading.value = true
    try {
      const [list, roles] = await Promise.all([
        api.request<MembershipList>(`/workspaces/${team.id}/members`, {
          workspaceId: team.id,
          schema: 'MembershipList',
        }),
        team.actions.includes('workspace.roles.assign')
          ? readAllPages<Role>(
              async (cursor) =>
                (
                  await api.request<RoleList>(
                    `/workspaces/${team.id}/assignable-roles${cursorQuery(cursor)}`,
                    { workspaceId: team.id, schema: 'RoleList' }
                  )
                ).data
            )
          : [],
      ])
      if (turn !== request) return false
      members.value = list.data.items
      memberCursor.value = list.data.nextCursor
      assignableRoles.value = roles
      ready.value = true
      loadError.value = ''
      return true
    } catch (failure) {
      if (turn !== request) return false
      clearSnapshot()
      throw failure
    } finally {
      if (turn === request) loading.value = false
    }
  }
  /** 读取快照；读不到时把原因留在成员面板里，由用户原位重读。 */
  async function load(team: Workspace, keep = false) {
    loadError.value = ''
    try {
      return await readSnapshot(team, keep)
    } catch (failure) {
      loadError.value =
        failure instanceof Error ? failure.message : translate('identity.teamMembersReadFailed')
      return false
    }
  }
  page.watchAccess({
    clear() {
      clearSnapshot()
      workspaces.value = []
      workspaceCursor.value = null
    },
    async read(valid) {
      try {
        const first = await fetchAllWorkspaces()
        if (!valid()) return
        workspaces.value = first.items
        workspaceCursor.value = first.nextCursor
      } catch (failure) {
        if (!valid()) return
        workspaces.value = [...session.workspaces]
        workspaceCursor.value = session.workspaceCursor
        if (isForbidden(failure)) return
      }
      const team = current.value
      if (!team) return
      let fresh: Workspace
      try {
        fresh = (await readWorkspaceAny(team.id)).data
      } catch (failure) {
        if (!valid()) return
        if (!isForbidden(failure)) throw failure
        // 团队已对当前账号不可见：收起面板，并从团队列表里去掉。
        close()
        forget(team.id)
        return
      }
      // 只换授权快照；面板里的草稿、版本和待核对的请求留在原处继续。
      if (valid() && current.value?.id === team.id) await readSnapshot(fresh, true)
    },
  })

  /** 选中团队；再选一次同一个团队即重新打开。 */
  async function select(team: Workspace) {
    if (page.blocked || switchReason.value) return
    opening.value++
    await load(team)
  }
  async function reload() {
    if (current.value && !loading.value) await load(current.value)
  }
  /** 新建团队。created 在创建确认后调用（包括结果未知后的重试），用来清空表单。 */
  async function create(name: string, created: () => void) {
    if (!name) return
    const body = { name },
      key = crypto.randomUUID()
    await page.create({
      blocked: () => (canCreate.value ? '' : translate('identity.teamCreateDenied')),
      send: () =>
        api.request<Workspace>('/workspaces', {
          method: 'POST',
          body,
          idempotencyKey: key,
          schema: 'Workspace',
        }),
      async done(result) {
        created()
        page.setNotice(() => translate('identity.teamCreated'))
        await session.restore()
        workspaces.value = appendPage(workspaces.value, [result.data], (item) => item.id)
        opening.value++
        await load(result.data)
      },
    })
  }
  async function moreWorkspaces() {
    const cursor = workspaceCursor.value
    if (!cursor) return
    await page.run(async () => {
      const next = await fetchAllWorkspaces(cursor)
      workspaces.value = appendPage(workspaces.value, next.items, (item) => item.id)
      workspaceCursor.value = next.nextCursor
    })
  }
  /** 修改选中团队的名称；返回是否已保存。 */
  function rename(name: string) {
    const team = current.value
    if (!team || !name) return Promise.resolve(false)
    return page.run(async () => {
      const latest = await readWorkspaceAny(team.id)
      const updated = (
        await api.request<Workspace>(`/workspaces/${team.id}`, {
          method: 'PATCH',
          workspaceId: team.id,
          etag: latest.etag,
          body: { name },
          schema: 'Workspace',
        })
      ).data
      workspaces.value = workspaces.value.map((item) => (item.id === updated.id ? updated : item))
      session.workspaces = session.workspaces.map((item) =>
        item.id === updated.id ? updated : item
      )
      if (current.value?.id === updated.id) current.value = updated
      page.setNotice(() => translate('identity.teamNameSaved'))
    })
  }
  function toggleStatus(targetStatus: 'disabled' | 'active') {
    const team = current.value
    if (!team || !canManageTeam.value) return Promise.resolve(false)
    return page.run(async () => {
      const latest = await readWorkspaceAny(team.id)
      const updated = (
        await api.request<Workspace>(`/workspaces/${team.id}`, {
          method: 'PATCH',
          workspaceId: team.id,
          etag: latest.etag,
          body: { status: targetStatus },
          schema: 'Workspace',
        })
      ).data
      workspaces.value = workspaces.value.map((item) => (item.id === updated.id ? updated : item))
      if (current.value?.id === updated.id) {
        current.value = updated
        await readSnapshot(updated, false)
      }
      await session.restore()
      page.setNotice(() =>
        targetStatus === 'disabled'
          ? translate('identity.teamDisabled')
          : translate('identity.teamEnabled')
      )
    })
  }
  function removeTeam() {
    const team = current.value
    if (!team || !canManageTeam.value) return Promise.resolve(false)
    return page.run(async () => {
      const latest = await readWorkspaceAny(team.id)
      await api.request(`/workspaces/${team.id}`, {
        method: 'DELETE',
        workspaceId: team.id,
        etag: latest.etag,
      })
      close()
      forget(team.id)
      page.setNotice(() => translate('identity.emptyTeamDeleted'))
    })
  }
  async function more() {
    const team = current.value,
      cursor = memberCursor.value
    if (!team || !cursor) return
    const turn = request
    await page.run(async () => {
      const next = (
        await api.request<MembershipList>(`/workspaces/${team.id}/members${cursorQuery(cursor)}`, {
          workspaceId: team.id,
          schema: 'MembershipList',
        })
      ).data
      if (turn !== request) return
      members.value = appendPage(members.value, next.items, (member) => member.userId)
      memberCursor.value = next.nextCursor
    })
  }
  /** 把已有账号加入选中的团队。added 在添加确认后调用（包括结果未知后的重试），用来清空表单。 */
  async function add(userId: string, roleIds: string[], added: () => void) {
    const team = current.value
    if (!team || !ready.value || !canManageMembers.value || !userId) return
    const body = { userId, roleIds: [...roleIds] },
      key = crypto.randomUUID()
    const command: CreateCommand<unknown> = {
      blocked() {
        if (current.value?.id !== team.id) return translate('identity.addTeamUnavailable')
        return canManageMembers.value ? '' : translate('identity.memberAddDenied')
      },
      send: () =>
        api.request<Membership>(`/workspaces/${team.id}/members`, {
          method: 'POST',
          body,
          idempotencyKey: key,
          workspaceId: team.id,
          schema: 'Membership',
        }),
      async done() {
        added()
        page.setNotice(() => translate('identity.memberAdded'))
        if (current.value?.id === team.id) await load(current.value, true)
      },
    }
    addCommand.value = command
    await page.create(command)
  }
  /**
   * 把成员移出选中的团队；返回是否已确认移除。
   * 结果未知时不重发：留下待核对的变更，由用户先读当前状态。
   */
  function remove(member: Membership) {
    const team = current.value
    if (!team || page.uncertain || !ready.value || member.workspaceId !== team.id)
      return Promise.resolve(false)
    return page.run(async () => {
      const path = memberPath(team.id, member.userId)
      const latest = await api.request<Membership>(path, {
        workspaceId: team.id,
        schema: 'Membership',
      })
      if (!latest.etag) throw new Error(translate('identity.memberRevisionMissing'))
      try {
        await api.request(path, { method: 'DELETE', workspaceId: team.id, etag: latest.etag })
      } catch (failure) {
        if (isOutcomeUnknown(failure))
          page.uncertain = {
            get label() {
              return translate('identity.memberRemoval')
            },
            blocked() {
              if (current.value?.id !== team.id) return translate('identity.returnToTeam')
              return canManageMembers.value ? '' : translate('identity.memberReadDenied')
            },
            async verify() {
              try {
                await api.request<Membership>(path, { workspaceId: team.id, schema: 'Membership' })
                return translate('identity.memberStillExists')
              } catch (inner) {
                if (!(inner instanceof ApiError) || inner.status !== 404) throw inner
                members.value = members.value.filter((item) => item.userId !== member.userId)
                return translate('identity.memberRemovalConfirmed')
              }
            },
          }
        throw failure
      }
      if (member.userId === session.me?.user.id)
        await selfChanged(team.id, translate('identity.memberRemovedPeriod'))
      else {
        page.setNotice(() => translate('identity.memberRemoved'))
        await load(current.value ?? team, true)
      }
    })
  }
  /**
   * 当前账号在这个团队里的成员身份变了（换了角色、被停用或被移除）：
   * 先收起按旧授权读到的内容，再重读会话和团队；仍能访问就重新打开，否则从团队列表里去掉。
   * 须在占用页面的操作里调用。
   */
  async function selfChanged(workspaceId: string, message: string) {
    const ownerId = session.me?.user.id
    close()
    page.setNotice(() => message)
    await nextTick()
    // 面板连同刚才操作的控件一起收起了：让键盘用户落在页标题上。
    if (document.activeElement === document.body) document.getElementById('identity-title')?.focus()
    await session.restore()
    if (!ownerId || session.me?.user.id !== ownerId) return
    let team: Workspace
    try {
      team = (await readWorkspace(workspaceId)).data
    } catch (failure) {
      // 写入已经确认；之后的权限读取失败不能改报成变更结果未知，也不恢复旧的管理入口。
      if (isForbidden(failure)) {
        forget(workspaceId)
        page.setNotice(() => translate('{value1}当前账号已无此团队访问权限。', { value1: message }))
      } else
        page.error =
          failure instanceof Error ? failure.message : translate('identity.teamPermissionsFailed')
      return
    }
    opening.value++
    await load(team)
  }

  function invalidate() {
    request++
    loading.value = false
  }
  onDeactivated(invalidate)
  onUnmounted(invalidate)

  return reactive({
    workspaces,
    workspaceCursor,
    current,
    opening,
    members,
    memberCursor,
    assignableRoles,
    loading,
    ready,
    loadError,
    canManageMembers,
    canManageTeam,
    canCreate,
    switchReason,
    /** 这次添加成员的结果还没有确认。 */
    addPending: computed(() => !!addCommand.value && page.pendingCreate === addCommand.value),
    /** 角色标识对应的名称；读不到时原样显示标识。 */
    roleName: (id: string) => roleNames.value.get(id) ?? id,
    /** 成员面板上报不能换团队的原因；空串表示可以换。 */
    hold: (reason: string) => {
      lock.value = reason
    },
    /** 列表里的某位成员有了新状态：原位替换，不重读。 */
    replaceMember: (member: Membership) => {
      members.value = members.value.map((item) => (item.userId === member.userId ? member : item))
    },
    select,
    reload,
    create,
    moreWorkspaces,
    rename,
    toggleStatus,
    removeTeam,
    more,
    add,
    remove,
    selfChanged,
  })
}
export type TeamMembers = ReturnType<typeof useTeamMembers>
