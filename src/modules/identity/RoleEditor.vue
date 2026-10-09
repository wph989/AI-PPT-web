<template>
  <section class="role-editor" aria-labelledby="role-editor-title" :aria-busy="busy">
    <h3 id="role-editor-title" ref="heading" tabindex="-1">
      编辑角色 · {{ current?.name ?? roleId }}
    </h3>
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
        ><button :disabled="busy || unknown || !etag">保存名称</button>
      </form>
      <form @submit.prevent="save('permissions')">
        <fieldset :disabled="busy || unknown">
          <legend>角色权限</legend>
          <label
            v-for="permission in catalog.filter((item) => item.scope === current!.scope)"
            :key="permission.id"
            ><input v-model="draftPermissions" type="checkbox" :value="permission.id" />{{
              permission.name
            }}
            <small>{{ permission.code }}</small></label
          >
        </fieldset>
        <button :disabled="busy || unknown || !etag || !catalogReady">保存权限</button>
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
        {{ unknown ? '核对变更结果' : '读取当前角色并保留草稿' }}</button
      ><button :disabled="busy || unknown" @click="emit('close')">关闭角色编辑</button>
    </div>
  </section>
</template>
<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue'
import type { Role, Permission, PermissionList } from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
const props = defineProps<{ roleId: string }>()
const emit = defineEmits<{ close: []; changed: [] }>()
const heading = ref<HTMLElement>(),
  current = ref<Role | null>(null),
  catalog = ref<Permission[]>([]),
  catalogReady = ref(false)
const draftName = ref(''),
  draftPermissions = ref<string[]>([]),
  etag = ref<string | null>(null),
  busy = ref(false),
  unknown = ref(false),
  confirmDelete = ref(false),
  error = ref(''),
  notice = ref('')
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
  heading.value?.focus()
  await reload(true)
  await loadCatalog()
})
</script>
<style scoped>
.role-editor {
  padding: 20px;
  margin-top: 20px;
  background: #f6f8fc;
  border: 1px solid #ccd5e3;
  border-radius: 6px;
}
h3 {
  font-size: 17px;
}
p {
  font-size: 13px;
  line-height: 1.8;
}
[role='alert'] {
  color: #9b2c26;
}
[role='status'] {
  color: #244e8c;
}
form {
  margin-bottom: 20px;
}
fieldset {
  border: 0;
  padding: 12px 0;
}
label {
  display: block;
  font-size: 13px;
  margin-bottom: 10px;
}
input:not([type='checkbox']) {
  width: 100%;
  padding: 10px;
  border: 1px solid #ccd5e3;
  border-radius: 5px;
}
input[type='checkbox'] {
  margin-right: 8px;
}
small {
  color: #586881;
  overflow-wrap: anywhere;
}
button {
  padding: 9px 14px;
  border: 1px solid #ccd5e3;
  border-radius: 5px;
  background: white;
  color: #172949;
  cursor: pointer;
}
button:disabled {
  opacity: 0.6;
  cursor: default;
}
button:focus-visible,
input:focus-visible,
h3:focus-visible {
  outline: 3px solid #8da4f0;
  outline-offset: 3px;
}
.editor-actions {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 20px;
}
[role='alertdialog'] {
  padding: 16px;
  margin-top: 12px;
  background: white;
  border: 1px solid #ccd5e3;
}
</style>
