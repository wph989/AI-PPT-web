<template>
  <section class="identity-settings" aria-labelledby="identity-title">
    <header class="page-heading">
      <div>
        <p class="eyebrow">账号与权限</p>
        <h1 id="identity-title">管理设置</h1>
      </div>
      <button @click="load" :disabled="busy || memberUnknown">刷新</button>
    </header>
    <p v-if="error" class="error-banner" role="alert">{{ error }}</p>
    <p v-if="session.error" class="error-banner" role="alert">{{ session.error }}</p>
    <div v-if="pendingCreate" class="error-banner" role="alert">
      <p>创建结果尚未确认，已保留原请求。重试使用相同内容和幂等键。</p>
      <button :disabled="busy" @click="retryCreate">重试原创建请求</button>
    </div>
    <div v-if="unknownMutation" class="error-banner" role="alert">
      <p>
        尚未确认{{
          unknownMutation.kind === 'user' ? '账号状态变更' : '成员移除'
        }}结果，请读取当前状态后再操作。
      </p>
      <button :disabled="busy" @click="verifyMutation">核对当前状态</button>
    </div>
    <p class="status" role="status">{{ busy ? '正在同步当前权限…' : notice }}</p>
    <div class="settings-grid">
      <section class="panel" aria-labelledby="teams-title">
        <h2 id="teams-title">我的团队</h2>
        <form
          v-if="session.me?.personalActions.includes('workspace.create')"
          @submit.prevent="createTeam"
        >
          <label for="team-name">团队名称</label>
          <div class="form-row">
            <input id="team-name" v-model="teamName" maxlength="120" required /><button
              :disabled="busy || !!pendingCreate || !teamName.trim()"
              class="primary"
            >
              创建团队
            </button>
          </div>
        </form>
        <ul class="team-list">
          <li v-for="team in session.workspaces" :key="team.id">
            <button
              class="team-choice"
              :aria-pressed="selectedTeam?.id === team.id"
              :disabled="busy || memberUnknown || !!pendingCreate"
              @click="selectTeam(team)"
            >
              <span>{{ team.name }}</span
              ><span>查看成员 →</span>
            </button>
          </li>
        </ul>
        <p v-if="!session.workspaces.length" class="empty">你还没有可访问的团队。</p>
        <button v-if="session.workspaceCursor" :disabled="busy" @click="session.moreWorkspaces">
          加载更多团队
        </button>
      </section>
      <section v-if="selectedTeam" class="panel" aria-labelledby="members-title">
        <h2 id="members-title">{{ selectedTeam.name }} · 成员</h2>
        <form v-if="selectedTeam.actions.includes('workspace.manage')" @submit.prevent="renameTeam">
          <label>团队名称修改<input v-model="teamDraftName" maxlength="120" required /></label>
          <button :disabled="busy || !!unknownMutation || !teamDraftName.trim()">
            保存团队名称
          </button>
        </form>
        <p v-if="teamLoading" role="status">正在读取团队成员…</p>
        <form v-if="canManageMembers" @submit.prevent="addMember">
          <label for="member-id">已有账号的用户 ID</label
          ><input id="member-id" v-model="memberId" required placeholder="输入用户 UUID" />
          <fieldset>
            <legend>允许分配的角色</legend>
            <label v-for="role in assignableRoles" :key="role.id" class="checkbox"
              ><input type="checkbox" :value="role.id" v-model="selectedRoleIds" />{{
                role.name
              }}</label
            >
          </fieldset>
          <button :disabled="busy || !teamReady || !!pendingCreate" class="primary">
            添加成员
          </button>
        </form>
        <div class="table-scroll" tabindex="0" role="region" aria-label="团队成员，可横向滚动查看">
          <table>
            <thead>
              <tr>
                <th>用户 ID</th>
                <th>状态</th>
                <th>角色</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="member in members" :key="member.userId">
                <td>{{ member.userId }}</td>
                <td>{{ member.status === 'active' ? '已启用' : '已停用' }}</td>
                <td>{{ member.roleIds.map(roleName).join('、') || '无角色' }}</td>
                <td>
                  <button
                    v-if="canManageMembers"
                    @click="editMember(member)"
                    :disabled="busy || !teamReady || !!unknownMutation"
                  >
                    编辑成员
                  </button>
                  <button
                    v-if="canManageMembers"
                    @click="removeMember(member)"
                    :disabled="busy || !teamReady"
                  >
                    移除
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <button v-if="memberCursor" :disabled="busy || teamLoading" @click="moreMembers">
          加载更多成员
        </button>
        <section v-if="memberDraft" class="member-edit" aria-labelledby="member-edit-title">
          <h3 id="member-edit-title" ref="memberHeading" tabindex="-1">
            编辑成员 · {{ memberDraft.userId }}
          </h3>
          <p v-if="memberNotice" role="status">{{ memberNotice }}</p>
          <form @submit.prevent="saveMember">
            <fieldset :disabled="busy || memberUnknown">
              <legend>成员状态与角色</legend>
              <label
                >成员状态<select v-model="memberDraft.status">
                  <option value="active">已启用</option>
                  <option value="disabled">已停用</option>
                </select></label
              >
              <label v-for="role in assignableRoles" :key="role.id" class="checkbox"
                ><input
                  v-model="memberDraft.roleIds"
                  type="checkbox"
                  :value="role.id"
                  :disabled="memberDraft.status === 'disabled'"
                />{{ role.name }}</label
              >
            </fieldset>
            <p class="muted">停用会清除该团队角色；重新启用时请明确选择角色。</p>
            <button class="primary" :disabled="busy || memberUnknown || !memberEtag">
              保存成员
            </button>
          </form>
          <button :disabled="busy" @click="readMemberDraft(false)">
            {{ memberUnknown ? '核对成员结果' : '读取当前成员并保留草稿' }}
          </button>
          <button :disabled="busy || memberUnknown" @click="memberDraft = null">
            关闭成员编辑
          </button>
        </section>
      </section>
      <section v-if="canReadUsers" class="panel wide" aria-labelledby="users-title">
        <h2 id="users-title">系统账号</h2>
        <p class="muted">账号由身份服务开通。这里控制本地启停和已授予的平台动作。</p>
        <div class="table-scroll" tabindex="0" role="region" aria-label="系统账号，可横向滚动查看">
          <table>
            <thead>
              <tr>
                <th>账号</th>
                <th>用户 ID</th>
                <th>状态</th>
                <th>平台权限</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="user in users" :key="user.id">
                <td>{{ user.displayName }}</td>
                <td>{{ user.id }}</td>
                <td>{{ user.status === 'active' ? '已启用' : '已停用' }}</td>
                <td>{{ user.platformActions.join('、') || '无' }}</td>
                <td>
                  <button
                    v-if="canManageUsers"
                    @click="toggleUser(user)"
                    :disabled="busy || !!unknownMutation"
                  >
                    {{ user.status === 'active' ? '停用' : '启用' }}
                  </button>
                  <button
                    v-if="canAssignUsers && canManageRoles"
                    @click="editingUser = user.id"
                    :disabled="busy || !!editingUser"
                  >
                    分配角色
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <button v-if="userCursor" :disabled="busy" @click="moreUsers">加载更多账号</button>
        <UserRoleEditor
          v-if="editingUser && canAssignUsers && canManageRoles"
          :key="editingUser"
          :user-id="editingUser"
          @close="editingUser = null"
          @changed="load"
        />
      </section>
      <section v-if="canManageRoles" class="panel wide" aria-labelledby="roles-title">
        <h2 id="roles-title">角色与权限</h2>
        <div class="role-grid">
          <article v-for="role in roles" :key="role.id" class="role-card">
            <h3>
              {{ role.name
              }}<span class="badge">{{ role.scope === 'platform' ? '平台' : '业务' }}</span>
            </h3>
            <p class="muted">{{ role.code }}{{ role.system ? ' · 系统内置' : '' }}</p>
            <ul>
              <li v-for="id in role.permissionIds" :key="id">{{ permissionName(id) }}</li>
            </ul>
            <button :disabled="busy || !!editingRole" @click="editingRole = role.id">
              编辑角色
            </button>
          </article>
        </div>
        <button v-if="roleCursor" :disabled="busy" @click="moreRoles">加载更多角色</button>
        <RoleEditor
          v-if="editingRole"
          :key="editingRole"
          :role-id="editingRole"
          @close="editingRole = null"
          @changed="load"
        />
        <details class="role-create">
          <summary>创建自定义角色</summary>
          <form @submit.prevent="createRole">
            <div class="form-row">
              <label>角色代码<input v-model="newRole.code" required maxlength="80" /></label
              ><label>角色名称<input v-model="newRole.name" required maxlength="120" /></label
              ><label
                >作用域<select v-model="newRole.scope" @change="newRole.permissionIds = []">
                  <option value="business">业务</option>
                  <option value="platform">平台</option>
                </select></label
              >
            </div>
            <fieldset>
              <legend>选择已注册权限</legend>
              <label
                v-for="permission in permissions.filter((p) => p.scope === newRole.scope)"
                :key="permission.id"
                class="checkbox"
                ><input type="checkbox" :value="permission.id" v-model="newRole.permissionIds" />{{
                  permission.name
                }}<small>{{ permission.code }}</small></label
              >
            </fieldset>
            <button :disabled="busy || !!pendingCreate || !permissionsReady" class="primary">
              创建角色
            </button>
          </form>
        </details>
      </section>
    </div>
  </section>
