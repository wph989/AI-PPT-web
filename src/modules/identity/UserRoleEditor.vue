<template>
  <section class="binding-editor" aria-labelledby="bindings-title" :aria-busy="busy">
    <h3 ref="heading" id="bindings-title" tabindex="-1">分配角色 · {{ userId }}</h3>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <button v-if="!catalogReady" :disabled="busy" @click="loadCatalog">重试读取角色目录</button>
    <label
      >绑定范围<select v-model="scope" :disabled="busy || unknown" @change="load(true)">
        <option value="personal">个人业务</option>
        <option value="platform">平台管理</option>
      </select></label
    >
    <form @submit.prevent="save">
      <fieldset :disabled="busy || unknown || !etag">
        <legend>当前范围的角色集合</legend>
        <label
          v-for="role in roles.filter(
            (r) => r.scope === (scope === 'platform' ? 'platform' : 'business')
          )"
          :key="role.id"
          ><input v-model="selected" type="checkbox" :value="role.id" />{{ role.name }}
          <small>{{ role.code }}</small></label
        >
      </fieldset>
      <p>保存会完整替换当前范围的绑定。个人与平台范围分别保存。</p>
      <button :disabled="busy || unknown || !etag || !catalogReady">保存角色绑定</button>
    </form>
    <button :disabled="busy" @click="load(false)">
      {{ unknown ? '核对绑定结果' : '读取当前绑定并保留草稿' }}</button
    ><button :disabled="busy || unknown" @click="emit('close')">关闭角色分配</button>
  </section>
</template>
<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue'
import type { Role, RoleList, UserRoleList } from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
const props = defineProps<{ userId: string }>()
const emit = defineEmits<{ close: []; changed: [] }>()
const heading = ref<HTMLElement>(),
  scope = ref<'personal' | 'platform'>('personal'),
  selected = ref<string[]>([]),
  roles = ref<Role[]>([]),
  catalogReady = ref(false),
  etag = ref<string | null>(null),
  busy = ref(false),
  unknown = ref(false),
  error = ref(''),
  notice = ref('')
let sent: string[] | null = null
async function load(reset: boolean) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  etag.value = null
  try {
    const result = await api.request<UserRoleList>(
      `/users/${props.userId}/roles?scope=${scope.value}`,
      { schema: 'UserRoleList' }
    )
    const current = result.data.bindings.map((binding) => binding.roleId)
    if (reset) {
      selected.value = current
      notice.value = ''
    } else
      notice.value =
        unknown.value && sent && [...sent].sort().join(',') === [...current].sort().join(',')
          ? '已核对：当前绑定与发送内容一致。'
          : `当前角色：${current.map((id) => roles.value.find((r) => r.id === id)?.name ?? id).join('、') || '无'}。草稿已保留，请比较后保存。`
    etag.value = result.etag
    unknown.value = false
    sent = null
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : '绑定读取失败'
  } finally {
    busy.value = false
  }
}
async function save() {
  if (busy.value || unknown.value || !etag.value || !catalogReady.value) return
  busy.value = true
  error.value = ''
  notice.value = ''
  sent = [...selected.value]
  try {
    const result = await api.request<UserRoleList>(`/users/${props.userId}/roles`, {
      method: 'PUT',
      body: { scope: scope.value, workspaceId: null, roleIds: sent },
      etag: etag.value,
      schema: 'UserRoleList',
    })
    etag.value = result.etag
    selected.value = result.data.bindings.map((b) => b.roleId)
    sent = null
    notice.value = '角色绑定已保存。'
    emit('changed')
  } catch (failure) {
    if (failure instanceof ApiError && failure.status < 500) {
      error.value =
        failure.status === 412 ? '绑定已更新。草稿已保留，请读取当前绑定后比较。' : failure.message
      if (failure.status === 412 || failure.status === 403) etag.value = null
    } else {
      unknown.value = true
      error.value = '尚未确认绑定结果，请先核对当前绑定。'
    }
  } finally {
    busy.value = false
  }
}
async function loadCatalog() {
  if (busy.value) return
  busy.value = true
  catalogReady.value = false
  error.value = ''
  const items: Role[] = []
  try {
    let cursor: string | null = null
    do {
      const result: { data: RoleList } = await api.request<RoleList>(
        `/roles${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`,
        { schema: 'RoleList' }
      )
      items.push(...result.data.items)
      cursor = result.data.nextCursor
    } while (cursor)
    roles.value = items
    catalogReady.value = true
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : '角色目录读取失败'
  } finally {
    busy.value = false
  }
}
onMounted(async () => {
  await nextTick()
  heading.value?.focus()
  await load(true)
  await loadCatalog()
})
</script>
<style scoped>
.binding-editor {
  padding: 20px;
  margin-top: 20px;
  background: #f6f8fc;
  border: 1px solid #ccd5e3;
  border-radius: 6px;
  overflow-wrap: anywhere;
}
h3 {
  font-size: 17px;
}
p,
label,
legend {
  font-size: 13px;
  line-height: 1.8;
}
[role='alert'] {
  color: #9b2c26;
}
[role='status'] {
  color: #244e8c;
}
label {
  display: block;
  margin: 10px 0;
}
fieldset {
  padding: 12px 0;
  border: 0;
}
select {
  padding: 8px;
  margin-left: 8px;
  border: 1px solid #ccd5e3;
}
input {
  margin-right: 8px;
}
button {
  padding: 9px 14px;
  border: 1px solid #ccd5e3;
  border-radius: 5px;
  background: white;
  color: #172949;
  margin: 8px 8px 0 0;
  cursor: pointer;
}
button:disabled {
  opacity: 0.6;
}
button:focus-visible,
input:focus-visible,
select:focus-visible,
h3:focus-visible {
  outline: 3px solid #8da4f0;
  outline-offset: 3px;
}
</style>
