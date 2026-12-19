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

export function useTeamMembers(page: IdentityPage, directory: RoleDirectory) {
  const session = useSession()
  const workspaces = ref<Workspace[]>([])
  const current = shallowRef<Workspace | null>(null)
  const opening = ref(0)
  const members = ref<Membership[]>([])
  const memberCursor = ref<string | null>(null)
  const memberTotal = ref<number | null>(null)
  const memberPageIndex = ref(0)
  const memberLimit = ref(10)
  const memberQuery = ref('')
  const memberStatus = ref('')
  let memberCursors: (string | null)[] = [null]

  const assignableRoles = ref<Role[]>([])
  const loading = ref(false)
  const ready = ref(false)
  const loadError = ref('')
  const lock = ref('')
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

  function fetchAllWorkspaces(): Promise<Workspace[]> {
    return readAllPages<Workspace>(
      async (cursor) =>
        (
          await api.request<WorkspaceList>(
            `/workspaces?includeDisabled=true&limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
            { schema: 'WorkspaceList' }
          )
        ).data
    )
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
    memberTotal.value = null
    memberPageIndex.value = 0
    memberCursors = [null]
    assignableRoles.value = []
    ready.value = false
  }

  function close() {
    request++
    current.value = null
    memberQuery.value = ''
    memberStatus.value = ''
    clearSnapshot()
    loading.value = false
    loadError.value = ''
    lock.value = ''
  }

  function buildMembersQuery(cursor: string | null) {
    const params = new URLSearchParams({ limit: String(memberLimit.value) })
    if (memberQuery.value.trim()) params.set('query', memberQuery.value.trim())
    if (memberStatus.value) params.set('status', memberStatus.value)
    if (cursor) params.set('cursor', cursor)
    return `?${params}`
  }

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
      const cursor = memberCursors[memberPageIndex.value] ?? null
      const [list, roles] = await Promise.all([
        api.request<MembershipList>(`/workspaces/${team.id}/members${buildMembersQuery(cursor)}`, {
          workspaceId: team.id,
          schema: 'MembershipList',
        }),
        team.actions.includes('workspace.roles.assign')
          ? readAllPages<Role>(
              async (roleCur) =>
                (
                  await api.request<RoleList>(
                    `/workspaces/${team.id}/assignable-roles${cursorQuery(roleCur)}`,
                    { workspaceId: team.id, schema: 'RoleList' }
                  )
                ).data
            )
          : [],
      ])
      if (turn !== request) return false
      if (!list.data.items.length && memberPageIndex.value > 0) {
        memberPageIndex.value = 0
        memberCursors = [null]
        return readSnapshot(team, true)
      }
      members.value = list.data.items
      memberCursor.value = list.data.nextCursor
      memberTotal.value = list.data.totalCount ?? null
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
    },
    async read(valid) {
      try {
        const all = await fetchAllWorkspaces()
        if (!valid()) return
        workspaces.value = all
      } catch (failure) {
        if (!valid()) return
        workspaces.value = [...session.workspaces]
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
        close()
        forget(team.id)
        return
      }
      if (valid() && current.value?.id === team.id) await readSnapshot(fresh, true)
    },
  })

  async function select(team: Workspace) {
    if (page.blocked || switchReason.value) return
    opening.value++
    memberQuery.value = ''
    memberStatus.value = ''
    memberPageIndex.value = 0
    memberCursors = [null]
    await load(team)
  }

  async function reload() {
    if (current.value && !loading.value) await load(current.value, true)
  }

  async function searchMembers(query: string, status: string) {
    if (!current.value || loading.value) return
    memberQuery.value = query.trim()
    memberStatus.value = status
    memberPageIndex.value = 0
    memberCursors = [null]
    await load(current.value, true)
  }

  async function resizeMembers(size: number) {
    if (!current.value || loading.value) return
    memberLimit.value = size
    memberPageIndex.value = 0
    memberCursors = [null]
    await load(current.value, true)
  }

  async function firstMemberPage() {
    if (!current.value || loading.value || memberPageIndex.value === 0) return
    memberPageIndex.value = 0
    await load(current.value, true)
  }

  async function prevMemberPage() {
    if (!current.value || loading.value || memberPageIndex.value === 0) return
    memberPageIndex.value--
    await load(current.value, true)
  }

  async function nextMemberPage() {
    if (!current.value || loading.value || !memberCursor.value) return
    memberCursors[memberPageIndex.value + 1] = memberCursor.value
    memberPageIndex.value++
    await load(current.value, true)
  }

  async function create(name: string, created: () => void) {
    if (!name) return
    const body = { name }
    const key = crypto.randomUUID()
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
        memberQuery.value = ''
        memberStatus.value = ''
        memberPageIndex.value = 0
        memberCursors = [null]
        await load(result.data)
      },
    })
  }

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

  async function add(userId: string, roleIds: string[], added: () => void) {
    const team = current.value
    if (!team || !ready.value || !canManageMembers.value || !userId) return
    const body = { userId, roleIds: [...roleIds] }
    const key = crypto.randomUUID()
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

  async function selfChanged(workspaceId: string, message: string) {
    const ownerId = session.me?.user.id
    close()
    page.setNotice(() => message)
    await nextTick()
    if (document.activeElement === document.body) document.getElementById('identity-title')?.focus()
    await session.restore()
    if (!ownerId || session.me?.user.id !== ownerId) return
    let team: Workspace
    try {
      team = (await readWorkspace(workspaceId)).data
    } catch (failure) {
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
    current,
    opening,
    members,
    memberCursor,
    memberTotal,
    memberPageIndex,
    memberLimit,
    memberQuery,
    memberStatus,
    assignableRoles,
    loading,
    ready,
    loadError,
    canManageMembers,
    canManageTeam,
    canCreate,
    switchReason,
    addPending: computed(() => !!addCommand.value && page.pendingCreate === addCommand.value),
    roleName: (id: string) => roleNames.value.get(id) ?? id,
    hold: (reason: string) => {
      lock.value = reason
    },
    replaceMember: (member: Membership) => {
      members.value = members.value.map((item) => (item.userId === member.userId ? member : item))
    },
    select,
    reload,
    searchMembers,
    resizeMembers,
    firstMemberPage,
    prevMemberPage,
    nextMemberPage,
    create,
    rename,
    toggleStatus,
    removeTeam,
    add,
    remove,
    selfChanged,
  })
}
export type TeamMembers = ReturnType<typeof useTeamMembers>