</template>
<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, reactive, ref } from 'vue'
import type {
  Membership,
  MembershipList,
  Permission,
  PermissionList,
  PlatformUserStatus,
  PlatformUserStatusList,
  Role,
  RoleInput,
  RoleList,
  Workspace,
} from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
import { useSession } from './session'
import RoleEditor from './RoleEditor.vue'
import UserRoleEditor from './UserRoleEditor.vue'

const session = useSession()
const teamLoading = ref(false),
  teamReady = ref(false)
let teamRequestEpoch = 0
const busy = ref(false),
  error = ref(''),
  notice = ref(''),
  teamName = ref(''),
  memberId = ref('')
const teamDraftName = ref('')
const selectedTeam = ref<Workspace | null>(null),
  members = ref<Membership[]>([]),
  assignableRoles = ref<Role[]>([]),
  selectedRoleIds = ref<string[]>([])
const users = ref<PlatformUserStatus[]>([]),
  roles = ref<Role[]>([]),
  permissions = ref<Permission[]>([])
const newRole = reactive<RoleInput>({ code: '', name: '', scope: 'business', permissionIds: [] })
const permissionsReady = ref(false)
const unknownMutation = ref<{
  kind: 'user' | 'member'
  path: string
  workspaceId?: string
  status?: 'active' | 'disabled'
} | null>(null)
const pendingCreate = ref<{
  kind: 'team' | 'member' | 'role'
  path: string
  body: unknown
  key: string
  workspaceId?: string
} | null>(null)
const editingRole = ref<string | null>(null),
  editingUser = ref<string | null>(null)
