<template>
  <dialog
    ref="dialog"
    class="role-editor management-editor resource-dialog"
    aria-labelledby="role-editor-title"
    :aria-busy="busy"
    @cancel.prevent="closeOnEscape"
  >
    <header class="editor-topline">
      <div>
        <p class="editor-eyebrow">账号与权限 / 角色编辑</p>
        <h3 id="role-editor-title" ref="heading" tabindex="-1">
          编辑角色 · {{ current?.name ?? roleId }}
        </h3>
      </div>
      <button :disabled="busy || unknown" @click="emit('close')">关闭角色编辑</button>
    </header>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <button v-if="!catalogReady" :disabled="busy" @click="loadCatalog">重试读取权限目录</button>
    <template v-if="current">
      <form @submit.prevent="save('name')">
        <label
          >角色名称<input
            v-model="draftName"
            required
            maxlength="120"
            :disabled="busy || unknown" /></label
        ><button class="primary" :disabled="busy || unknown || !etag">保存名称</button>
      </form>
      <form @submit.prevent="save('permissions')">
        <label
          >筛选角色权限<input
            v-model="permissionSearch"
            :disabled="busy || unknown"
            placeholder="按权限名称或代码查找"
        /></label>
        <p class="muted">已选择 {{ draftPermissions.length }} 项权限。筛选不会改变选择。</p>
        <fieldset :disabled="busy || unknown">
          <legend>角色权限</legend>
          <label v-for="permission in visiblePermissions" :key="permission.id"
            ><input v-model="draftPermissions" type="checkbox" :value="permission.id" />{{
              permission.name
            }}
            <small>{{ permission.code }}</small></label
          >
        </fieldset>
        <button class="primary" :disabled="busy || unknown || !etag || !catalogReady">
          保存权限
        </button>
      </form>
      <p v-if="current.system">系统角色不可删除，内置管理员的最小权限由服务器保护。</p>
      <template v-else
        ><button :disabled="busy || unknown || !etag" @click="confirmDelete = true">
          删除角色
        </button>
        <div v-if="confirmDelete" role="alertdialog" aria-labelledby="delete-role-title">
          <h4 id="delete-role-title">删除 {{ current.name }}？</h4>
          <p>已有绑定的角色须先重新分配，服务器会拒绝删除。</p>
          <button :disabled="busy" @click="remove">确认删除</button
          ><button :disabled="busy" @click="confirmDelete = false">返回</button>
        </div></template
      >
    </template>
    <div class="editor-actions">
      <button :disabled="busy" @click="reload(false)">
        {{ unknown ? '核对变更结果' : '读取当前角色并保留草稿' }}
      </button>
    </div>
  </dialog>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import type { Role, Permission, PermissionList } from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
const props = defineProps<{ roleId: string }>()
const emit = defineEmits<{ close: []; changed: [] }>()
const heading = ref<HTMLElement>(),
  current = ref<Role | null>(null),
  catalog = ref<Permission[]>([]),
  catalogReady = ref(false)
const permissionSearch = ref('')
const visiblePermissions = computed(() =>
  catalog.value.filter(
    (item) =>
      item.scope === current.value?.scope &&
      (item.name + ' ' + item.code)
        .toLocaleLowerCase()
        .includes(permissionSearch.value.trim().toLocaleLowerCase())
  )
)
const draftName = ref(''),
  draftPermissions = ref<string[]>([]),
  etag = ref<string | null>(null),
  busy = ref(false),
  unknown = ref(false),
  confirmDelete = ref(false),
  error = ref(''),
  notice = ref('')
