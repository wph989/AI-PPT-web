<template>
  <EditorDrawer
    class="role-editor management-editor"
    labelledby="role-editor-title"
    :aria-busy="busy"
    @dismiss="dismiss"
  >
    <header class="editor-topline">
      <h3 id="role-editor-title" tabindex="-1">编辑角色 · {{ role?.name ?? roleId }}</h3>
      <ElButton
        aria-label="关闭角色编辑"
        :disabled="!!closeReason"
        :title="closeReason || undefined"
        native-type="button"
        @click="emit('close')"
      >
        <AppIcon name="close" />
      </ElButton>
    </header>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="notice" class="design-notice" role="status">{{ notice }}</p>
    <template v-if="role">
      <form @submit.prevent="save('name')">
        <label
          >角色名称<input v-model="name" required maxlength="120" :disabled="busy || unknown"
        /></label>
        <div class="editor-actions">
          <ElButton
            :disabled="!!nameReason"
            :title="nameReason || undefined"
            native-type="submit"
            type="primary"
          >
            保存名称
          </ElButton>
        </div>
      </form>
      <form @submit.prevent="save('permissions')">
        <PermissionPicker
          id="role-permission-search"
          v-model="permissionIds"
          :permissions="scopedPermissions"
          :disabled="busy || unknown"
        />
        <div class="editor-actions">
          <ElButton
            :disabled="!!permissionsReason"
            :title="permissionsReason || undefined"
            native-type="submit"
            type="primary"
          >
            保存权限
          </ElButton>
        </div>
      </form>
      <p v-if="role.system" class="muted">系统角色不可删除，内置管理员的最小权限由服务器保护。</p>
      <template v-else>
        <ElButton
          :disabled="!!writeReason"
          :title="writeReason || undefined"
          native-type="button"
          @click="confirmDelete = true"
        >
          删除角色
        </ElButton>
        <div v-if="confirmDelete" role="alertdialog" aria-labelledby="delete-role-title">
          <h4 id="delete-role-title">删除 {{ role.name }}？</h4>
          <p>已有绑定的角色须先重新分配，服务器会拒绝删除。</p>
          <div class="row-actions">
            <ElButton
              :disabled="!!writeReason"
              :title="writeReason || undefined"
              native-type="button"
              @click="remove"
            >
              确认删除
            </ElButton>
            <ElButton :disabled="busy" native-type="button" @click="confirmDelete = false">
              返回
            </ElButton>
          </div>
        </div>
      </template>
    </template>
    <div class="editor-actions">
      <ElButton :disabled="busy" native-type="button" @click="draft.load()">
        {{ unknown ? '核对变更结果' : role ? '读取当前角色并保留草稿' : '重新读取角色' }}
      </ElButton>
    </div>
  </EditorDrawer>
</template>
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ElButton } from 'element-plus'
import type { Permission, Role } from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
import AppIcon from '../ui/AppIcon.vue'
import EditorDrawer from '../ui/EditorDrawer.vue'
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
const name = ref(''),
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
