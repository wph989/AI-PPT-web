<template>
  <Card as="section" class="space-y-5 p-6" aria-labelledby="users-title">
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h2 id="users-title" class="text-base font-semibold text-foreground">账号列表</h2>
        <p class="mt-1 text-sm text-muted-foreground">
          组织与本地账号共用用户身份、启停状态和角色。
        </p>
      </div>
      <Button
        v-if="users.canManage"
        data-editor-trigger="credential:new"
        size="sm"
        :disabled="page.busy"
        :title="page.busy ? busyReason : undefined"
        @click="openCredential(undefined, $event)"
      >
        创建本地账号
      </Button>
      <Badge v-else tone="neutral">只读</Badge>
    </div>
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div class="min-w-[240px] max-w-sm flex-1 space-y-1.5">
        <label :for="filterId" class="block text-xs font-medium text-muted-foreground">
          筛选已加载账号
        </label>
        <Input :id="filterId" v-model="filter" clearable placeholder="按姓名或用户 ID 筛选" />
      </div>
      <span class="whitespace-nowrap text-xs text-muted-foreground">
        已加载 {{ users.items.length }} 个账号
      </span>
    </div>
    <div v-if="users.canManage" class="space-y-1.5 rounded-xl bg-secondary p-4">
      <label :for="reasonId" class="block text-xs font-medium text-muted-foreground">
        账号状态变更原因
      </label>
      <Input
        :id="reasonId"
        v-model="reason"
        maxlength="200"
        :disabled="page.busy || !!page.uncertain"
        placeholder="说明启用或停用账号的原因"
      />
    </div>
    <div class="overflow-x-auto" tabindex="0" role="region" aria-label="系统账号，可横向滚动查看">
      <Table v-if="visibleUsers.length">
        <TableHeader>
          <TableRow>
            <TableHead class="min-w-[180px]">账号</TableHead>
            <TableHead class="min-w-[150px]">用户 ID</TableHead>
            <TableHead class="min-w-[120px]">状态</TableHead>
            <TableHead class="min-w-[180px]">平台权限</TableHead>
            <TableHead v-if="users.canManage || users.canAssignRoles" class="min-w-[220px]">
              操作
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow v-for="user in visibleUsers" :key="user.id">
            <TableCell>
              <div class="flex items-center gap-2.5 min-w-[140px]">
                <Avatar :fallback="user.displayName.slice(0, 1)" size="sm" />
                <strong class="font-semibold text-foreground">{{ user.displayName }}</strong>
              </div>
            </TableCell>
            <TableCell class="font-mono text-xs text-muted-foreground">{{ user.id }}</TableCell>
            <TableCell class="whitespace-nowrap">
              <Badge :tone="user.status === 'active' ? 'success' : 'neutral'">
                {{ user.status === 'active' ? '已启用' : '已停用' }}
              </Badge>
            </TableCell>
            <TableCell>
              <Accordion v-if="user.platformActions.length">
                <AccordionItem value="perms" :title="`${user.platformActions.length} 项平台权限`">
                  <ul class="space-y-1 pl-4 text-xs text-muted-foreground list-disc">
                    <li v-for="action in user.platformActions" :key="action">
                      {{ directory.actionLabel(action) }}
                    </li>
                  </ul>
                </AccordionItem>
              </Accordion>
              <span v-else class="text-xs text-muted-foreground">未授予平台权限</span>
            </TableCell>
            <TableCell v-if="users.canManage || users.canAssignRoles" class="whitespace-nowrap">
              <div class="flex flex-wrap items-center gap-1.5">
                <Button
                  v-if="users.canManage"
                  variant="outline"
                  size="sm"
                  :disabled="!!toggleReason"
                  :title="toggleReason || undefined"
                  @click="users.toggle(user, reason.trim(), clearReason)"
                >
                  {{ user.status === 'active' ? '停用' : '启用' }}
                </Button>
                <Button
                  v-if="users.canAssignRoles"
                  variant="outline"
                  size="sm"
                  :data-editor-trigger="'user:' + user.id"
                  :disabled="page.busy"
                  :title="page.busy ? busyReason : undefined"
                  @click="openRoles(user.id, $event)"
                >
                  分配角色
                </Button>
                <Button
                  v-if="users.canManage"
                  variant="ghost"
                  size="sm"
                  :disabled="page.busy || !!page.uncertain"
                  @click="openRename(user, $event)"
                >
                  编辑姓名
                </Button>
                <Button
                  v-if="users.canManage"
                  variant="ghost"
                  size="sm"
                  :data-editor-trigger="'credential:' + user.id"
                  :disabled="page.busy"
                  :title="page.busy ? busyReason : undefined"
                  @click="openCredential(user.id, $event)"
                >
                  本地登录
                </Button>
              </div>
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
      <EmptyState v-if="!visibleUsers.length && !page.busy" title="暂无符合条件的已加载账号。" />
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
    <Dialog
      v-if="renamingUser && users.canManage"
      open
      class="w-[min(460px,calc(100vw-48px))]"
      labelledby="user-rename-title"
      @dismiss="closeRename"
    >
      <header class="flex items-start justify-between gap-4 border-b border-border pb-3">
        <h3 id="user-rename-title" class="text-base font-semibold text-foreground">编辑账号姓名</h3>
        <Button variant="outline" size="sm" :disabled="page.busy" @click="closeRename">关闭</Button>
      </header>
      <form class="space-y-4 pt-4" @submit.prevent="submitRename">
        <div class="space-y-1.5">
          <label for="user-rename-input" class="block text-xs font-medium text-muted-foreground">
            显示姓名
          </label>
          <Input
            id="user-rename-input"
            v-model="renameDraft"
            maxlength="120"
            required
            :disabled="page.busy"
          />
        </div>
        <div class="flex items-center justify-end gap-2">
          <Button variant="outline" size="sm" :disabled="page.busy" @click="closeRename">
            取消
          </Button>
          <Button
            type="submit"
            size="sm"
            :disabled="
              page.busy || !renameDraft.trim() || renameDraft.trim() === renamingUser.displayName
            "
          >
            保存姓名
          </Button>
        </div>
      </form>
    </Dialog>
  </Card>
