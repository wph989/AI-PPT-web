<template>
  <section class="space-y-3" aria-labelledby="users-title">
    <h2 id="users-title" class="sr-only">{{ translate('identity.accountsTitle') }}</h2>

    <DataToolbar>
      <template #search>
        <form class="flex items-center gap-2" @submit.prevent="submitSearch">
          <div class="relative min-w-[220px] flex-1">
            <Search
              class="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              v-model="draftQuery"
              size="sm"
              clearable
              maxlength="120"
              class="pl-8"
              :aria-label="translate('identity.filterAccounts')"
              :placeholder="translate('identity.filterAccountsPlaceholder')"
              :disabled="page.busy"
              @clear="submitSearch"
            />
          </div>
          <Button variant="outline" size="sm" type="submit" :disabled="page.busy">
            {{ translate('identity.search') }}
          </Button>
        </form>
      </template>

      <template #filters>
        <Select
          v-model="draftStatus"
          size="sm"
          class="w-[120px]"
          :aria-label="translate('identity.status')"
          :options="statusOptions"
          :disabled="page.busy"
          @change="submitSearch"
        />
      </template>

      <template #actions>
        <Button
          v-if="users.canManage"
          data-editor-trigger="credential:new"
          size="sm"
          :disabled="page.busy"
          :title="page.busy ? busyReason : undefined"
          @click="openCredential(undefined, $event)"
        >
          <Plus class="size-3.5" aria-hidden="true" />
          {{ translate('identity.createLocalAccountTitle') }}
        </Button>
        <Badge v-else tone="neutral">{{ translate('identity.readOnly') }}</Badge>
      </template>
    </DataToolbar>

    <div class="data-table-frame">
      <table
        v-if="users.items.length"
        class="data-table"
        :aria-label="translate('identity.accountsTable')"
      >
        <thead>
          <tr>
            <th class="w-[28%]">{{ translate('identity.account') }}</th>
            <th class="w-[18%]">{{ translate('identity.userId') }}</th>
            <th class="w-[14%]">{{ translate('identity.status') }}</th>
            <th class="w-[24%]">{{ translate('identity.platformPermissions') }}</th>
            <th v-if="users.canManage || users.canAssignRoles" class="w-[150px] text-right">
              {{ translate('identity.actions') }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="user in users.items" :key="user.id">
            <td class="max-w-0">
              <div class="flex items-center gap-2.5 min-w-0">
                <Avatar :fallback="user.displayName.slice(0, 1)" size="sm" />
                <strong class="truncate font-medium text-foreground">{{ user.displayName }}</strong>
              </div>
            </td>
            <td class="whitespace-nowrap font-mono text-xs text-muted-foreground">
              <div class="copy-host inline-flex items-center gap-1.5">
                <span :title="user.id">{{ user.id.slice(0, 8) }}…</span>
                <CopyButton
                  :text="user.id"
                  :target="translate('identity.userId')"
                  reveal-on-hover
                />
              </div>
            </td>
            <td class="whitespace-nowrap">
              <Badge :tone="user.status === 'active' ? 'success' : 'neutral'">
                {{
                  user.status === 'active'
                    ? translate('identity.enabled')
                    : translate('identity.disabled')
                }}
              </Badge>
            </td>
            <td class="max-w-0">
              <template v-if="user.platformActions.length">
                <div class="flex flex-nowrap items-center gap-1 overflow-hidden">
                  <Badge
                    v-for="action in user.platformActions.slice(0, 2)"
                    :key="action"
                    tone="neutral"
                  >
                    {{ directory.actionLabel(action) }}
                  </Badge>
                  <Badge v-if="user.platformActions.length > 2" tone="neutral">
                    +{{ user.platformActions.length - 2 }}
                  </Badge>
                </div>
              </template>
              <span v-else class="text-xs text-muted-foreground">
                {{ translate('identity.noPlatformPermissions') }}
              </span>
            </td>
            <td v-if="users.canManage || users.canAssignRoles" class="whitespace-nowrap text-right">
              <div class="inline-flex items-center justify-end gap-1">
                <Button
                  v-if="users.canAssignRoles"
                  variant="ghost"
                  size="sm"
                  class="h-7 px-2 text-[12px]"
                  :data-editor-trigger="'user:' + user.id"
                  :disabled="page.busy"
                  :title="page.busy ? busyReason : undefined"
                  @click="openRoles(user.id, $event)"
                >
                  {{ translate('identity.bindingTitle') }}
                </Button>
                <RowActionMenu
                  v-if="users.canManage"
                  :label="`${user.displayName} ${translate('identity.actions')}`"
                  :items="userMenuItems(user)"
                  @select="(key, ev) => onUserMenuSelect(user, key, ev)"
                />
              </div>
            </td>
          </tr>
        </tbody>
      </table>
      <EmptyState
        v-else-if="!page.busy"
        :title="translate('identity.noMatchingAccountsLoaded')"
        class="border-0 py-10"
      />
    </div>

    <CursorPager
      id="users-page-size"
      :page="users.pageIndex + 1"
      :count="users.items.length"
      :total="users.total"
      :size="users.limit"
      :has-next="!!users.cursor"
      :disabled="page.busy"
      @size="users.resize"
      @first="users.firstPage()"
      @previous="users.previous()"
      @next="users.next()"
    />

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
          <Button variant="outline" type="button" :disabled="page.busy" @click="closeStatus">
            {{ translate('identity.cancel') }}
          </Button>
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
        <Button variant="outline" size="sm" :disabled="page.busy" @click="closeRename">
          {{ translate('identity.close') }}
        </Button>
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
          <Button
            variant="outline"
            size="sm"
            type="button"
            :disabled="page.busy"
            @click="closeRename"
          >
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
  </section>
</template>

<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { DialogTitle } from 'reka-ui'
import { Plus, Search } from '@lucide/vue'
import type { PlatformUserStatus } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Avatar from '@/components/ui/Avatar.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import CopyButton from '@/components/ui/CopyButton.vue'
import Dialog from '@/components/ui/Dialog.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import FormField from '@/components/ui/FormField.vue'
import Input from '@/components/ui/Input.vue'
import Select from '@/components/ui/Select.vue'
import CursorPager from '../ui/CursorPager.vue'
import DataToolbar from '../ui/DataToolbar.vue'
import RowActionMenu, { type RowActionItem } from '../ui/RowActionMenu.vue'
import { useEditorReturn } from './editor-return'
import LocalCredentialEditor from './LocalCredentialEditor.vue'
import { translate } from './messages'
import type { IdentityPage } from './use-identity-page'
import type { PlatformUsers } from './use-platform-users'
import type { RoleDirectory } from './use-role-directory'
import UserRoleEditor from './UserRoleEditor.vue'

const props = defineProps<{ page: IdentityPage; users: PlatformUsers; directory: RoleDirectory }>()
const busyReason = computed(() => translate('identity.busy'))

const draftQuery = ref(props.users.query)
const draftStatus = ref(props.users.status)
const reasonId = useId()
const statusUser = ref<PlatformUserStatus | null>(null)
const statusError = ref('')
const reason = ref('')
const assigning = ref<string | null>(null)
const credential = ref<{ userId?: string } | null>(null)
const renamingUser = ref<PlatformUserStatus | null>(null)
const renameDraft = ref('')

const rolesReturn = useEditorReturn(() => props.page.busy)
const statusReturn = useEditorReturn(() => props.page.busy)
const credentialReturn = useEditorReturn(() => props.page.busy)
const renameReturn = useEditorReturn(() => props.page.busy)

const statusOptions = computed(() => [
  { label: translate('全部状态'), value: '' },
  { label: translate('identity.enabled'), value: 'active' },
  { label: translate('identity.disabled'), value: 'disabled' },
])

function submitSearch() {
  void props.users.search(draftQuery.value, draftStatus.value)
}

const toggleReason = computed(() => {
  if (props.page.busy) return busyReason.value
  if (props.page.uncertain)
    return translate('identity.verifyChangeReason', { label: props.page.uncertain.label })
  return ''
})

function userMenuItems(user: PlatformUserStatus): RowActionItem[] {
  return [
    {
      key: 'rename',
      label: translate('identity.editName'),
      disabled: props.page.busy || !!props.page.uncertain,
    },
    {
      key: 'credential',
      label: translate('identity.localLogin'),
      disabled: props.page.busy,
    },
    {
      key: 'status',
      label:
        user.status === 'active' ? translate('identity.disable') : translate('identity.enable'),
      danger: user.status === 'active',
      separatorBefore: true,
      disabled: !!toggleReason.value,
    },
  ]
}

function onUserMenuSelect(
  user: PlatformUserStatus,
  key: string,
  event: Event | HTMLElement | null
) {
  if (key === 'rename') openRename(user, event)
  else if (key === 'credential') openCredential(user.id, event)
  else if (key === 'status') openStatus(user, event)
}

function openStatus(user: PlatformUserStatus, event: Event | HTMLElement | null) {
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
function openRoles(userId: string, event: Event | HTMLElement | null) {
  rolesReturn.remember(event)
  assigning.value = userId
}
function closeRoles() {
  assigning.value = null
  void rolesReturn.closed()
}
function openCredential(userId: string | undefined, event: Event | HTMLElement | null) {
  credentialReturn.remember(event)
  credential.value = { userId }
}
function closeCredential() {
  credential.value = null
  void credentialReturn.closed()
}
function openRename(user: PlatformUserStatus, event: Event | HTMLElement | null) {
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
