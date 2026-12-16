<template>
  <Card as="section" class="space-y-4 p-6" aria-labelledby="users-title">
    <div class="flex flex-wrap items-start justify-between gap-4">
      <h2 id="users-title" class="text-title font-semibold text-foreground">
        {{ translate('identity.accountsTitle') }}
      </h2>
      <Button
        v-if="users.canManage"
        data-editor-trigger="credential:new"
        size="sm"
        :disabled="page.busy"
        :title="page.busy ? busyReason : undefined"
        @click="openCredential(undefined, $event)"
      >
        {{ translate('identity.createLocalAccountTitle') }}
      </Button>
      <Badge v-else tone="neutral">{{ translate('identity.readOnly') }}</Badge>
    </div>
    <IdentityFilter
      v-model="filter"
      :label="translate('identity.filterAccounts')"
      :placeholder="translate('identity.filterAccountsPlaceholder')"
      :loaded="translate('identity.loadedAccounts', { count: users.items.length })"
      :total="users.items.length"
      :matches="visibleUsers.length"
    />
    <Table v-if="visibleUsers.length" :label="translate('identity.accountsTable')">
      <TableHeader>
        <TableRow>
          <TableHead class="min-w-[180px]">{{ translate('identity.account') }}</TableHead>
          <TableHead class="min-w-[150px]">{{ translate('identity.userId') }}</TableHead>
          <TableHead class="min-w-[120px]">{{ translate('identity.status') }}</TableHead>
          <TableHead class="min-w-[180px]">{{
            translate('identity.platformPermissions')
          }}</TableHead>
          <TableHead
            v-if="users.canManage || users.canAssignRoles"
            class="min-w-[220px] text-right"
          >
            {{ translate('identity.actions') }}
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
          <TableCell class="font-mono text-xs text-muted-foreground">
            <div class="copy-host flex items-center gap-1.5">
              <span>{{ user.id }}</span>
              <CopyButton :text="user.id" :target="translate('identity.userId')" reveal-on-hover />
            </div>
          </TableCell>
          <TableCell class="whitespace-nowrap">
            <Badge :tone="user.status === 'active' ? 'success' : 'neutral'">
              {{
                user.status === 'active'
                  ? translate('identity.enabled')
                  : translate('identity.disabled')
              }}
            </Badge>
          </TableCell>
          <TableCell>
            <Accordion v-if="user.platformActions.length">
              <AccordionItem
                value="perms"
                :title="
                  translate('identity.permissionsCount', { count: user.platformActions.length })
                "
              >
                <ul class="space-y-1 pl-4 text-xs text-muted-foreground list-disc">
                  <li v-for="action in user.platformActions" :key="action">
                    {{ directory.actionLabel(action) }}
                  </li>
                </ul>
              </AccordionItem>
            </Accordion>
            <span v-else class="text-xs text-muted-foreground">{{
              translate('identity.noPlatformPermissions')
            }}</span>
          </TableCell>
          <TableCell v-if="users.canManage || users.canAssignRoles" class="whitespace-nowrap">
            <div class="flex flex-wrap items-center justify-end gap-1.5">
              <Button
                v-if="users.canManage"
                variant="outline"
                size="sm"
                aria-haspopup="dialog"
                :data-editor-trigger="'status:' + user.id"
                :disabled="!!toggleReason"
                :title="toggleReason || undefined"
                @click="openStatus(user, $event)"
              >
                {{
                  user.status === 'active'
                    ? translate('identity.disable')
                    : translate('identity.enable')
                }}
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
                {{ translate('identity.bindingTitle') }}
              </Button>
              <Button
                v-if="users.canManage"
                variant="ghost"
                size="sm"
                :disabled="page.busy || !!page.uncertain"
                @click="openRename(user, $event)"
              >
                {{ translate('identity.editName') }}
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
                {{ translate('identity.localLogin') }}
              </Button>
            </div>
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
    <EmptyState
      v-if="!visibleUsers.length && !page.busy"
      :title="translate('identity.noMatchingAccountsLoaded')"
    />
    <LoadMoreButton v-if="users.cursor" :disabled="page.busy" @click="users.more">
      {{ translate('identity.loadMoreAccounts') }}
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
      v-if="statusUser && users.canManage && !page.blocked"
      open
      :title="
        translate(
          statusUser.status === 'active' ? 'identity.disableAccount' : 'identity.enableAccount'
        )
      "
      :close-disabled="page.busy"
      class="w-[460px]"
      @dismiss="closeStatus"
    >
      <form class="space-y-4" @submit.prevent="submitStatus">
        <div class="flex items-center gap-3">
          <Avatar :fallback="statusUser.displayName.slice(0, 1)" />
          <div class="min-w-0 break-all">
            <strong class="block font-semibold">{{ statusUser.displayName }}</strong>
            <span class="font-mono text-xs text-muted-foreground">{{ statusUser.id }}</span>
          </div>
        </div>
        <FormField
          class="space-y-1.5"
          :id="reasonId"
          :label="translate('identity.accountStatusReason')"
          required
        >
          <Input
            :id="reasonId"
            v-model="reason"
            maxlength="200"
            autofocus
            required
            :disabled="page.busy"
            :placeholder="translate('identity.accountStatusReasonPlaceholder')"
          />
        </FormField>
        <Alert v-if="statusError" tone="error">{{ statusError }}</Alert>
        <div class="flex justify-end gap-2">
          <Button variant="outline" :disabled="page.busy" @click="closeStatus">{{
            translate('identity.cancel')
          }}</Button>
          <Button
            type="submit"
            :variant="statusUser.status === 'active' ? 'destructive' : 'default'"
            :disabled="!!toggleReason || !reason.trim()"
          >
            {{ translate(statusUser.status === 'active' ? 'identity.disable' : 'identity.enable') }}
          </Button>
        </div>
      </form>
    </Dialog>
    <Dialog
      v-if="renamingUser && users.canManage"
      open
      class="w-[min(460px,calc(100vw-48px))]"
      labelledby="user-rename-title"
      @dismiss="closeRename"
    >
      <header class="flex items-start justify-between gap-4 border-b border-border pb-3">
        <DialogTitle as="h3" id="user-rename-title" class="text-base font-semibold text-foreground">
          {{ translate('identity.editAccountName') }}
        </DialogTitle>
        <Button variant="outline" size="sm" :disabled="page.busy" @click="closeRename">{{
          translate('identity.close')
        }}</Button>
      </header>
      <form class="space-y-4 pt-4" @submit.prevent="submitRename">
        <FormField
          class="space-y-1.5"
          id="user-rename-input"
          :label="translate('identity.displayNameLabel')"
          required
        >
          <Input
            id="user-rename-input"
            v-model="renameDraft"
            maxlength="120"
            required
            :disabled="page.busy"
          />
        </FormField>
        <div class="flex items-center justify-end gap-2">
          <Button variant="outline" size="sm" :disabled="page.busy" @click="closeRename">
            {{ translate('identity.cancel') }}
          </Button>
          <Button
            type="submit"
            size="sm"
            :disabled="
              page.busy || !renameDraft.trim() || renameDraft.trim() === renamingUser.displayName
            "
          >
            {{ translate('identity.saveName') }}
          </Button>
        </div>
      </form>
    </Dialog>
  </Card>
