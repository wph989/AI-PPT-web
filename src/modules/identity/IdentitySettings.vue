<template>
  <section class="identity-settings" aria-labelledby="identity-title">
    <header class="page-heading">
      <div>
        <p class="eyebrow">账号与权限</p>
        <h1 id="identity-title">管理设置</h1>
      </div>
      <button @click="load" :disabled="busy">刷新</button>
    </header>
    <p v-if="error" class="error-banner" role="alert">{{ error }}</p>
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
              :disabled="busy || !teamName.trim()"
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
              :disabled="busy"
              @click="selectTeam(team)"
            >
              <span>{{ team.name }}</span
              ><span>查看成员 →</span>
            </button>
          </li>
        </ul>
        <p v-if="!session.workspaces.length" class="empty">你还没有可访问的团队。</p>
      </section>
      <section v-if="selectedTeam" class="panel" aria-labelledby="members-title">
        <h2 id="members-title">{{ selectedTeam.name }} · 成员</h2>
        <p v-if="teamLoading" role="status">正在读取团队成员…</p>
        <form
          v-if="selectedTeam.actions.includes('workspace.members.manage')"
          @submit.prevent="addMember"
        >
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
          <button :disabled="busy || !teamReady" class="primary">添加成员</button>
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
                    v-if="selectedTeam.actions.includes('workspace.members.manage')"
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
                  <button v-if="canManageUsers" @click="toggleUser(user)" :disabled="busy">
                    {{ user.status === 'active' ? '停用' : '启用' }}
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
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
          </article>
        </div>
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
            <button :disabled="busy" class="primary">创建角色</button>
          </form>
        </details>
      </section>
    </div>
  </section>
</template>
<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'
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
import { api } from '../shared/api'
import { useSession } from './session'

const session = useSession()
const teamLoading = ref(false),
  teamReady = ref(false)
let teamRequestEpoch = 0
const busy = ref(false),
  error = ref(''),
  notice = ref(''),
  teamName = ref(''),
  memberId = ref('')
const selectedTeam = ref<Workspace | null>(null),
  members = ref<Membership[]>([]),
  assignableRoles = ref<Role[]>([]),
  selectedRoleIds = ref<string[]>([])
const users = ref<PlatformUserStatus[]>([]),
  roles = ref<Role[]>([]),
  permissions = ref<Permission[]>([])
const newRole = reactive<RoleInput>({ code: '', name: '', scope: 'business', permissionIds: [] })
const canReadUsers = computed(() => session.me?.platformActions.includes('platform.identity.read'))
const canManageUsers = computed(() =>
  session.me?.platformActions.includes('platform.identity.manage')
)
const canManageRoles = computed(() => session.me?.platformActions.includes('platform.roles.manage'))
const roleName = (id: string) =>
  [...roles.value, ...assignableRoles.value].find((role) => role.id === id)?.name ?? id
const permissionName = (id: string) =>
  permissions.value.find((permission) => permission.id === id)?.name ?? id
async function run(action: () => Promise<void>) {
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
  await run(async () => {
    await session.restore()
    if (canReadUsers.value)
      users.value = (
        await api.request<PlatformUserStatusList>('/platform/users', {
          schema: 'PlatformUserStatusList',
        })
      ).data.items
    if (canManageRoles.value) {
      roles.value = (await api.request<RoleList>('/roles', { schema: 'RoleList' })).data.items
      permissions.value = (
        await api.request<PermissionList>('/permissions', { schema: 'PermissionList' })
      ).data.items
    }
    notice.value = '已按当前权限更新'
  })
}
async function createTeam() {
  await run(async () => {
    const team = (
      await api.request<Workspace>('/workspaces', {
        method: 'POST',
        body: { name: teamName.value.trim() },
        idempotencyKey: crypto.randomUUID(),
        schema: 'Workspace',
      })
    ).data
    teamName.value = ''
    await session.restore()
    await readTeam(team)
    notice.value = '团队已创建'
  })
}
async function readTeam(team: Workspace) {
  const epoch = ++teamRequestEpoch
  selectedTeam.value = team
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
        ? api.request<RoleList>(`/workspaces/${team.id}/assignable-roles`, {
            ...options,
            schema: 'RoleList',
          })
        : Promise.resolve({ data: { items: [] } }),
    ])
    if (epoch !== teamRequestEpoch) return
    members.value = memberList.data.items
    assignableRoles.value = roleList.data.items
    teamReady.value = true
  } catch (failure) {
    if (epoch !== teamRequestEpoch) return
    error.value = failure instanceof Error ? failure.message : '团队成员读取失败'
  } finally {
    if (epoch === teamRequestEpoch) teamLoading.value = false
  }
}
async function selectTeam(team: Workspace) {
  if (busy.value) return
  await readTeam(team)
}
async function addMember() {
  if (busy.value || !teamReady.value || !selectedTeam.value) return
  await run(async () => {
    const team = selectedTeam.value!
    await api.request(`/workspaces/${team.id}/members`, {
      method: 'POST',
      workspaceId: team.id,
      body: { userId: memberId.value.trim(), roleIds: selectedRoleIds.value },
      idempotencyKey: crypto.randomUUID(),
      schema: 'Membership',
    })
    memberId.value = ''
    selectedRoleIds.value = []
    await readTeam(team)
    notice.value = '成员已添加'
  })
}
async function removeMember(member: Membership) {
  if (busy.value || !teamReady.value || member.workspaceId !== selectedTeam.value?.id) return
  await run(async () => {
    const team = selectedTeam.value!,
      path = `/workspaces/${team.id}/members/${member.userId}`
    const current = await api.request<Membership>(path, {
      workspaceId: team.id,
      schema: 'Membership',
    })
    await api.request(path, { method: 'DELETE', workspaceId: team.id, etag: current.etag! })
    await readTeam(team)
    notice.value = '成员已移除，团队资源继续保留'
  })
}
async function toggleUser(user: PlatformUserStatus) {
  await run(async () => {
    const path = `/platform/users/${user.id}`
    const current = await api.request<PlatformUserStatus>(path, { schema: 'PlatformUserStatus' })
    await api.request(path, {
      method: 'PATCH',
      body: { status: user.status === 'active' ? 'disabled' : 'active' },
      etag: current.etag!,
      schema: 'PlatformUserStatus',
    })
    users.value = (
      await api.request<PlatformUserStatusList>('/platform/users', {
        schema: 'PlatformUserStatusList',
      })
    ).data.items
    notice.value = '账号状态已更新'
  })
}
async function createRole() {
  await run(async () => {
    await api.request('/roles', {
      method: 'POST',
      body: newRole,
      idempotencyKey: crypto.randomUUID(),
      schema: 'Role',
    })
    roles.value = (await api.request<RoleList>('/roles', { schema: 'RoleList' })).data.items
    newRole.code = ''
    newRole.name = ''
    newRole.permissionIds = []
    notice.value = '自定义角色已创建'
  })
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