const dialog = ref<HTMLDialogElement>()
function closeOnEscape() {
  if (busy.value || unknown.value) return
  if (confirmDelete.value) confirmDelete.value = false
  else emit('close')
}
let sent: {
  kind: 'name' | 'permissions' | 'delete'
  name: string
  permissionIds: string[]
} | null = null
const sameIds = (a: string[], b: string[]) => [...a].sort().join(',') === [...b].sort().join(',')
async function reload(initial: boolean) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const result = await api.request<Role>(`/roles/${props.roleId}`, { schema: 'Role' })
    current.value = result.data
    etag.value = result.etag
    if (initial) {
      draftName.value = result.data.name
      draftPermissions.value = [...result.data.permissionIds]
    } else {
      const confirmed =
        sent?.kind === 'name'
          ? sent.name === result.data.name
          : sent?.kind === 'permissions' && sameIds(sent.permissionIds, result.data.permissionIds)
      notice.value =
        unknown.value && confirmed
          ? '已核对：当前角色与发送内容一致。'
          : `当前名称：${result.data.name}；当前权限：${result.data.permissionIds.map((id) => catalog.value.find((p) => p.id === id)?.name ?? id).join('、') || '无'}。草稿已保留，请比较后保存。`
    }
    unknown.value = false
    sent = null
  } catch (failure) {
    if (failure instanceof ApiError && failure.status === 404 && sent?.kind === 'delete') {
      emit('changed')
      emit('close')
    } else error.value = failure instanceof Error ? failure.message : '角色读取失败'
  } finally {
    busy.value = false
  }
}
async function save(kind: 'name' | 'permissions') {
  if (busy.value || unknown.value || !etag.value || (kind === 'permissions' && !catalogReady.value))
    return
  busy.value = true
  error.value = ''
  notice.value = ''
  sent = { kind, name: draftName.value, permissionIds: [...draftPermissions.value] }
  try {
    const result = await api.request<Role>(
      `/roles/${props.roleId}${kind === 'permissions' ? '/permissions' : ''}`,
      {
        method: kind === 'permissions' ? 'PUT' : 'PATCH',
        body: kind === 'permissions' ? { permissionIds: sent.permissionIds } : { name: sent.name },
        etag: etag.value,
        schema: 'Role',
      }
    )
    current.value = result.data
    etag.value = result.etag
    sent = null
    notice.value = kind === 'name' ? '角色名称已保存。' : '角色权限已保存。'
    emit('changed')
  } catch (failure) {
    failed(failure)
  } finally {
    busy.value = false
  }
}
function failed(failure: unknown) {
  if (failure instanceof ApiError && failure.status < 500) {
    error.value =
      failure.status === 412 ? '角色已更新，草稿已保留。请读取当前角色后比较。' : failure.message
    if (failure.status === 412 || failure.status === 403) etag.value = null
  } else {
    unknown.value = true
    error.value = '尚未确认变更结果，请核对当前角色。'
  }
}
async function remove() {
  if (busy.value || unknown.value || !etag.value) return
  busy.value = true
  notice.value = ''
  error.value = ''
  sent = { kind: 'delete', name: '', permissionIds: [] }
  try {
    await api.request(`/roles/${props.roleId}`, { method: 'DELETE', etag: etag.value })
    emit('changed')
    emit('close')
  } catch (failure) {
    failed(failure)
  } finally {
    busy.value = false
  }
}
async function loadCatalog() {
  if (busy.value) return
  busy.value = true
  catalogReady.value = false
  error.value = ''
  const items: Permission[] = []
  try {
    let cursor: string | null = null
    do {
      const result: { data: PermissionList } = await api.request<PermissionList>(
        `/permissions${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`,
        { schema: 'PermissionList' }
      )
      items.push(...result.data.items)
      cursor = result.data.nextCursor
    } while (cursor)
    catalog.value = items
    catalogReady.value = true
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : '权限目录读取失败'
  } finally {
    busy.value = false
  }
}
onMounted(async () => {
  await nextTick()
  // 与资源编辑一致使用原生模态，权限修改期间背景账号和团队列表不可误操作。
  dialog.value?.showModal()
  heading.value?.focus()
  await reload(true)
  await loadCatalog()
})
onBeforeUnmount(() => dialog.value?.close())
</script>
