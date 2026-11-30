<template>
  <EditorDrawer
    class="binding-editor management-editor"
    labelledby="bindings-title"
    :aria-busy="busy"
    @dismiss="dismiss"
  >
    <header class="editor-topline">
      <h3 id="bindings-title" tabindex="-1">分配角色</h3>
      <ElButton
        aria-label="关闭角色分配"
        :disabled="!!closeReason"
        :title="closeReason || undefined"
        native-type="button"
        @click="emit('close')"
      >
        <AppIcon name="close" />
      </ElButton>
    </header>
    <p class="editor-resource">
      用户 ID <span>{{ userId }}</span>
    </p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="notice" class="design-notice" role="status">{{ notice }}</p>
    <div v-if="catalogError && !catalog" class="error" role="alert">
      <p>{{ catalogError }}</p>
      <ElButton :disabled="catalogBusy" native-type="button" @click="loadCatalog">
        重试读取角色目录
      </ElButton>
    </div>
    <label
      >绑定范围<select v-model="scope" :disabled="busy || unknown" @change="draft.load(true)">
        <option value="personal">个人业务</option>
        <option value="platform">平台管理</option>
      </select></label
    >
    <form @submit.prevent="save">
      <fieldset :disabled="busy || unknown || !etag">
        <legend>当前范围的角色集合</legend>
        <label v-for="role in scopedRoles" :key="role.id"
          ><input v-model="selected" type="checkbox" :value="role.id" />{{ role.name }}
          <small>{{ role.code }}</small></label
        >
      </fieldset>
      <p class="muted">保存会完整替换当前范围的绑定。个人与平台范围分别保存。</p>
      <div class="editor-actions">
        <ElButton
          :disabled="!!saveReason"
          :title="saveReason || undefined"
          native-type="submit"
          type="primary"
        >
          保存角色绑定
        </ElButton>
        <ElButton :disabled="busy" native-type="button" @click="draft.load(staleDraft)">
          {{ unknown ? '核对绑定结果' : staleDraft ? '重新读取绑定' : '读取当前绑定并保留草稿' }}
        </ElButton>
      </div>
    </form>
  </EditorDrawer>
</template>
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ElButton } from 'element-plus'
import type { Role, RoleList, UserRoleList } from '@aippt/protocol/types'
import { api } from '../shared/api'
import AppIcon from '../ui/AppIcon.vue'
import EditorDrawer from '../ui/EditorDrawer.vue'
import { cursorQuery, readAllPages } from './cursor-pages'
import { sameIds, useVersionedDraft } from '../shared/versioned-draft'

/**
 * 给一个账号分配角色。个人业务范围和平台管理范围各是一组绑定，分别读取、分别保存；
 * 保存会用勾选的集合完整替换当前范围的绑定。
 */
const props = defineProps<{
  userId: string
  /** 页面已经读到完整的角色目录时直接使用；否则抽屉自己逐页读完。 */
  roles?: Role[] | null
}>()
const emit = defineEmits<{ close: []; changed: [] }>()

type Scope = 'personal' | 'platform'
const scope = ref<Scope>('personal'),
  selected = ref<string[]>([]),
  /** 草稿取自哪个范围。换范围后读取失败时草稿还是旧范围的，下一次读到必须重新取用。 */
  draftScope = ref<Scope | null>(null)
const ownCatalog = ref<Role[] | null>(null),
  catalogBusy = ref(false),
  catalogError = ref('')
const catalog = computed(() => props.roles ?? ownCatalog.value)
const scopedRoles = computed(() =>
  (catalog.value ?? []).filter(
    (role) => role.scope === (scope.value === 'platform' ? 'platform' : 'business')
  )
)
const roleName = (id: string) => catalog.value?.find((role) => role.id === id)?.name ?? id

const draft = useVersionedDraft<string[], string[]>({
  async read() {
    const result = await api.request<UserRoleList>(
      `/users/${props.userId}/roles?scope=${scope.value}`,
      { schema: 'UserRoleList' }
    )
    return { data: result.data.bindings.map((binding) => binding.roleId), etag: result.etag }
  },
  adopt(current) {
    selected.value = [...current]
    draftScope.value = scope.value
  },
  matches: sameIds,
  describe: (current) =>
    `当前角色：${current.map(roleName).join('、') || '无'}。草稿已保留，请比较后保存。`,
  texts: {
    readFailed: '绑定读取失败',
    writeFailed: '绑定保存失败',
    confirmed: '已核对：当前绑定与发送内容一致。',
    conflict: '绑定已更新。草稿已保留，请读取当前绑定后比较。',
    unknown: '尚未确认绑定结果，请先核对当前绑定。',
  },
})
const { etag, busy, saving, unknown, error, notice } = draft
const staleDraft = computed(() => draftScope.value !== scope.value)

const saveReason = computed(() => {
  if (busy.value) return '正在处理，请稍候'
  if (unknown.value) return '上次保存的结果待核对，请先核对'
  if (!etag.value || staleDraft.value) return '请先读取当前范围的绑定'
  return catalog.value ? '' : '角色目录尚未读取完成'
})
const closeReason = computed(() => {
  if (saving.value) return '正在保存，完成后才能关闭'
  return unknown.value ? '上次保存的结果待核对，核对后才能关闭' : ''
})
function dismiss() {
  if (!closeReason.value) emit('close')
}

async function save() {
  const version = etag.value
  if (!version || saveReason.value) return
  const roleIds = [...selected.value]
  const saved = await draft.submit(roleIds, () =>
    api.request<UserRoleList>(`/users/${props.userId}/roles`, {
      method: 'PUT',
      body: { scope: scope.value, workspaceId: null, roleIds },
      etag: version,
      schema: 'UserRoleList',
    })
  )
  if (!saved) return
  selected.value = saved.data.bindings.map((binding) => binding.roleId)
  notice.value = '角色绑定已保存。'
  emit('changed')
}
async function loadCatalog() {
  if (props.roles || catalogBusy.value) return
  catalogBusy.value = true
  catalogError.value = ''
  try {
    ownCatalog.value = await readAllPages<Role>(
      async (cursor) =>
        (await api.request<RoleList>(`/roles${cursorQuery(cursor)}`, { schema: 'RoleList' })).data
    )
  } catch (failure) {
    // 目录读不到单独说明，不盖住绑定读取失败的提示。
    catalogError.value = failure instanceof Error ? failure.message : '角色目录读取失败'
  } finally {
    catalogBusy.value = false
  }
}
onMounted(() => {
  // 绑定和角色目录互不依赖，一起读。
  void draft.load(true)
  void loadCatalog()
})
</script>
