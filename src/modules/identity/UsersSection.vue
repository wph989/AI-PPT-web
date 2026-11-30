<template>
  <SurfaceCard as="section" variant="panel" class="panel wide" aria-labelledby="users-title">
    <div class="panel-heading">
      <div>
        <h2 id="users-title">账号列表</h2>
        <p class="muted">组织与本地账号共用用户身份、启停状态和角色。</p>
      </div>
      <ElButton
        v-if="users.canManage"
        data-editor-trigger="credential:new"
        :disabled="page.busy"
        :title="page.busy ? busyReason : undefined"
        type="primary"
        @click="openCredential(undefined, $event)"
      >
        创建本地账号
      </ElButton>
      <span v-else class="design-pill">只读</span>
    </div>
    <div class="list-toolbar">
      <label>筛选已加载账号<input v-model="filter" placeholder="按姓名或用户 ID 筛选" /></label
      ><span class="count-label">已加载 {{ users.items.length }} 个账号</span>
    </div>
    <label v-if="users.canManage" class="form-surface"
      >账号状态变更原因<input
        v-model="reason"
        maxlength="200"
        :disabled="page.busy || !!page.uncertain"
        placeholder="说明启用或停用账号的原因"
    /></label>
    <div class="table-scroll" tabindex="0" role="region" aria-label="系统账号，可横向滚动查看">
      <ResourceTable :data="visibleUsers" hide-empty>
        <UserColumn min-width="200">
          <template #header>账号</template>
          <template #default="{ row: user }">
            <div class="account-name">
              <span class="account-avatar" aria-hidden="true">{{
                user.displayName.slice(0, 1)
              }}</span><strong>{{ user.displayName }}</strong>
            </div>
          </template>
        </UserColumn>
        <UserColumn min-width="160">
          <template #header>用户 ID</template>
          <template #default="{ row: user }">{{ user.id }}</template>
        </UserColumn>
        <UserColumn min-width="160">
          <template #header>状态</template>
          <template #default="{ row: user }">
            <span class="state-badge" :class="{ disabled: user.status !== 'active' }">{{
              user.status === 'active' ? '已启用' : '已停用'
            }}</span>
          </template>
        </UserColumn>
        <UserColumn min-width="160">
          <template #header>平台权限</template>
          <template #default="{ row: user }">
            <details v-if="user.platformActions.length" class="permission-summary">
              <summary>{{ user.platformActions.length }} 项平台权限</summary>
              <ul>
                <li v-for="action in user.platformActions" :key="action">
                  {{ directory.actionLabel(action) }}
                </li>
              </ul>
            </details>
            <span v-else class="muted">未授予平台权限</span>
          </template>
        </UserColumn>
        <UserColumn v-if="users.canManage || users.canAssignRoles" min-width="240">
          <template #header>操作</template>
          <template #default="{ row: user }">
            <ElButton
              v-if="users.canManage"
              :disabled="!!toggleReason"
              :title="toggleReason || undefined"
              native-type="button"
              @click="users.toggle(user, reason.trim(), clearReason)"
            >
              {{ user.status === 'active' ? '停用' : '启用' }}
            </ElButton>
            <ElButton
              v-if="users.canAssignRoles"
              :data-editor-trigger="'user:' + user.id"
              :disabled="page.busy"
              :title="page.busy ? busyReason : undefined"
              native-type="button"
              @click="openRoles(user.id, $event)"
            >
              分配角色
            </ElButton>
            <ElButton
              v-if="users.canManage"
              :data-editor-trigger="'credential:' + user.id"
              :disabled="page.busy"
              :title="page.busy ? busyReason : undefined"
              native-type="button"
              @click="openCredential(user.id, $event)"
            >
              本地登录
            </ElButton>
          </template>
        </UserColumn>
      </ResourceTable>
      <p v-if="!visibleUsers.length && !page.busy" class="empty">暂无符合条件的已加载账号。</p>
    </div>
    <LoadMoreButton v-if="users.cursor" :disabled="page.busy" @click="users.more">
      加载更多账号
    </LoadMoreButton>
    <UserRoleEditor
      v-if="assigning && users.canAssignRoles"
      :key="assigning"
      :user-id="assigning"
      :roles="directory.allRoles"
      @close="closeRoles"
      @changed="page.refresh(false)"
    />
    <LocalCredentialEditor
      v-if="credential && users.canManage"
      :key="credential.userId ?? 'new'"
      :user-id="credential.userId"
      @close="closeCredential"
      @changed="page.refresh(false)"
    />
  </SurfaceCard>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { ElButton, ElTableColumn } from 'element-plus'
import type { PlatformUserStatus } from '@aippt/protocol/types'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import ResourceTable from '../ui/ResourceTable.vue'
import SurfaceCard from '../ui/SurfaceCard.vue'
import { useEditorReturn } from './editor-return'
import LocalCredentialEditor from './LocalCredentialEditor.vue'
import UserRoleEditor from './UserRoleEditor.vue'
import type { IdentityPage } from './use-identity-page'
import type { PlatformUsers } from './use-platform-users'
import type { RoleDirectory } from './use-role-directory'

/** “系统账号”分区：账号列表、启用与停用、角色分配和本地登录设置。 */
const props = defineProps<{ page: IdentityPage; users: PlatformUsers; directory: RoleDirectory }>()
// 列组件不随表格推导行类型，显式绑定协议类型才能保留单元格的严格检查。
const UserColumn = ElTableColumn<PlatformUserStatus>
const busyReason = '正在处理，请稍候'

const filter = ref(''),
  /** 本次启用或停用的原因；变更确认生效后清空，不带到下一次操作。 */
  reason = ref('')
const assigning = ref<string | null>(null),
  credential = ref<{ userId?: string } | null>(null)
const rolesReturn = useEditorReturn(() => props.page.busy),
  credentialReturn = useEditorReturn(() => props.page.busy)

// 只筛选已经加载的账号：游标的第一页不能冒充全量搜索。
const visibleUsers = computed(() => {
  const keyword = filter.value.trim().toLocaleLowerCase()
  return props.users.items.filter((user) =>
    `${user.displayName} ${user.id}`.toLocaleLowerCase().includes(keyword)
  )
})
const toggleReason = computed(() => {
  if (props.page.busy) return busyReason
  if (props.page.uncertain) return `${props.page.uncertain.label}的结果待核对，请先核对当前状态`
  return reason.value.trim() ? '' : '请先在上方填写账号状态变更原因'
})
function clearReason() {
  reason.value = ''
}
function openRoles(userId: string, event: Event) {
  rolesReturn.remember(event)
  assigning.value = userId
}
function closeRoles() {
  assigning.value = null
  void rolesReturn.closed()
}
function openCredential(userId: string | undefined, event: Event) {
  credentialReturn.remember(event)
  credential.value = { userId }
}
function closeCredential() {
  credential.value = null
  void credentialReturn.closed()
}
</script>
