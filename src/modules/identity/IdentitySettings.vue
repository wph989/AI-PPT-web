<template>
  <section
    ref="settingsRoot"
    class="identity-settings design-page"
    aria-labelledby="identity-title"
  >
    <PageHeader
      id="identity-title"
      :title="section === 'users' ? '系统账号' : section === 'roles' ? '角色与权限' : '团队成员'"
      :description="
        section === 'users'
          ? '管理本地和组织账号、登录设置与角色分配。'
          : section === 'roles'
            ? '将权限组织成角色，按业务与平台范围分配。'
            : '管理团队信息、成员与访问权限。'
      "
      ><template #actions
        ><ElButton @click="load" :disabled="busy || checkingAuthorization"
          ><AppIcon name="arrow" />{{ authorizationFailed ? '重新核对权限' : '刷新' }}</ElButton
        ></template
      ></PageHeader
    >
    <p
      v-if="error && (authorizationFailed || !(section === 'teams' && memberDraft))"
      class="error-banner"
      role="alert"
    >
      {{ error }}
    </p>
    <p v-if="session.error" class="error-banner" role="alert">{{ session.error }}</p>
    <div v-if="pendingCreate" v-show="!authorizationBlocked" class="error-banner" role="alert">
      <p>创建结果尚未确认，已保留原请求。重试使用相同内容和幂等键。</p>
      <ElButton :disabled="busy || !canRetryCreate" @click="retryCreate" native-type="button"
        >重试原创建请求</ElButton
      >
    </div>
    <div v-if="unknownMutation" v-show="!authorizationBlocked" class="error-banner" role="alert">
      <p>
        尚未确认{{
          unknownMutation.kind === 'user' ? '账号状态变更' : '成员移除'
        }}结果，请读取当前状态后再操作。
      </p>
      <ElButton :disabled="busy || !canVerifyMutation" @click="verifyMutation" native-type="button"
        >核对当前状态</ElButton
      >
    </div>
    <p class="status" role="status">
      {{ checkingAuthorization ? '正在核对当前权限…' : busy ? '正在同步当前权限…' : notice }}
    </p>
    <!-- 隐藏并隔离缓存而不卸载编辑器，核对成功后仍能继续草稿和原请求。 -->
    <div v-show="!authorizationBlocked" class="settings-layout" :inert="authorizationBlocked">
      <div class="settings-content">
        <div class="settings-grid">
          <SurfaceCard
            as="section"
            variant="panel"
            v-show="section === 'teams'"
            class="panel"
            aria-labelledby="teams-title"
          >
            <div class="panel-heading">
              <div>
                <h2 id="teams-title">我的团队</h2>
                <p class="muted">选择团队，管理信息与成员。</p>
              </div>
              <span class="count-label">已加载 {{ session.workspaces.length }} 个</span>
            </div>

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
            <details
              v-if="session.me?.personalActions.includes('workspace.create')"
              class="create-disclosure"
            >
              <summary>新建团队</summary>
              <SurfaceCard as="div" variant="inline" class="form-surface">
                <p class="muted">创建一个独立的团队空间，随后添加已有账号。</p>
                <form @submit.prevent="createTeam">
                  <label for="team-name">团队名称</label>
                  <div class="form-row">
                    <input id="team-name" v-model="teamName" maxlength="120" required /><ElButton
                      :disabled="busy || !!pendingCreate || !teamName.trim()"
                      class="primary"
                      native-type="submit"
                      type="primary"
                    >
                      创建团队
                    </ElButton>
                  </div>
                </form>
              </SurfaceCard>
            </details>
            <LoadMoreButton
              v-if="session.workspaceCursor"
              :disabled="busy"
              @click="session.moreWorkspaces"
              native-type="button"
            >
              加载更多团队
            </LoadMoreButton>
          </SurfaceCard>
          <SurfaceCard
            as="section"
            variant="panel"
            v-if="selectedTeam"
            v-show="section === 'teams'"
            class="panel"
            aria-labelledby="members-title"
          >
            <div class="panel-heading">
              <div>
                <h2 id="members-title">{{ selectedTeam.name }} · 成员</h2>
                <p class="muted">团队授权仅在该团队内生效。</p>
              </div>
              <div class="heading-actions">
                <ElButton
                  v-if="selectedTeam.actions.includes('workspace.manage')"
                  :aria-expanded="showTeamSettings"
                  @click="showTeamSettings = !showTeamSettings"
                  native-type="button"
                >
                  团队信息</ElButton
                ><ElButton
                  v-if="canManageMembers"
                  class="primary"
                  :aria-expanded="showAddMember"
                  :disabled="busy || !!pendingCreate"
                  @click="showAddMember = !showAddMember"
                  native-type="button"
                  type="primary"
                >
                  ＋ 添加团队成员
                </ElButton>
              </div>
            </div>
            <SurfaceCard
              as="form"
              variant="inline"
              v-if="selectedTeam.actions.includes('workspace.manage')"
              v-show="showTeamSettings"
              class="form-surface team-settings"
              @submit.prevent="renameTeam"
            >
              <label>团队名称修改<input v-model="teamDraftName" maxlength="120" required /></label>
              <ElButton
                :disabled="busy || !!unknownMutation || !teamDraftName.trim()"
                native-type="submit"
              >
                保存团队名称
              </ElButton>
            </SurfaceCard>
            <p v-if="teamLoading" role="status">正在读取团队成员…</p>
            <SurfaceCard
              as="form"
              variant="inline"
              v-if="canManageMembers"
              v-show="showAddMember || pendingCreate?.kind === 'member'"
              class="form-surface member-add"
              @submit.prevent="addMember"
            >
              <h3>添加已有账号</h3>
              <p class="muted">按姓名查找已有账号，再选择该团队允许分配的角色。</p>
              <label for="member-query">查找账号</label>
              <div class="form-row">
                <input
                  id="member-query"
                  v-model="candidateQuery"
                  placeholder="至少输入 2 个字符"
                  maxlength="120"
                  :disabled="candidateBusy || !!pendingCreate"
                /><ElButton
                  native-type="button"
                  :disabled="candidateBusy || candidateQuery.trim().length < 2 || !!pendingCreate"
                  @click="searchCandidates(false)"
                >
                  查找
                </ElButton>
              </div>
              <p v-if="candidateError" class="error" role="alert">{{ candidateError }}</p>
              <p v-if="candidateSearched && !candidates.length && !candidateBusy" role="status">
                没有符合条件的可添加账号。
              </p>
              <label for="member-id">选择已有账号</label>
              <select
                id="member-id"
                v-model="memberId"
                required
                :disabled="candidateBusy || !!pendingCreate"
              >
                <option value="" disabled>请选择账号</option>
                <option
                  v-for="candidate in candidates"
                  :key="candidate.userId"
                  :value="candidate.userId"
                >
                  {{ candidate.displayName }} · {{ candidate.userId }}
                </option>
              </select>
              <LoadMoreButton
                v-if="candidateCursor"
                native-type="button"
                :disabled="candidateBusy"
                @click="searchCandidates(true)"
              >
                加载更多候选
              </LoadMoreButton>
              <fieldset>
                <legend>允许分配的角色</legend>
                <label v-for="role in assignableRoles" :key="role.id" class="checkbox"
                  ><input type="checkbox" :value="role.id" v-model="selectedRoleIds" />{{
                    role.name
                  }}</label
                >
              </fieldset>
              <ElButton
                :disabled="busy || !teamReady || !!pendingCreate"
                class="primary"
                native-type="submit"
                type="primary"
              >
                添加成员
              </ElButton>
            </SurfaceCard>
            <div class="list-toolbar">
              <label
                >筛选已加载成员<input
                  v-model="memberSearch"
                  placeholder="按姓名、用户 ID 或角色名称筛选" /></label
              ><span class="count-label">已加载 {{ members.length }} 位成员</span>
            </div>
            <div
              class="table-scroll"
              tabindex="0"
              role="region"
              aria-label="团队成员，可横向滚动查看"
            >
              <ResourceTable :data="filteredMembers"
                ><UiTableColumn0 min-width="200"
                  ><template #header>成员</template
                  ><template #default="{ row: member }">
                    <strong>{{ member.displayName || '未命名成员' }}</strong>
                    <details>
                      <summary>账号身份</summary>
                      {{ member.userId }}
                    </details>
                  </template></UiTableColumn0
                ><UiTableColumn0 min-width="160"
                  ><template #header>状态</template
                  ><template #default="{ row: member }">
                    <span class="state-badge" :class="{ disabled: member.status !== 'active' }">{{
                      member.status === 'active' ? '已启用' : '已停用'
                    }}</span>
                  </template></UiTableColumn0
                ><UiTableColumn0 min-width="160"
                  ><template #header>角色</template
                  ><template #default="{ row: member }">{{
                    member.roleIds.map(roleName).join('、') || '无角色'
                  }}</template></UiTableColumn0
                ><UiTableColumn0 min-width="240"
                  ><template #header>操作</template
                  ><template #default="{ row: member }">
                    <ElButton
                      v-if="canManageMembers"
                      :data-editor-trigger="'member:' + member.userId"
                      @click="editMember(member, $event)"
                      :disabled="busy || !teamReady || !!unknownMutation"
                      native-type="button"
                    >
                      编辑成员
                    </ElButton>
                    <ElButton
                      v-if="canManageMembers"
                      @click="removeMember(member)"
                      :disabled="busy || !teamReady"
                      native-type="button"
                    >
                      移除
                    </ElButton>
                  </template></UiTableColumn0
                ><template #empty><span class="table-empty-placeholder" /></template
              ></ResourceTable>
              <p
                v-if="section === 'teams' && !filteredMembers.length && !teamLoading"
                class="empty"
              >
                暂无符合条件的已加载成员。
              </p>
            </div>
            <LoadMoreButton
              v-if="memberCursor"
              :disabled="busy || teamLoading"
              @click="moreMembers"
              native-type="button"
            >
              加载更多成员
            </LoadMoreButton>
            <section
              v-if="memberDraft && canManageMembers"
              class="member-edit management-editor"
              aria-labelledby="member-edit-title"
              @keydown.esc.stop="!busy && !memberUnknown && closeEditor('member')"
            >
              <div class="editor-topline">
                <ElButton
                  :disabled="busy || memberUnknown"
                  @click="closeEditor('member')"
                  native-type="button"
                >
                  关闭成员编辑
                </ElButton>
              </div>
              <h3 id="member-edit-title" ref="memberHeading" tabindex="-1">编辑成员</h3>
              <p class="editor-resource">
                用户 ID <span>{{ memberDraft.userId }}</span>
              </p>
              <p v-if="error" role="alert">{{ error }}</p>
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
                <ElButton
                  class="primary"
                  :disabled="busy || memberUnknown || !memberEtag"
                  native-type="submit"
                  type="primary"
                >
                  保存成员
                </ElButton>
              </form>
              <ElButton :disabled="busy" @click="readMemberDraft(false)" native-type="button">
                {{ memberUnknown ? '核对成员结果' : '读取当前成员并保留草稿' }}
              </ElButton>
            </section>
          </SurfaceCard>
          <SurfaceCard
            as="section"
            variant="panel"
            v-if="canReadUsers"
            v-show="section === 'users'"
            class="panel wide"
            aria-labelledby="users-title"
          >
            <div class="panel-heading">
              <div>
                <h2 id="users-title">账号列表</h2>
                <p class="muted">组织与本地账号共用用户身份、启停状态和角色。</p>
              </div>
              <ElButton
                v-if="canManageUsers"
                type="primary"
                @click="localEditor = {}"
                :disabled="busy"
                >创建本地账号</ElButton
              >
              <span v-else class="design-pill">只读</span>
            </div>
            <div class="list-toolbar">
              <label
                >筛选已加载账号<input
                  v-model="userSearch"
                  placeholder="按姓名或用户 ID 筛选" /></label
              ><span class="count-label">已加载 {{ users.length }} 个账号</span>
            </div>
            <label v-if="canManageUsers" class="form-surface"
              >账号状态变更原因<input
                v-model="userStatusReason"
                maxlength="200"
                :disabled="busy || !!unknownMutation"
                placeholder="说明启用或停用账号的原因"
            /></label>
            <div
              class="table-scroll"
              tabindex="0"
              role="region"
              aria-label="系统账号，可横向滚动查看"
            >
              <ResourceTable :data="filteredUsers"
                ><UiTableColumn1 min-width="200"
                  ><template #header>账号</template
                  ><template #default="{ row: user }">
                    <div class="account-name">
                      <span class="account-avatar" aria-hidden="true">{{
                        user.displayName.slice(0, 1)
                      }}</span
                      ><strong>{{ user.displayName }}</strong>
                    </div>
                  </template></UiTableColumn1
                ><UiTableColumn1 min-width="160"
                  ><template #header>用户 ID</template
                  ><template #default="{ row: user }">{{ user.id }}</template></UiTableColumn1
                ><UiTableColumn1 min-width="160"
                  ><template #header>状态</template
                  ><template #default="{ row: user }">
                    <span class="state-badge" :class="{ disabled: user.status !== 'active' }">{{
                      user.status === 'active' ? '已启用' : '已停用'
                    }}</span>
                  </template></UiTableColumn1
                ><UiTableColumn1 min-width="160"
                  ><template #header>平台权限</template
                  ><template #default="{ row: user }">
                    <details v-if="user.platformActions.length" class="permission-summary">
                      <summary>{{ user.platformActions.length }} 项平台权限</summary>
                      <ul>
                        <li v-for="action in user.platformActions" :key="action">
                          {{ actionLabel(action) }}
                        </li>
                      </ul>
                    </details>
                    <span v-else class="muted">未授予平台权限</span>
                  </template></UiTableColumn1
                ><UiTableColumn1 min-width="240"
                  ><template #header>操作</template
                  ><template #default="{ row: user }">
                    <ElButton
                      v-if="canManageUsers"
                      @click="toggleUser(user)"
                      :disabled="busy || !!unknownMutation || !userStatusReason.trim()"
                      native-type="button"
                    >
                      {{ user.status === 'active' ? '停用' : '启用' }}
                    </ElButton>
                    <ElButton
                      v-if="canAssignUsers && canManageRoles"
                      :data-editor-trigger="'user:' + user.id"
                      @click="openEditor('user', user.id, $event)"
                      :disabled="busy || !!editingUser"
                      native-type="button"
                    >
                      分配角色
                    </ElButton>
                    <ElButton
                      v-if="canManageUsers"
                      @click="localEditor = { userId: user.id }"
                      :disabled="busy"
                      >本地登录</ElButton
                    >
                  </template></UiTableColumn1
                ><template #empty><span class="table-empty-placeholder" /></template
              ></ResourceTable>
              <p v-if="!filteredUsers.length && !busy" class="empty">暂无符合条件的已加载账号。</p>
            </div>
            <LoadMoreButton
              v-if="userCursor"
              :disabled="busy"
              @click="moreUsers"
              native-type="button"
              >加载更多账号</LoadMoreButton
            >
            <UserRoleEditor
              v-if="editingUser && canAssignUsers && canManageRoles"
              :key="editingUser"
              :user-id="editingUser"
              @close="closeEditor('user')"
              @changed="refreshAfterEditorChange"
            />
            <LocalCredentialEditor
              v-if="localEditor && canManageUsers"
              :user-id="localEditor.userId"
              @close="localEditor = null"
              @changed="refreshAfterEditorChange"
            />
          </SurfaceCard>
          <SurfaceCard
            as="section"
            variant="panel"
            v-if="canManageRoles"
            v-show="section === 'roles'"
            class="panel wide"
            aria-labelledby="roles-title"
          >
            <div class="panel-heading">
              <div>
                <h2 id="roles-title">角色列表</h2>
                <p class="muted">用角色组织访问能力，再分配给账号或团队成员。</p>
              </div>
              <span class="count-label">已加载 {{ roles.length }} 个角色</span>
            </div>
            <div class="list-toolbar">
              <label
                >筛选已加载角色<input
                  v-model="roleSearch"
                  placeholder="按角色名称或代码筛选" /></label
              ><label class="scope-filter"
                >角色范围<select v-model="roleScope">
                  <option value="">全部范围</option>
                  <option value="business">业务</option>
                  <option value="platform">平台</option>
                </select></label
              >
            </div>
            <div
              class="table-scroll"
              tabindex="0"
              role="region"
              aria-label="角色列表，可横向滚动查看"
            >
              <ResourceTable :data="filteredRoles"
                ><UiTableColumn2 min-width="200"
                  ><template #header>角色</template
                  ><template #default="{ row: role }">
                    <strong>{{ role.name }}</strong
                    ><small class="entity-code"
                      >{{ role.code }}{{ role.system ? ' · 系统内置' : '' }}</small
                    >
                  </template></UiTableColumn2
                ><UiTableColumn2 min-width="160"
                  ><template #header>范围</template
                  ><template #default="{ row: role }">
                    <span class="badge">{{ role.scope === 'platform' ? '平台' : '业务' }}</span>
                  </template></UiTableColumn2
                ><UiTableColumn2 min-width="160"
                  ><template #header>权限</template
                  ><template #default="{ row: role }">
                    <div class="permission-tags">
                      <span
                        v-for="permissionId in role.permissionIds.slice(0, 3)"
                        :key="permissionId"
                        >{{ permissionName(permissionId) }}</span
                      ><span v-if="role.permissionIds.length > 3"
                        >另 {{ role.permissionIds.length - 3 }} 项</span
                      ><span v-if="!role.permissionIds.length" class="muted">尚未分配权限</span>
                    </div>
                  </template></UiTableColumn2
                ><UiTableColumn2 min-width="240"
                  ><template #header>操作</template
                  ><template #default="{ row: role }">
                    <ElButton
                      :disabled="busy || !!editingRole"
                      :data-editor-trigger="'role:' + role.id"
                      @click="openEditor('role', role.id, $event)"
                      native-type="button"
                    >
                      编辑角色
                    </ElButton>
                  </template></UiTableColumn2
                ><template #empty><span class="table-empty-placeholder" /></template
              ></ResourceTable>
              <p v-if="!filteredRoles.length && !busy" class="empty">暂无符合条件的已加载角色。</p>
            </div>
            <LoadMoreButton
              v-if="roleCursor"
              :disabled="busy"
              @click="moreRoles"
              native-type="button"
              >加载更多角色</LoadMoreButton
            >
            <RoleEditor
              v-if="editingRole"
              :key="editingRole"
              :role-id="editingRole"
              @close="closeEditor('role')"
              @changed="refreshAfterEditorChange"
            />
            <details class="role-create create-disclosure">
              <summary>创建自定义角色</summary>
              <SurfaceCard
                as="form"
                variant="inline"
                class="form-surface"
                @submit.prevent="createRole"
              >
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
                <PermissionPicker
                  id="new-role-permission-search"
                  v-model="newRole.permissionIds"
                  :permissions="permissions.filter((item) => item.scope === newRole.scope)"
                  :disabled="busy || !!pendingCreate || !permissionsReady"
                  search-label="筛选新角色权限"
                />
                <ElButton
                  :disabled="busy || !!pendingCreate || !permissionsReady"
                  class="primary"
                  native-type="submit"
                  type="primary"
                >
                  创建角色
                </ElButton>
              </SurfaceCard>
            </details>
          </SurfaceCard>
        </div>
      </div>
    </div>
  </section>
