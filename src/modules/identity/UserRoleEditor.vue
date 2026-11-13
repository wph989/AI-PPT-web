<template>
  <ElDrawer
    v-model="panelOpen"
    :with-header="false"
    @opened="heading?.focus()"
    :show-close="false"
    :close-on-click-modal="false"
    :before-close="() => !busy && !unknown && emit('close')"
    :append-to-body="false"
    size="min(760px, calc(100vw - 80px))"
    ref="dialog"
    class="binding-editor management-editor resource-editor-drawer"
    aria-labelledby="bindings-title"
    :aria-busy="busy"
  >
    <header class="editor-topline">
      <div>
        <h3 ref="heading" id="bindings-title" tabindex="-1">分配角色</h3>
      </div>
      <ElButton :disabled="busy || unknown" @click="emit('close')" native-type="button"
        >关闭角色分配</ElButton
      >
    </header>
    <p class="editor-resource">
      用户 ID <span>{{ userId }}</span>
    </p>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <ElButton v-if="!catalogReady" :disabled="busy" @click="loadCatalog" native-type="button"
      >重试读取角色目录</ElButton
    >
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
      <ElButton
        class="primary"
        :disabled="busy || unknown || !etag || !catalogReady"
        native-type="submit"
        type="primary"
      >
        保存角色绑定
      </ElButton>
    </form>
    <ElButton :disabled="busy" @click="load(false)" native-type="button">
      {{ unknown ? '核对绑定结果' : '读取当前绑定并保留草稿' }}
    </ElButton>
  </ElDrawer>
</template>
<script setup lang="ts">
import { ElDrawer, ElButton } from 'element-plus'
const panelOpen = ref(true)

import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import type { Role, RoleList, UserRoleList } from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
const props = defineProps<{ userId: string }>()
const emit = defineEmits<{ close: []; changed: [] }>()
const dialog = ref<InstanceType<typeof ElDrawer>>()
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
  panelOpen.value = true
  heading.value?.focus()
  await load(true)
  await loadCatalog()
})
onBeforeUnmount(() => (panelOpen.value = false))
</script>
