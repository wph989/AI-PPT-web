<template>
  <Sheet labelledby="role-editor-title" :aria-busy="busy" @dismiss="dismiss">
    <div class="space-y-5">
      <header class="flex items-center justify-between gap-4 border-b border-border pb-4">
        <h3
          id="role-editor-title"
          tabindex="-1"
          class="text-lg font-semibold text-foreground focus:outline-none"
        >
          编辑角色 · {{ role?.name ?? roleId }}
        </h3>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="关闭角色编辑"
          :disabled="!!closeReason"
          :title="closeReason || undefined"
          @click="emit('close')"
        >
          <X class="size-4" aria-hidden="true" />
        </Button>
      </header>
      <Alert v-if="error" tone="error">{{ error }}</Alert>
      <Alert v-if="notice" tone="info" role="status">{{ notice }}</Alert>
      <template v-if="role">
        <form class="space-y-3" @submit.prevent="save('name')">
          <div class="space-y-1.5">
            <label :for="nameId" class="block text-sm font-medium text-foreground">角色名称</label>
            <Input
              :id="nameId"
              v-model="name"
              required
              maxlength="120"
              :disabled="busy || unknown"
            />
          </div>
          <Button :disabled="!!nameReason" :title="nameReason || undefined" type="submit" size="sm">
            保存名称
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
            保存权限
          </Button>
        </form>
        <p v-if="role.system" class="text-xs text-muted-foreground">
          系统角色不可删除，内置管理员的最小权限由服务器保护。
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
            删除角色
          </Button>
          <Alert
            v-if="confirmDelete"
            tone="error"
            role="alertdialog"
            aria-labelledby="delete-role-title"
            class="space-y-2.5"
          >
            <h4 id="delete-role-title" class="text-sm font-semibold">删除 {{ role.name }}？</h4>
            <p class="text-xs">已有绑定的角色须先重新分配，服务器会拒绝删除。</p>
            <div class="flex flex-wrap items-center gap-2">
              <Button
                variant="destructive"
                size="sm"
                :disabled="!!writeReason"
                :title="writeReason || undefined"
                @click="remove"
              >
                确认删除
              </Button>
              <Button variant="outline" size="sm" :disabled="busy" @click="confirmDelete = false">
                返回
              </Button>
            </div>
          </Alert>
        </div>
      </template>
      <div class="border-t border-border pt-4">
        <Button variant="outline" size="sm" :disabled="busy" @click="draft.load()">
          {{ unknown ? '核对变更结果' : role ? '读取当前角色并保留草稿' : '重新读取角色' }}
        </Button>
      </div>
    </div>
  </Sheet>
</template>
<script setup lang="ts">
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
      ? '角色仍然存在：删除没有生效，可以重新删除。'
      : `当前名称：${current.name}；当前权限：${current.permissionIds.map(permissionName).join('、') || '无'}。草稿已保留，请比较后保存。`,
  onReadFailure(failure, sent) {
    // 删除的结果未知，核对时角色已经读不到：删除已经生效。
    if (!(failure instanceof ApiError) || failure.status !== 404 || sent?.kind !== 'delete')
      return false
    emit('changed')
    emit('close')
    return true
  },
  texts: {
    readFailed: '角色读取失败',
    writeFailed: '角色保存失败',
    confirmed: '已核对：当前角色与发送内容一致。',
    conflict: '角色已更新，草稿已保留。请读取当前角色后比较。',
    unknown: '尚未确认变更结果，请核对当前角色。',
  },
})
const { current: role, etag, busy, saving, unknown, error, notice } = draft
const scopedPermissions = computed(() =>
  props.permissions.filter((permission) => permission.scope === role.value?.scope)
)

/** 三项写入共同的置灰原因；可以提交时为空。 */
const writeReason = computed(() => {
  if (busy.value) return '正在处理，请稍候'
  if (unknown.value) return '上次变更的结果待核对，请先核对'
  return etag.value ? '' : '手里的版本已失效，请先读取当前角色'
})
const nameReason = computed(() => writeReason.value || (name.value.trim() ? '' : '请填写角色名称'))
const permissionsReason = computed(
  () => writeReason.value || (props.permissionsReady ? '' : '权限目录尚未读取完成')
)
const closeReason = computed(() => {
  if (saving.value) return '正在保存，完成后才能关闭'
  return unknown.value ? '上次变更的结果待核对，核对后才能关闭' : ''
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
  notice.value = kind === 'name' ? '角色名称已保存。' : '角色权限已保存。'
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