</template>
<script setup lang="ts">
import SurfaceCard from '../ui/SurfaceCard.vue'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import ResourceTable from '../ui/ResourceTable.vue'
import { ElTableColumn, ElButton } from 'element-plus'

import {
  computed,
  nextTick,
  onActivated,
  onDeactivated,
  onMounted,
  onUnmounted,
  reactive,
  ref,
  watch,
} from 'vue'
import type {
  Membership,
  MemberCandidate,
  MemberCandidateList,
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
import PermissionPicker from '../ui/PermissionPicker.vue'
import UserRoleEditor from './UserRoleEditor.vue'
import LocalCredentialEditor from './LocalCredentialEditor.vue'
import './identity-management.css'
import PageHeader from '../ui/PageHeader.vue'
import AppIcon from '../ui/AppIcon.vue'

const session = useSession()
const settingsRoot = ref<HTMLElement>()
const props = withDefaults(defineProps<{ view?: 'teams' | 'users' | 'roles' }>(), { view: 'teams' })
const emit = defineEmits<{ navigate: [view: 'teams' | 'users' | 'roles'] }>()
const section = ref<'teams' | 'users' | 'roles'>(props.view)
watch(
  () => props.view,
  (value) => {
    section.value = value
  }
)
watch(section, (value) => {
  if (value !== props.view) emit('navigate', value)
})
const showTeamSettings = ref(false),
  showAddMember = ref(false)
const userSearch = ref(''),
  userStatusReason = ref(''),
  roleSearch = ref(''),
  memberSearch = ref('')
const roleScope = ref<'' | 'business' | 'platform'>('')
const teamLoading = ref(false),
  teamReady = ref(false)
let teamRequestEpoch = 0
const busy = ref(false),
  error = ref(''),
  notice = ref(''),
  teamName = ref(''),
  memberId = ref('')
const checkingAuthorization = ref(true),
  authorizationFailed = ref(false)
const authorizationBlocked = computed(
  () => checkingAuthorization.value || authorizationFailed.value
)
let active = true
let authorizationEpoch = 0
let authorizationPending = false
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
const localEditor = ref<{ userId?: string } | null>(null)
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
const canRetryCreate = computed(() => {
  const command = pendingCreate.value
  if (!command || authorizationBlocked.value) return false
  if (command.kind === 'team') return session.me?.personalActions.includes('workspace.create')
  if (command.kind === 'role') return canManageRoles.value
  return command.workspaceId === selectedTeam.value?.id && canManageMembers.value
})
const canVerifyMutation = computed(() => {
  const command = unknownMutation.value
  if (!command || authorizationBlocked.value) return false
  return command.kind === 'user'
    ? canReadUsers.value
    : command.workspaceId === selectedTeam.value?.id && canManageMembers.value
})
const candidateQuery = ref(''),
  candidateTerm = ref(''),
  candidateCursor = ref<string | null>(null),
  candidates = ref<MemberCandidate[]>([]),
  candidateBusy = ref(false),
  candidateError = ref(''),
  candidateSearched = ref(false)
let candidateEpoch = 0
function clearCandidates() {
  candidateEpoch++
  candidates.value = []
  candidateCursor.value = null
  candidateQuery.value = ''
  candidateSearched.value = false
  candidateBusy.value = false
  candidateError.value = ''
  memberId.value = ''
}
watch([() => selectedTeam.value?.id, canManageMembers, () => session.me?.user.id], clearCandidates)
async function searchCandidates(append: boolean) {
  if (!canManageMembers.value || !selectedTeam.value || candidateBusy.value || pendingCreate.value)
    return
  const team = selectedTeam.value.id,
    owner = session.me?.user.id,
    epoch = ++candidateEpoch
  if (!append) {
    candidateTerm.value = candidateQuery.value.trim()
    candidates.value = []
    candidateCursor.value = null
    memberId.value = ''
  }
  if (candidateTerm.value.length < 2) return
  candidateBusy.value = true
  candidateError.value = ''
  try {
    const query = new URLSearchParams({ q: candidateTerm.value, limit: '20' })
    if (append && candidateCursor.value) query.set('cursor', candidateCursor.value)
    const response = await api.request<MemberCandidateList>(
      `/workspaces/${team}/member-candidates?${query}`,
      { schema: 'MemberCandidateList', workspaceId: team }
    )
    if (
      epoch !== candidateEpoch ||
      !canManageMembers.value ||
      selectedTeam.value?.id !== team ||
      session.me?.user.id !== owner
    )
      return
    candidates.value = append ? [...candidates.value, ...response.data.items] : response.data.items
    candidateCursor.value = response.data.nextCursor
    candidateSearched.value = true
  } catch (failure) {
    if (epoch !== candidateEpoch) return
    if (failure instanceof ApiError && [401, 403, 404].includes(failure.status))
      candidates.value = []
    candidateError.value = failure instanceof Error ? failure.message : '候选账号读取失败，请重试。'
  } finally {
    if (epoch === candidateEpoch) candidateBusy.value = false
  }
}

// 刷新会话后权限可能被撤销；当前分区若已不可见，回到始终可用的团队分区，避免内容区留白。
watch(
  [canReadUsers, canManageRoles],
  ([readUsers, manageRoles]) => {
    if (!readUsers && section.value === 'users') section.value = 'teams'
    if (!manageRoles && section.value === 'roles') section.value = 'teams'
    if (!readUsers) editingUser.value = null
    if (!manageRoles) editingRole.value = null
  },
  { flush: 'sync' }
)
const roleName = (id: string) =>
  [...roles.value, ...assignableRoles.value].find((role) => role.id === id)?.name ?? id
const permissionName = (id: string) =>
  permissions.value.find((permission) => permission.id === id)?.name ?? id

// 这里只筛选已加载的授权记录，避免把游标第一页冒充全量搜索。
const filteredUsers = computed(() =>
  users.value.filter((user) =>
    (user.displayName + ' ' + user.id)
      .toLocaleLowerCase()
      .includes(userSearch.value.trim().toLocaleLowerCase())
  )
)
const filteredRoles = computed(() =>
  roles.value.filter(
    (role) =>
      (!roleScope.value || role.scope === roleScope.value) &&
      (role.name + ' ' + role.code)
        .toLocaleLowerCase()
        .includes(roleSearch.value.trim().toLocaleLowerCase())
  )
)
const filteredMembers = computed(() =>
  members.value.filter((member) =>
    (member.displayName + ' ' + member.userId + ' ' + member.roleIds.map(roleName).join(' '))
      .toLocaleLowerCase()
      .includes(memberSearch.value.trim().toLocaleLowerCase())
  )
)
const actionLabel = (code: string) =>
  permissions.value.find((permission) => permission.code === code)?.name ?? code

// 非模态编辑面板关闭后回到发起操作，避免键盘焦点落在已卸载节点。
const editorTriggers = new Map<'role' | 'user' | 'member', HTMLElement>()
let pendingEditorFocus: { kind: 'role' | 'user' | 'member'; fallback: Element | null } | null = null
function openEditor(kind: 'role' | 'user', id: string, event: Event) {
  if (event.currentTarget instanceof HTMLElement) editorTriggers.set(kind, event.currentTarget)
  if (kind === 'role') editingRole.value = id
  else editingUser.value = id
}
async function closeEditor(kind: 'role' | 'user' | 'member') {
  if (kind === 'role') editingRole.value = null
  else if (kind === 'user') editingUser.value = null
  else memberDraft.value = null
  await nextTick()
  restoreEditorFocus(kind)
  // 保存触发的权限刷新可能尚未完成；禁用入口无法接收焦点，刷新后再按稳定身份找回。
  pendingEditorFocus = busy.value ? { kind, fallback: document.activeElement } : null
}
function restoreEditorFocus(kind: 'role' | 'user' | 'member') {
  const trigger = editorTriggers.get(kind)
  // 保存后的授权刷新会重建列表节点，按稳定资源身份找到新的同一操作入口。
  const current = trigger?.isConnected
    ? trigger
    : trigger?.dataset.editorTrigger
      ? settingsRoot.value?.querySelector<HTMLElement>(
          `[data-editor-trigger="${trigger.dataset.editorTrigger}"]`
        )
      : null
  if (current?.getClientRects().length && !current.matches(':disabled')) current.focus()
  else
    // 原操作因撤权被移除后，回到当前页标题，使键盘用户仍有明确位置。
    settingsRoot.value?.querySelector<HTMLElement>('#identity-title')?.focus()
}

async function run(action: () => Promise<void>, checking = false) {
  if (busy.value || (authorizationBlocked.value && !checking)) return
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    await action()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : '操作失败'
  } finally {
    busy.value = false
    await nextTick()
    const pending = pendingEditorFocus
    pendingEditorFocus = null
    // 等待期间用户若已转去其他控件，不再抢回焦点。
    if (pending && document.activeElement === pending.fallback) restoreEditorFocus(pending.kind)
  }
}
function clearSelectedTeam() {
  // 先使旧请求失效并清除成员/草稿，权限重读期间也不能继续展示旧授权内容。
  teamRequestEpoch += 1
  selectedTeam.value = null
  members.value = []
  assignableRoles.value = []
  selectedRoleIds.value = []
  memberId.value = ''
  memberCursor.value = null
  memberDraft.value = null
  memberEtag.value = null
  memberUnknown.value = false
  memberSent = null
  memberNotice.value = ''
  teamReady.value = false
  teamLoading.value = false
  showAddMember.value = false
  showTeamSettings.value = false
}
async function refreshOwnTeam(workspaceId: string, message: string, focusBefore: Element | null) {
  const ownerId = session.me?.user.id
  const restoreFocus = focusBefore?.closest('[aria-labelledby="members-title"]')
  clearSelectedTeam()
  notice.value = message
  await nextTick()
  if (restoreFocus && document.activeElement === document.body) restoreEditorFocus('member')
  await session.restore()
  if (!ownerId || session.me?.user.id !== ownerId) return
  try {
    const team = (
      await api.request<Workspace>(`/workspaces/${workspaceId}`, {
        workspaceId,
        schema: 'Workspace',
      })
    ).data
    await readTeam(team)
  } catch (failure) {
    if (failure instanceof ApiError && [403, 404].includes(failure.status)) {
      session.workspaces = session.workspaces.filter((team) => team.id !== workspaceId)
      notice.value = `${message}当前账号已无此团队访问权限。`
    } else {
      // 写入已确认；后续权限读取失败不能改报为变更未知，也不能恢复旧管理入口。
      error.value =
        failure instanceof Error ? failure.message : '当前团队权限核对失败，请刷新后继续。'
    }
  }
}
function load() {
  requestAuthorization(true)
}
function refreshAfterEditorChange() {
  // 同页保存后的后台刷新保留抽屉关闭入口和焦点；缓存返回仍必须隔离旧工作区。
  requestAuthorization(false)
}
function requestAuthorization(isolate: boolean) {
  checkingAuthorization.value ||= isolate
  authorizationFailed.value = false
  authorizationEpoch += 1
  authorizationPending = true
  candidateEpoch += 1
  candidateBusy.value = false
  void synchronizeAuthorization()
}
// 返回时可能仍有原写请求在途；等它结束再读授权，不自动重放写入或丢弃原请求。
watch(busy, (value) => {
  if (!value) void synchronizeAuthorization()
})
async function synchronizeAuthorization() {
  if (!active || busy.value || !authorizationPending) return
  authorizationPending = false
  const epoch = authorizationEpoch
  const current = () => active && epoch === authorizationEpoch
  await run(async () => {
    try {
      await session.restore()
      if (!current() || !session.me) return
      // 只刷新授权快照；相同团队的草稿、ETag及未确认请求需要继续核对。
      if (selectedTeam.value) {
        const workspaceId = selectedTeam.value.id
        try {
          const team = (
            await api.request<Workspace>(`/workspaces/${workspaceId}`, {
              workspaceId,
              schema: 'Workspace',
            })
          ).data
          if (!current()) return
          await readTeam(team, true)
        } catch (failure) {
          if (!current()) return
          if (!(failure instanceof ApiError) || ![403, 404].includes(failure.status)) throw failure
          clearSelectedTeam()
          session.workspaces = session.workspaces.filter((team) => team.id !== workspaceId)
        }
      }
      if (!current()) return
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
        if (!current()) return
        users.value = result.items
        userCursor.value = result.nextCursor
      }
      if (canManageRoles.value) {
        const result = (await api.request<RoleList>('/roles', { schema: 'RoleList' })).data
        if (!current()) return
        roles.value = result.items
        roleCursor.value = result.nextCursor
        let cursor: string | null = null
        do {
          const page: { data: PermissionList } = await api.request<PermissionList>(
            `/permissions${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`,
            { schema: 'PermissionList' }
          )
          if (!current()) return
          permissions.value.push(...page.data.items)
          cursor = page.data.nextCursor
        } while (cursor)
        permissionsReady.value = true
      }
      notice.value = '已按当前权限更新'
    } catch (failure) {
      if (!current()) return
      authorizationFailed.value = true
      error.value = failure instanceof Error ? failure.message : '权限核对失败，请重试。'
    } finally {
      if (current()) checkingAuthorization.value = false
    }
  }, true)
}
async function createTeam() {
  if (busy.value || authorizationBlocked.value || pendingCreate.value) return
  pendingCreate.value = {
    kind: 'team',
    path: '/workspaces',
    body: { name: teamName.value.trim() },
    key: crypto.randomUUID(),
  }
  await retryCreate()
}
async function retryCreate() {
  if (!pendingCreate.value || busy.value || !canRetryCreate.value) return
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
async function readTeam(team: Workspace, preserveDraft = false) {
  const epoch = ++teamRequestEpoch
  selectedTeam.value = team
  if (!preserveDraft) {
    teamDraftName.value = team.name
    memberDraft.value = null
    memberEtag.value = null
    memberUnknown.value = false
    memberSent = null
    memberNotice.value = ''
    selectedRoleIds.value = []
    memberId.value = ''
  }
  memberCursor.value = null
  members.value = []
  assignableRoles.value = []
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
    if (preserveDraft) throw failure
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
  if (busy.value || authorizationBlocked.value || memberUnknown.value || pendingCreate.value) return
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
async function editMember(member: Membership, event?: Event) {
  if (event?.currentTarget instanceof HTMLElement) editorTriggers.set('member', event.currentTarget)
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
  memberNotice.value = ''
  // busy会禁用保存控件并使其失焦，必须在进入run前记住实际操作位置。
  const focusBefore = document.activeElement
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
    } catch (failure) {
      if (!(failure instanceof ApiError) || failure.status >= 500) {
        memberUnknown.value = true
        throw new Error('尚未确认成员变更，请核对当前成员。')
      }
      if (failure.status === 412 || failure.status === 403) memberEtag.value = null
      throw failure
    }
    if (draft.userId === session.me?.user.id)
      await refreshOwnTeam(draft.workspaceId, '成员已保存。', focusBefore)
    else memberNotice.value = '成员已保存。'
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
  const focusBefore = document.activeElement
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
    if (member.userId === session.me?.user.id)
      await refreshOwnTeam(team.id, '成员已移除，团队资源继续保留。', focusBefore)
    else {
      await readTeam(team)
      notice.value = '成员已移除，团队资源继续保留'
    }
  })
}
async function toggleUser(user: PlatformUserStatus) {
  const reason = userStatusReason.value.trim()
  if (unknownMutation.value || !reason) return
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
        // 原因来自管理员本次输入，遵守账号启停契约，不能用固定占位文案代替。
        body: { status, reason },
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
function deactivate() {
  active = false
  checkingAuthorization.value = true
  authorizationEpoch += 1
  teamRequestEpoch += 1
  candidateEpoch += 1
}
onMounted(load)
onActivated(() => {
  // 首次激活已经由mounted初始化；仅缓存返回需要另开核对代次。
  if (active) return
  active = true
  load()
})
onDeactivated(deactivate)
onUnmounted(deactivate)
const uiTableRows0 = () => filteredMembers.value
type UiTableRow0 = ReturnType<typeof uiTableRows0>[number]
const uiTableRows1 = () => filteredUsers.value
type UiTableRow1 = ReturnType<typeof uiTableRows1>[number]
const uiTableRows2 = () => filteredRoles.value
type UiTableRow2 = ReturnType<typeof uiTableRows2>[number]
// 列组件独立于表格推导类型，显式绑定协议行类型才能保留单元格的严格检查。
const UiTableColumn0 = ElTableColumn<UiTableRow0>
const UiTableColumn1 = ElTableColumn<UiTableRow1>
const UiTableColumn2 = ElTableColumn<UiTableRow2>
</script>
