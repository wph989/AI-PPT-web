<template>
  <Sheet labelledby="bindings-title" :aria-busy="busy" @dismiss="dismiss">
    <div class="space-y-5">
      <header class="flex items-center justify-between gap-4 border-b border-border pb-4">
        <DialogTitle
          as="h3"
          id="bindings-title"
          tabindex="-1"
          class="text-lg font-semibold text-foreground focus:outline-none"
        >
          {{ translate('identity.bindingTitle') }}
        </DialogTitle>
        <Button
          variant="ghost"
          size="icon-sm"
          :aria-label="translate('identity.closeRoleBindings')"
          :disabled="!!closeReason"
          :title="closeReason || undefined"
          @click="emit('close')"
        >
          <X class="size-4" aria-hidden="true" />
        </Button>
      </header>
      <p class="text-xs text-muted-foreground">
        {{ translate('identity.userId') }}
        <span class="font-mono text-foreground">{{ userId }}</span>
      </p>
      <Alert v-if="error" tone="error">{{ error }}</Alert>
      <Alert v-if="notice" tone="info" role="status">{{ notice }}</Alert>
      <Alert v-if="catalogError && !catalog" tone="error">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span>{{ catalogError }}</span>
          <Button variant="outline" size="sm" :disabled="catalogBusy" @click="loadCatalog">
            {{ translate('identity.retryRoleDirectory') }}
          </Button>
        </div>
      </Alert>
      <FormField
        class="max-w-xs space-y-1.5"
        :id="scopeId"
        :label="translate('identity.bindingScope')"
      >
        <Select
          :id="scopeId"
          v-model="scope"
          :options="scopeOptions"
          :disabled="busy || unknown"
          class="w-full"
          @change="draft.load(true)"
        />
      </FormField>
      <form class="space-y-4" @submit.prevent="save">
        <fieldset
          :disabled="busy || unknown || !etag"
          class="space-y-3 rounded-xl border border-border bg-background/70 p-4"
        >
          <legend class="px-1 text-xs font-semibold text-foreground">
            {{ translate('identity.roleSetForScope') }}
          </legend>
          <CheckboxGroup
            v-model="selected"
            :options="scopedRoleOptions"
            :disabled="busy || unknown || !etag"
          />
        </fieldset>
        <p class="text-xs text-muted-foreground">
          {{ translate('identity.replaceRoleBindings') }}
        </p>
        <div class="flex flex-wrap items-center gap-2.5">
          <Button :disabled="!!saveReason" :title="saveReason || undefined" type="submit" size="sm">
            {{ translate('identity.saveRoleBindings') }}
          </Button>
          <Button variant="outline" size="sm" :disabled="busy" @click="draft.load(staleDraft)">
            {{
              unknown
                ? translate('identity.verifyBindings')
                : staleDraft
                  ? translate('identity.reloadBindings')
                  : translate('identity.reloadBindingsKeepDraft')
            }}
          </Button>
        </div>
      </form>
    </div>
  </Sheet>
</template>
<script setup lang="ts">
import { DialogTitle } from 'reka-ui'
import FormField from '@/components/ui/FormField.vue'
import { translate } from './messages'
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
  {
    get label() {
      return translate('identity.businessScope')
    },
    value: 'personal' as const,
  },
  {
    get label() {
      return translate('identity.platformScope')
    },
    value: 'platform' as const,
  },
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
    translate('identity.currentBindingsDraft', {
      roles: current.map(roleName).join(', ') || translate('identity.none'),
    }),
  texts: {
    get readFailed() {
      return translate('identity.bindingsReadFailed')
    },
    get writeFailed() {
      return translate('identity.bindingsSaveFailed')
    },
    get confirmed() {
      return translate('identity.bindingsConfirmed')
    },
    get conflict() {
      return translate('identity.bindingsUpdatedDraftKept')
    },
    get unknown() {
      return translate('identity.bindingsUnknown')
    },
  },
})
const { etag, busy, saving, unknown, error, notice } = draft
const staleDraft = computed(() => draftScope.value !== scope.value)

const saveReason = computed(() => {
  if (busy.value) return translate('identity.busy')
  if (unknown.value) return translate('identity.verifyPreviousSave')
  if (!etag.value || staleDraft.value) return translate('identity.readCurrentScopeBindings')
  return catalog.value ? '' : translate('identity.roleDirectoryUnavailable')
})
const closeReason = computed(() => {
  if (saving.value) return translate('identity.savingCloseReason')
  return unknown.value ? translate('identity.unknownSaveCloseReason') : ''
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
  notice.value = translate('identity.bindingsSaved')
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
    catalogError.value =
      failure instanceof Error ? failure.message : translate('identity.roleDirectoryReadFailed')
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