</template>
<script setup lang="ts">
import { DialogTitle } from 'reka-ui'
import { translate } from './messages'
import { computed, ref, useId, watch } from 'vue'
import type { PlatformUserStatus } from '@aippt/protocol/types'
import Accordion from '@/components/ui/Accordion.vue'
import AccordionItem from '@/components/ui/AccordionItem.vue'
import Alert from '@/components/ui/Alert.vue'
import Avatar from '@/components/ui/Avatar.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import CopyButton from '@/components/ui/CopyButton.vue'
import Dialog from '@/components/ui/Dialog.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import Input from '@/components/ui/Input.vue'
import FormField from '@/components/ui/FormField.vue'
import Table from '@/components/ui/Table.vue'
import TableBody from '@/components/ui/TableBody.vue'
import TableCell from '@/components/ui/TableCell.vue'
import TableHead from '@/components/ui/TableHead.vue'
import TableHeader from '@/components/ui/TableHeader.vue'
import TableRow from '@/components/ui/TableRow.vue'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import { useEditorReturn } from './editor-return'
import IdentityFilter from './IdentityFilter.vue'
import LocalCredentialEditor from './LocalCredentialEditor.vue'
import UserRoleEditor from './UserRoleEditor.vue'
import type { IdentityPage } from './use-identity-page'
import type { PlatformUsers } from './use-platform-users'
import type { RoleDirectory } from './use-role-directory'

/** “系统账号”分区：账号列表、启用与停用、角色分配和本地登录设置。 */
const props = defineProps<{ page: IdentityPage; users: PlatformUsers; directory: RoleDirectory }>()
const busyReason = computed(() => translate('identity.busy'))

const filter = ref(''),
  reasonId = useId(),
  statusUser = ref<PlatformUserStatus | null>(null),
  statusError = ref(''),
  reason = ref('')
const assigning = ref<string | null>(null),
  credential = ref<{ userId?: string } | null>(null),
  renamingUser = ref<PlatformUserStatus | null>(null),
  renameDraft = ref('')
const rolesReturn = useEditorReturn(() => props.page.busy),
  statusReturn = useEditorReturn(() => props.page.busy),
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
  if (props.page.busy) return busyReason.value
  if (props.page.uncertain)
    return translate('identity.verifyChangeReason', { label: props.page.uncertain.label })
  return ''
})
function openStatus(user: PlatformUserStatus, event: Event) {
  statusReturn.remember(event)
  statusUser.value = user
}
function closeStatus() {
  statusUser.value = null
  statusError.value = ''
  reason.value = ''
  void statusReturn.closed()
}
async function submitStatus() {
  const user = statusUser.value
  if (!user || !reason.value.trim() || toggleReason.value) return
  statusError.value = ''
  await props.users.toggle(user, reason.value.trim())
  if (statusUser.value !== user) return
  // 结果待核对或目标状态已变时，回到列表显示最新状态和核对入口。
  const current = props.users.items.find((item) => item.id === user.id)
  if (!props.page.error || props.page.uncertain || current?.status !== user.status) closeStatus()
  else statusError.value = props.page.error
}
watch(
  () => props.page.blocked || !props.users.canManage,
  (blocked) => {
    if (blocked && statusUser.value) closeStatus()
  }
)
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
