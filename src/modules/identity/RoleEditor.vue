<template>
  <Sheet labelledby="role-editor-title" :aria-busy="busy" @dismiss="dismiss">
    <template #header>
      <header class="flex items-center justify-between gap-4 border-b border-border px-6 py-4">
        <DialogTitle
          as="h3"
          id="role-editor-title"
          tabindex="-1"
          class="text-lg font-semibold text-foreground focus:outline-none"
        >
          {{ translate('identity.editRoleTitle', { name: role?.name ?? roleId }) }}
        </DialogTitle>
        <Button
          variant="ghost"
          size="icon-sm"
          :aria-label="translate('identity.closeRoleEditor')"
          :disabled="!!closeReason"
          :title="closeReason || undefined"
          @click="emit('close')"
        >
          <X class="size-4" aria-hidden="true" />
        </Button>
      </header>
    </template>
    <div class="space-y-5">
      <Alert v-if="error" tone="error">{{ error }}</Alert>
      <Alert v-if="notice" tone="info" role="status">{{ notice }}</Alert>
      <template v-if="role">
        <form class="space-y-3" @submit.prevent="save('name')">
          <FormField class="space-y-1.5" :id="nameId" :label="translate('identity.roleName')">
            <Input
              :id="nameId"
              v-model="name"
              required
              maxlength="120"
              :disabled="busy || unknown"
            />
          </FormField>
          <Button :disabled="!!nameReason" :title="nameReason || undefined" type="submit" size="sm">
            {{ translate('identity.saveRoleName') }}
          </Button>
        </form>
        <form class="space-y-3 border-t border-border pt-4" @submit.prevent="save('permissions')">
          <PermissionPicker
            id="role-permission-search"
            v-model="permissionIds"
            :permissions="scopedPermissions"
            :disabled="busy || unknown"
          />
          <Button
            :disabled="!!permissionsReason"
            :title="permissionsReason || undefined"
            type="submit"
            size="sm"
          >
            {{ translate('identity.saveRolePermissions') }}
          </Button>
        </form>
        <p v-if="role.system" class="text-xs text-muted-foreground">
          {{ translate('identity.systemRoleProtected') }}
        </p>
        <div v-else class="space-y-3 border-t border-border pt-4">
          <Button
            variant="ghost"
            size="sm"
            class="text-[var(--status-danger-fg)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger-fg)]"
            :disabled="!!writeReason"
            :title="writeReason || undefined"
            @click="confirmDelete = true"
          >
            {{ translate('identity.deleteRole') }}
          </Button>
          <Alert
            v-if="confirmDelete"
            tone="error"
            role="alertdialog"
            aria-labelledby="delete-role-title"
            class="space-y-2.5"
          >
            <h4 id="delete-role-title" class="text-sm font-semibold">
              {{ translate('identity.deleteRoleConfirm', { name: role.name }) }}
            </h4>
            <p class="text-xs">{{ translate('identity.reassignBeforeDelete') }}</p>
            <div class="flex flex-wrap items-center gap-2">
              <Button
                variant="destructive"
                size="sm"
                :disabled="!!writeReason"
                :title="writeReason || undefined"
                @click="remove"
              >
                {{ translate('identity.confirmDelete') }}
              </Button>
              <Button variant="outline" size="sm" :disabled="busy" @click="confirmDelete = false">
                {{ translate('identity.back') }}
              </Button>
            </div>
          </Alert>
        </div>
      </template>
      <div class="border-t border-border pt-4">
        <Button variant="outline" size="sm" :disabled="busy" @click="draft.load()">
          {{
            unknown
              ? translate('identity.verifyRoleChange')
              : role
                ? translate('identity.reloadRoleKeepDraft')
                : translate('identity.reloadRole')
          }}
        </Button>
      </div>
    </div>
  </Sheet>
</template>
<script setup lang="ts">
import { DialogTitle } from 'reka-ui'
import FormField from '@/components/ui/FormField.vue'
import { translate } from './messages'
import { computed, onMounted, ref, useId } from 'vue'
import type { Permission, Role } from '@aippt/protocol/types'
import { X } from '@lucide/vue'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Input from '@/components/ui/Input.vue'
import Sheet from '@/components/ui/Sheet.vue'
import { api, ApiError } from '../shared/api'
import PermissionPicker from '../ui/PermissionPicker.vue'
import { sameIds, useVersionedDraft } from '../shared/versioned-draft'

/**
 * 编辑一个角色：改名称、改权限集合，或删除自定义角色。三项分别带着当前版本提交。
 * 权限目录由页面提供，抽屉不再自己读一遍。
 */
