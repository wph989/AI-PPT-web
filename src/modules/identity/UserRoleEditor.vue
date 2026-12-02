<template>
  <Sheet labelledby="bindings-title" :aria-busy="busy" @dismiss="dismiss">
    <div class="space-y-5">
      <header class="flex items-center justify-between gap-4 border-b border-border pb-4">
        <h3
          id="bindings-title"
          tabindex="-1"
          class="text-lg font-semibold text-foreground focus:outline-none"
        >
          分配角色
        </h3>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="关闭角色分配"
          :disabled="!!closeReason"
          :title="closeReason || undefined"
          @click="emit('close')"
        >
          <X class="size-4" aria-hidden="true" />
        </Button>
      </header>
      <p class="text-xs text-muted-foreground">
        用户 ID <span class="font-mono text-foreground">{{ userId }}</span>
      </p>
      <Alert v-if="error" tone="error">{{ error }}</Alert>
      <Alert v-if="notice" tone="info" role="status">{{ notice }}</Alert>
      <Alert v-if="catalogError && !catalog" tone="error">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span>{{ catalogError }}</span>
          <Button variant="outline" size="sm" :disabled="catalogBusy" @click="loadCatalog">
            重试读取角色目录
          </Button>
        </div>
      </Alert>
      <div class="max-w-xs space-y-1.5">
        <label :for="scopeId" class="block text-sm font-medium text-foreground">绑定范围</label>
        <Select
          :id="scopeId"
          v-model="scope"
          :options="scopeOptions"
          :disabled="busy || unknown"
          class="w-full"
          @change="draft.load(true)"
        />
      </div>
      <form class="space-y-4" @submit.prevent="save">
        <fieldset
          :disabled="busy || unknown || !etag"
          class="space-y-3 rounded-xl border border-border bg-secondary/25 p-4"
        >
          <legend class="px-1 text-xs font-semibold text-foreground">当前范围的角色集合</legend>
          <CheckboxGroup
            v-model="selected"
            :options="scopedRoleOptions"
            :disabled="busy || unknown || !etag"
          />
        </fieldset>
        <p class="text-xs text-muted-foreground">
          保存会完整替换当前范围的绑定。个人与平台范围分别保存。
        </p>
        <div class="flex flex-wrap items-center gap-2.5">
          <Button :disabled="!!saveReason" :title="saveReason || undefined" type="submit" size="sm">
            保存角色绑定
          </Button>
          <Button variant="outline" size="sm" :disabled="busy" @click="draft.load(staleDraft)">
            {{ unknown ? '核对绑定结果' : staleDraft ? '重新读取绑定' : '读取当前绑定并保留草稿' }}
          </Button>
        </div>
      </form>
    </div>
  </Sheet>
</template>
<script setup lang="ts">
import { computed, onMounted, ref, useId } from 'vue'
import type { Role, RoleList, UserRoleList } from '@aippt/protocol/types'
import { X } from '@lucide/vue'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import CheckboxGroup from '@/components/ui/CheckboxGroup.vue'
import Select from '@/components/ui/Select.vue'
import Sheet from '@/components/ui/Sheet.vue'
import { api } from '../shared/api'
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
const scopeId = useId()
const scopeOptions = [
  { label: '个人业务', value: 'personal' as const },
  { label: '平台管理', value: 'platform' as const },
]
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
const scopedRoleOptions = computed(() =>
  scopedRoles.value.map((role) => ({
    label: role.name,
    value: role.id,
    description: role.code,
  }))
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