const userCursor = ref<string | null>(null),
  roleCursor = ref<string | null>(null),
  memberCursor = ref<string | null>(null)
const memberDraft = ref<Membership | null>(null),
  memberEtag = ref<string | null>(null),
  memberUnknown = ref(false),
  memberNotice = ref(''),
  memberHeading = ref<HTMLElement>()
let memberSent: { status: 'active' | 'disabled'; roleIds?: string[] } | null = null
const canReadUsers = computed(() => session.me?.platformActions.includes('platform.identity.read'))
const canManageUsers = computed(() =>
  session.me?.platformActions.includes('platform.identity.manage')
)
const canManageRoles = computed(() => session.me?.platformActions.includes('platform.roles.manage'))
const canAssignUsers = computed(() => session.me?.platformActions.includes('platform.users.manage'))
const canManageMembers = computed(
  () =>
    selectedTeam.value?.actions.includes('workspace.members.manage') &&
    selectedTeam.value?.actions.includes('workspace.roles.assign')
)
const roleName = (id: string) =>
  [...roles.value, ...assignableRoles.value].find((role) => role.id === id)?.name ?? id
const permissionName = (id: string) =>
  permissions.value.find((permission) => permission.id === id)?.name ?? id
async function run(action: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    await action()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : '操作失败'
  } finally {
    busy.value = false
  }
}
async function load() {
  if (memberUnknown.value) return
  await run(async () => {
    await session.restore()
    // 刷新后重新读取当前团队，撤权后不保留旧允许动作或旧成员。
    if (selectedTeam.value) {
      try {
        const team = (
          await api.request<Workspace>(`/workspaces/${selectedTeam.value.id}`, {
            workspaceId: selectedTeam.value.id,
            schema: 'Workspace',
          })
        ).data
        await readTeam(team)
      } catch {
        teamRequestEpoch += 1
        selectedTeam.value = null
        members.value = []
        teamReady.value = false
        teamLoading.value = false
        memberDraft.value = null
      }
    }
    users.value = []
    userCursor.value = null
    roles.value = []
    roleCursor.value = null
    permissions.value = []
    permissionsReady.value = false
    if (canReadUsers.value) {
      const result = (
        await api.request<PlatformUserStatusList>('/platform/users', {
          schema: 'PlatformUserStatusList',
        })
      ).data
      users.value = result.items
      userCursor.value = result.nextCursor
    }
    if (canManageRoles.value) {
      const result = (await api.request<RoleList>('/roles', { schema: 'RoleList' })).data
      roles.value = result.items
      roleCursor.value = result.nextCursor
      let cursor: string | null = null
      do {
        const page: { data: PermissionList } = await api.request<PermissionList>(
          `/permissions${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`,
          { schema: 'PermissionList' }
        )
        permissions.value.push(...page.data.items)
        cursor = page.data.nextCursor
      } while (cursor)
      permissionsReady.value = true
    }
    notice.value = '已按当前权限更新'
  })
}
async function createTeam() {
  if (busy.value || pendingCreate.value) return
  pendingCreate.value = {
    kind: 'team',
    path: '/workspaces',
    body: { name: teamName.value.trim() },
    key: crypto.randomUUID(),
  }
  await retryCreate()
}
async function retryCreate() {
  if (!pendingCreate.value || busy.value) return
  await run(async () => {
    const command = pendingCreate.value!
    let data: unknown
    try {
      data = (
        await api.request(command.path, {
          method: 'POST',
          body: command.body,
          idempotencyKey: command.key,
          workspaceId: command.workspaceId,
          schema:
            command.kind === 'team'
              ? 'Workspace'
              : command.kind === 'member'
                ? 'Membership'
                : 'Role',
        })
      ).data
    } catch (failure) {
      // 已确认的拒绝可修改后重新提交；网络/服务端失败必须保留同一命令，防止重复创建。
      if (failure instanceof ApiError && failure.status < 500 && failure.status !== 408)
        pendingCreate.value = null
      throw failure
    }
    pendingCreate.value = null
    if (command.kind === 'team') {
      teamName.value = ''
      await session.restore()
      await readTeam(data as Workspace)
      notice.value = '团队已创建'
    } else if (command.kind === 'member') {
      const team = selectedTeam.value
      if (team && team.id === command.workspaceId) await readTeam(team)
      notice.value = '成员已添加'
    } else {
      const page = (await api.request<RoleList>('/roles', { schema: 'RoleList' })).data
      roles.value = page.items
      roleCursor.value = page.nextCursor
      newRole.code = ''
      newRole.name = ''
      newRole.permissionIds = []
      notice.value = '自定义角色已创建'
    }
  })
}
async function readTeam(team: Workspace) {
  const epoch = ++teamRequestEpoch
  selectedTeam.value = team
  teamDraftName.value = team.name
  memberDraft.value = null
  memberEtag.value = null
  memberUnknown.value = false
  memberNotice.value = ''
  memberCursor.value = null
  members.value = []
  assignableRoles.value = []
  selectedRoleIds.value = []
  memberId.value = ''
  teamLoading.value = true
  teamReady.value = false
  error.value = ''
  const options = { workspaceId: team.id }
  try {
    // 成员与可分配角色属于同一个团队快照；旧响应不能覆盖新选择或重新启用成员操作。
    const [memberList, roleList] = await Promise.all([
      api.request<MembershipList>(`/workspaces/${team.id}/members`, {
        ...options,
        schema: 'MembershipList',
      }),
      team.actions.includes('workspace.roles.assign')
        ? readAssignableRoles(team.id)
        : Promise.resolve({ data: { items: [] } }),
    ])
    if (epoch !== teamRequestEpoch) return
    members.value = memberList.data.items
    memberCursor.value = memberList.data.nextCursor
    assignableRoles.value = roleList.data.items
    teamReady.value = true
  } catch (failure) {
    if (epoch !== teamRequestEpoch) return
    error.value = failure instanceof Error ? failure.message : '团队成员读取失败'
  } finally {
    if (epoch === teamRequestEpoch) teamLoading.value = false
  }
}
async function readAssignableRoles(workspaceId: string) {
  const items: Role[] = []
  let cursor: string | null = null
  do {
    const page: { data: RoleList } = await api.request<RoleList>(
      `/workspaces/${workspaceId}/assignable-roles${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`,
      { workspaceId, schema: 'RoleList' }
    )
    items.push(...page.data.items)
    cursor = page.data.nextCursor
  } while (cursor)
  return { data: { items } }
}
async function selectTeam(team: Workspace) {
  if (busy.value || memberUnknown.value || pendingCreate.value) return
  await readTeam(team)
}
async function renameTeam() {
  if (!selectedTeam.value || !teamDraftName.value.trim() || busy.value) return
  await run(async () => {
    const team = selectedTeam.value!
    const current = await api.request<Workspace>(`/workspaces/${team.id}`, {
      workspaceId: team.id,
      schema: 'Workspace',
    })
    const updated = await api.request<Workspace>(`/workspaces/${team.id}`, {
      method: 'PATCH',
      workspaceId: team.id,
      etag: current.etag!,
      body: { name: teamDraftName.value.trim() },
      schema: 'Workspace',
    })
    session.workspaces = session.workspaces.map((item) =>
      item.id === updated.data.id ? updated.data : item
    )
    await readTeam(updated.data)
    notice.value = '团队名称已保存'
  })
}
async function moreUsers() {
  await run(async () => {
    const page = (
      await api.request<PlatformUserStatusList>(
        `/platform/users?cursor=${encodeURIComponent(userCursor.value!)}`,
        { schema: 'PlatformUserStatusList' }
      )
    ).data
    users.value.push(...page.items)
    userCursor.value = page.nextCursor
  })
}
async function moreRoles() {
  await run(async () => {
    const page = (
      await api.request<RoleList>(`/roles?cursor=${encodeURIComponent(roleCursor.value!)}`, {
        schema: 'RoleList',
      })
    ).data
    roles.value.push(...page.items)
    roleCursor.value = page.nextCursor
  })
}
async function moreMembers() {
  if (!selectedTeam.value || !memberCursor.value) return
  const team = selectedTeam.value,
    epoch = teamRequestEpoch,
    cursor = memberCursor.value
  await run(async () => {
    const page = (
      await api.request<MembershipList>(
        `/workspaces/${team.id}/members?cursor=${encodeURIComponent(cursor)}`,
        { workspaceId: team.id, schema: 'MembershipList' }
      )
    ).data
    if (epoch !== teamRequestEpoch) return
    members.value.push(...page.items)
    memberCursor.value = page.nextCursor
  })
}
async function editMember(member: Membership) {
  if (busy.value || !teamReady.value || !canManageMembers.value || memberUnknown.value) return
  memberDraft.value = { ...member, roleIds: [...member.roleIds] }
  memberNotice.value = ''
  memberEtag.value = null
  await readMemberDraft(true)
  await nextTick()
  memberHeading.value?.focus()
}
async function readMemberDraft(reset: boolean) {
  if (!memberDraft.value || !selectedTeam.value) return
  await run(async () => {
    const current = await api.request<Membership>(
      `/workspaces/${selectedTeam.value!.id}/members/${memberDraft.value!.userId}`,
      { workspaceId: selectedTeam.value!.id, schema: 'Membership' }
    )
    if (reset) memberDraft.value = { ...current.data, roleIds: [...current.data.roleIds] }
    else {
      const expected = memberSent
      const confirmed =
        memberUnknown.value &&
        expected &&
        expected.status === current.data.status &&
        (expected.status === 'disabled'
          ? current.data.roleIds.length === 0
          : [...expected.roleIds!].sort().join(',') === [...current.data.roleIds].sort().join(','))
      memberNotice.value = confirmed
        ? '已核对：当前成员与发送内容一致。'
        : `当前状态：${current.data.status === 'active' ? '已启用' : '已停用'}；当前角色：${current.data.roleIds.map(roleName).join('、') || '无'}。草稿已保留。`
    }
    memberEtag.value = current.etag
    memberUnknown.value = false
    memberSent = null
  })
}
async function saveMember() {
  if (
    !memberDraft.value ||
    !selectedTeam.value ||
    !memberEtag.value ||
    memberUnknown.value ||
    !canManageMembers.value
  )
    return
  await run(async () => {
    const draft = memberDraft.value!
    const body =
      draft.status === 'disabled'
        ? { status: draft.status }
        : { status: draft.status, roleIds: [...draft.roleIds] }
    memberSent = body
    try {
      const result = await api.request<Membership>(
        `/workspaces/${selectedTeam.value!.id}/members/${draft.userId}`,
        {
          method: 'PATCH',
          workspaceId: selectedTeam.value!.id,
          body,
          etag: memberEtag.value!,
          schema: 'Membership',
        }
      )
      memberDraft.value = { ...result.data, roleIds: [...result.data.roleIds] }
      memberEtag.value = result.etag
      members.value = members.value.map((m) => (m.userId === result.data.userId ? result.data : m))
      memberSent = null
      memberNotice.value = '成员已保存。'
    } catch (failure) {
      if (!(failure instanceof ApiError) || failure.status >= 500) {
        memberUnknown.value = true
        throw new Error('尚未确认成员变更，请核对当前成员。')
      }
      if (failure.status === 412 || failure.status === 403) memberEtag.value = null
      throw failure
    }
  })
}
async function addMember() {
  if (
    busy.value ||
    pendingCreate.value ||
    !teamReady.value ||
    !selectedTeam.value ||
    !canManageMembers.value
  )
    return
  const team = selectedTeam.value
  pendingCreate.value = {
    kind: 'member',
    path: `/workspaces/${team.id}/members`,
    workspaceId: team.id,
    body: { userId: memberId.value.trim(), roleIds: [...selectedRoleIds.value] },
    key: crypto.randomUUID(),
  }
  await retryCreate()
}
async function removeMember(member: Membership) {
  if (
    busy.value ||
    unknownMutation.value ||
    !teamReady.value ||
    member.workspaceId !== selectedTeam.value?.id
  )
    return
  await run(async () => {
    const team = selectedTeam.value!,
      path = `/workspaces/${team.id}/members/${member.userId}`
    const current = await api.request<Membership>(path, {
      workspaceId: team.id,
      schema: 'Membership',
    })
    try {
      await api.request(path, { method: 'DELETE', workspaceId: team.id, etag: current.etag! })
    } catch (failure) {
      if (!(failure instanceof ApiError) || failure.status >= 500 || failure.status === 408)
        unknownMutation.value = { kind: 'member', path, workspaceId: team.id }
      throw failure
    }
    await readTeam(team)
    notice.value = '成员已移除，团队资源继续保留'
  })
}
async function toggleUser(user: PlatformUserStatus) {
  if (unknownMutation.value) return
  await run(async () => {
    const path = `/platform/users/${user.id}`
    const current = await api.request<PlatformUserStatus>(path, { schema: 'PlatformUserStatus' })
    // 列表状态变化时让用户重新确认目标，不能把新ETag与过期列表的反向动作拼接提交。
    if (current.data.status !== user.status) {
      users.value = users.value.map((item) => (item.id === user.id ? current.data : item))
      throw new Error('账号状态已变化，已更新当前状态，请重新选择操作。')
    }
    const status = user.status === 'active' ? 'disabled' : 'active'
    let updated: { data: PlatformUserStatus }
    try {
      updated = await api.request<PlatformUserStatus>(path, {
        method: 'PATCH',
        body: { status },
        etag: current.etag!,
        schema: 'PlatformUserStatus',
      })
    } catch (failure) {
      if (!(failure instanceof ApiError) || failure.status >= 500 || failure.status === 408)
        unknownMutation.value = { kind: 'user', path, status }
      throw failure
    }
    users.value = users.value.map((item) => (item.id === updated.data.id ? updated.data : item))
    notice.value = '账号状态已更新'
  })
}
async function verifyMutation() {
  if (!unknownMutation.value) return
  await run(async () => {
    const command = unknownMutation.value!
    if (command.kind === 'user') {
      const current = (
        await api.request<PlatformUserStatus>(command.path, { schema: 'PlatformUserStatus' })
      ).data
      users.value = users.value.map((item) => (item.id === current.id ? current : item))
      notice.value =
        current.status === command.status
          ? '已核对：当前账号状态与发送目标一致。'
          : '当前账号状态与发送目标不同，请重新选择操作。'
    } else {
      try {
        await api.request<Membership>(command.path, {
          workspaceId: command.workspaceId,
          schema: 'Membership',
        })
        notice.value = '当前成员仍存在，请重新选择操作。'
      } catch (failure) {
        if (!(failure instanceof ApiError) || failure.status !== 404) throw failure
        members.value = members.value.filter(
          (item) => `/workspaces/${item.workspaceId}/members/${item.userId}` !== command.path
        )
        notice.value = '已核对：成员已不存在或不可访问。'
      }
    }
    unknownMutation.value = null
  })
}
async function createRole() {
  if (busy.value || pendingCreate.value || !permissionsReady.value) return
  pendingCreate.value = {
    kind: 'role',
    path: '/roles',
    body: { ...newRole, permissionIds: [...newRole.permissionIds] },
    key: crypto.randomUUID(),
  }
  await retryCreate()
}
onMounted(load)
onUnmounted(() => {
  teamRequestEpoch += 1
})
</script>
<style scoped>
.identity-settings {
  max-width: 1320px;
  margin: auto;
  padding: 32px;
  color: #172949;
}
.page-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 24px;
}
h1 {
  font-size: 28px;
  margin: 4px 0;
}
h2 {
  font-size: 18px;
  margin-bottom: 20px;
}
h3 {
  font-size: 15px;
  margin: 0 0 10px;
}
.eyebrow {
  font-size: 12px;
  color: #6b7890;
}
.muted,
.empty {
  color: #6b7890;
  font-size: 13px;
  line-height: 1.7;
}
.settings-grid {
  display: grid;
  grid-template-columns: 1fr 1.5fr;
  gap: 20px;
}
.panel {
  padding: 24px;
  background: white;
  border: 1px solid #e2e7f0;
  border-radius: 10px;
  min-width: 0;
}
.wide {
  grid-column: 1 / -1;
}
button {
  border: 1px solid #dce2ed;
  background: white;
  border-radius: 6px;
  padding: 9px 14px;
  color: #172949;
  cursor: pointer;
}
button:disabled {
  opacity: 0.5;
  cursor: default;
}
button.primary {
  background: #3157d5;
  color: white;
  border-color: #3157d5;
}
button:focus-visible,
input:focus-visible,
select:focus-visible,
summary:focus-visible {
  outline: 3px solid #8da4f0;
  outline-offset: 3px;
}
label {
  display: block;
  font-size: 13px;
  margin-bottom: 8px;
}
input,
select {
  width: 100%;
  padding: 9px 12px;
  border: 1px solid #ccd5e3;
  border-radius: 6px;
  color: #172949;
  background: white;
}
.form-row {
  display: flex;
  gap: 10px;
  align-items: flex-end;
  margin-bottom: 18px;
}
.form-row input {
  flex: 1;
  min-width: 0;
}
.form-row label {
  flex: 1;
}
fieldset {
  border: 0;
  padding: 12px 0;
}
legend {
  font-size: 13px;
  padding-bottom: 8px;
}
.checkbox {
  display: flex;
  gap: 8px;
  align-items: center;
}
.checkbox input {
  width: auto;
}
small {
  color: #6b7890;
}
.team-list {
  list-style: none;
  padding: 0;
  margin-top: 20px;
}
.team-choice {
  width: 100%;
  display: flex;
  justify-content: space-between;
  margin-top: 8px;
  text-align: left;
}
.team-choice[aria-pressed='true'] {
  border-color: #3157d5;
  background: #eef2ff;
}
.table-scroll {
  overflow-x: auto;
  margin-top: 20px;
}
table {
  width: 100%;
  min-width: 620px;
  border-collapse: collapse;
  font-size: 13px;
  text-align: left;
}
th {
  color: #6b7890;
  background: #f6f8fc;
  white-space: nowrap;
}
th,
td {
  padding: 12px;
  border-bottom: 1px solid #e7ecf4;
}
td {
  max-width: 280px;
  overflow-wrap: anywhere;
}
.role-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 16px;
}
.role-card {
  padding: 18px;
  border: 1px solid #e2e7f0;
  border-radius: 8px;
}
.role-card ul {
  padding-left: 18px;
  font-size: 13px;
  line-height: 1.8;
}
.badge {
  float: right;
  background: #eef2ff;
  color: #3157d5;
  padding: 3px 8px;
  font-size: 11px;
  border-radius: 4px;
}
.role-create {
  margin-top: 24px;
}
summary {
  cursor: pointer;
  margin-bottom: 16px;
}
.error-banner {
  background: #fff1ef;
  color: #9b2c26;
  padding: 14px;
  border-radius: 6px;
}
.status {
  min-height: 20px;
  font-size: 13px;
  color: #23776c;
  margin-bottom: 12px;
}
@media (max-width: 700px) {
  .identity-settings {
    padding: 20px 14px;
  }
  .settings-grid,
  .role-grid {
    grid-template-columns: 1fr;
  }
  .wide {
    grid-column: auto;
  }
  .panel {
    padding: 18px;
  }
  .form-row {
    flex-wrap: wrap;
  }
  .form-row label {
    flex-basis: 100%;
  }
}
</style>