const props = defineProps<{
  roleId: string
  /** 完整的权限目录。 */
  permissions: Permission[]
  /** 权限目录已经读全；没有读全时不能保存权限。 */
  permissionsReady: boolean
}>()
const emit = defineEmits<{ close: []; changed: [] }>()

type Sent =
  | { kind: 'name'; name: string }
  | { kind: 'permissions'; permissionIds: string[] }
  | { kind: 'delete' }
const nameId = useId(),
  name = ref(''),
  permissionIds = ref<string[]>([]),
  confirmDelete = ref(false)
const permissionName = (id: string) =>
  props.permissions.find((permission) => permission.id === id)?.name ?? id
const path = `/roles/${props.roleId}`
const draft = useVersionedDraft<Role, Sent>({
  read: () => api.request<Role>(path, { schema: 'Role' }),
  adopt(current) {
    name.value = current.name
    permissionIds.value = [...current.permissionIds]
  },
  matches: (sent, current) =>
    sent.kind === 'name'
      ? sent.name === current.name
      : sent.kind === 'permissions' && sameIds(sent.permissionIds, current.permissionIds),
  describe: (current, sent) =>
    sent?.kind === 'delete'
      ? translate('identity.roleStillExists')
      : translate('identity.currentRoleDraft', {
          name: current.name,
          permissions:
            current.permissionIds.map(permissionName).join(', ') || translate('identity.none'),
        }),
  onReadFailure(failure, sent) {
    // 删除的结果未知，核对时角色已经读不到：删除已经生效。
    if (!(failure instanceof ApiError) || failure.status !== 404 || sent?.kind !== 'delete')
      return false
    emit('changed')
    emit('close')
    return true
  },
  texts: {
    get readFailed() {
      return translate('identity.roleReadFailed')
    },
    get writeFailed() {
      return translate('identity.roleSaveFailed')
    },
    get confirmed() {
      return translate('identity.roleChangeConfirmed')
    },
    get conflict() {
      return translate('identity.roleChangedDraftKept')
    },
    get unknown() {
      return translate('identity.roleChangeUnknown')
    },
  },
})
const { current: role, etag, busy, saving, unknown, error, notice } = draft
const scopedPermissions = computed(() =>
  props.permissions.filter((permission) => permission.scope === role.value?.scope)
)

/** 三项写入共同的置灰原因；可以提交时为空。 */
const writeReason = computed(() => {
  if (busy.value) return translate('identity.busy')
  if (unknown.value) return translate('identity.verifyPreviousChange')
  return etag.value ? '' : translate('identity.roleVersionExpired')
})
const nameReason = computed(
  () => writeReason.value || (name.value.trim() ? '' : translate('identity.saveRoleNameRequired'))
)
const permissionsReason = computed(
  () =>
    writeReason.value ||
    (props.permissionsReady ? '' : translate('identity.permissionDirectoryLoading'))
)
const closeReason = computed(() => {
  if (saving.value) return translate('identity.savingCloseReason')
  return unknown.value ? translate('identity.unknownCloseReason') : ''
})
function dismiss() {
  if (closeReason.value) return
  if (confirmDelete.value) confirmDelete.value = false
  else emit('close')
}

async function save(kind: 'name' | 'permissions') {
  const version = etag.value
  if (!version || (kind === 'name' ? nameReason.value : permissionsReason.value)) return
  const nextName = name.value.trim(),
    nextIds = [...permissionIds.value]
  const saved = await (kind === 'name'
    ? draft.submit({ kind, name: nextName }, () =>
        api.request<Role>(path, {
          method: 'PATCH',
          body: { name: nextName },
          etag: version,
          schema: 'Role',
        })
      )
    : draft.submit({ kind, permissionIds: nextIds }, () =>
        api.request<Role>(`${path}/permissions`, {
          method: 'PUT',
          body: { permissionIds: nextIds },
          etag: version,
          schema: 'Role',
        })
      ))
  if (!saved) return
  role.value = saved.data
  notice.value =
    kind === 'name'
      ? translate('identity.roleNameSaved')
      : translate('identity.rolePermissionsSaved')
  emit('changed')
}
async function remove() {
  const version = etag.value
  if (!version || writeReason.value) return
  const removed = await draft.submit({ kind: 'delete' }, async () => {
    await api.request(path, { method: 'DELETE', etag: version })
    return { etag: null }
  })
  if (!removed) return
  emit('changed')
  emit('close')
}
onMounted(() => draft.load())
</script>