</template>
<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import type { PlatformUserStatus } from '@aippt/protocol/types'
import Accordion from '@/components/ui/Accordion.vue'
import AccordionItem from '@/components/ui/AccordionItem.vue'
import Avatar from '@/components/ui/Avatar.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Dialog from '@/components/ui/Dialog.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import Input from '@/components/ui/Input.vue'
import Table from '@/components/ui/Table.vue'
import TableBody from '@/components/ui/TableBody.vue'
import TableCell from '@/components/ui/TableCell.vue'
import TableHead from '@/components/ui/TableHead.vue'
import TableHeader from '@/components/ui/TableHeader.vue'
import TableRow from '@/components/ui/TableRow.vue'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import { useEditorReturn } from './editor-return'
import LocalCredentialEditor from './LocalCredentialEditor.vue'
import UserRoleEditor from './UserRoleEditor.vue'
import type { IdentityPage } from './use-identity-page'
import type { PlatformUsers } from './use-platform-users'
import type { RoleDirectory } from './use-role-directory'

/** “系统账号”分区：账号列表、启用与停用、角色分配和本地登录设置。 */
const props = defineProps<{ page: IdentityPage; users: PlatformUsers; directory: RoleDirectory }>()
const busyReason = '正在处理，请稍候'

const filter = ref(''),
  filterId = useId(),
  reasonId = useId(),
  /** 本次启用或停用的原因；变更确认生效后清空，不带到下一次操作。 */
  reason = ref('')
const assigning = ref<string | null>(null),
  credential = ref<{ userId?: string } | null>(null),
  renamingUser = ref<PlatformUserStatus | null>(null),
  renameDraft = ref('')
const rolesReturn = useEditorReturn(() => props.page.busy),
  credentialReturn = useEditorReturn(() => props.page.busy),
  renameReturn = useEditorReturn(() => props.page.busy)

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
function openRename(user: PlatformUserStatus, event: Event) {
  renameReturn.remember(event)
  renamingUser.value = user
  renameDraft.value = user.displayName
}
function closeRename() {
  renamingUser.value = null
  void renameReturn.closed()
}
async function submitRename() {
  const user = renamingUser.value
  if (!user || !renameDraft.value.trim()) return
  await props.users.rename(user, renameDraft.value.trim())
  closeRename()
}
</script>
