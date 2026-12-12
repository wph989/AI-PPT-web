<template>
  <Card as="section" class="space-y-4 p-6" aria-labelledby="roles-title">
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h2 id="roles-title" class="text-base font-semibold text-foreground">
          {{ translate('identity.rolesTitle') }}
        </h2>
      </div>
      <span class="whitespace-nowrap text-xs text-muted-foreground tabular-nums">
        {{ translate('identity.loadedRoles', { count: directory.roles.length }) }}
      </span>
    </div>
    <div class="flex flex-wrap items-end gap-4">
      <FormField
        class="min-w-[240px] max-w-sm flex-1 space-y-1.5"
        :id="filterId"
        :label="translate('identity.filterRoles')"
      >
        <Input
          :id="filterId"
          v-model="filter"
          clearable
          :placeholder="translate('identity.filterRolesPlaceholder')"
        />
      </FormField>
      <FormField
        class="w-44 space-y-1.5"
        :id="scopeFilterId"
        :label="translate('identity.roleScope')"
      >
        <Select
          :id="scopeFilterId"
          v-model="scope"
          :options="scopeFilterOptions"
          :placeholder="translate('identity.allScopes')"
          class="w-full"
        />
      </FormField>
    </div>
    <div
      class="overflow-x-auto"
      tabindex="0"
      role="region"
      :aria-label="translate('identity.rolesTable')"
    >
      <Table v-if="visibleRoles.length">
        <TableHeader>
          <TableRow>
            <TableHead class="min-w-[180px]">{{ translate('identity.role') }}</TableHead>
            <TableHead class="min-w-[120px]">{{ translate('identity.scope') }}</TableHead>
            <TableHead class="min-w-[220px]">{{ translate('identity.permissions') }}</TableHead>
            <TableHead class="min-w-[120px]">{{ translate('identity.actions') }}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow
            v-for="role in visibleRoles"
            :key="role.id"
            :data-selected="role.id === editing || undefined"
          >
            <TableCell>
              <strong class="block font-semibold text-foreground">{{ role.name }}</strong>
              <small class="mt-0.5 block font-mono text-xs text-muted-foreground">
                {{ role.code }}{{ role.system ? translate('identity.builtIn') : '' }}
              </small>
            </TableCell>
            <TableCell class="whitespace-nowrap">
              <Badge :tone="role.scope === 'platform' ? 'brand' : 'neutral'">
                {{
                  role.scope === 'platform'
                    ? translate('identity.platform')
                    : translate('identity.business')
                }}
              </Badge>
            </TableCell>
            <TableCell>
              <div class="flex max-w-md flex-wrap gap-1.5">
                <Badge
                  v-for="permissionId in role.permissionIds.slice(0, 3)"
                  :key="permissionId"
                  effect="outline"
                >
                  {{ directory.permissionName(permissionId) }}
                </Badge>
                <Badge v-if="role.permissionIds.length > 3" effect="outline">
                  {{
                    translate('identity.morePermissions', { count: role.permissionIds.length - 3 })
                  }}
                </Badge>
                <span v-if="!role.permissionIds.length" class="text-xs text-muted-foreground">
                  {{ translate('identity.noPermissions') }}
                </span>
              </div>
            </TableCell>
            <TableCell class="whitespace-nowrap">
              <Button
                variant="outline"
                size="sm"
                :data-editor-trigger="'role:' + role.id"
                :disabled="page.busy"
                :title="page.busy ? translate('identity.busy') : undefined"
                @click="edit(role.id, $event)"
              >
                {{ translate('identity.editRole') }}
              </Button>
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
      <EmptyState
        v-if="!visibleRoles.length && !page.busy"
        :title="translate('identity.noMatchingRoles')"
      />
    </div>
    <LoadMoreButton v-if="directory.roleCursor" :disabled="page.busy" @click="directory.more">
      {{ translate('identity.loadMoreRoles') }}
    </LoadMoreButton>
    <RoleEditor
      v-if="editing"
      :key="editing"
      :role-id="editing"
      :permissions="directory.permissions"
      :permissions-ready="directory.ready"
      @close="closeEditor"
      @changed="page.refresh(false)"
    />
    <Accordion>
      <AccordionItem value="create" :title="translate('identity.createCustomRole')">
        <form class="space-y-4 border-t border-border pt-4" @submit.prevent="create">
          <div class="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <FormField
              class="space-y-1.5"
              :id="codeId"
              :label="translate('identity.roleCode')"
              required
            >
              <Input :id="codeId" v-model="draft.code" required maxlength="80" />
            </FormField>
            <FormField
              class="space-y-1.5"
              :id="nameId"
              :label="translate('identity.roleName')"
              required
            >
              <Input :id="nameId" v-model="draft.name" required maxlength="120" />
            </FormField>
            <FormField
              class="space-y-1.5"
              :id="draftScopeId"
              :label="translate('identity.roleScopeLabel')"
            >
              <Select
                :id="draftScopeId"
                v-model="draft.scope"
                :options="draftScopeOptions"
                class="w-full"
                @change="draft.permissionIds = []"
              />
            </FormField>
          </div>
          <PermissionPicker
            id="new-role-permission-search"
            v-model="draft.permissionIds"
            :permissions="scopedPermissions"
            :disabled="!!createReason"
            :search-label="translate('identity.newRolePermissions')"
          />
          <Button
            :disabled="!!createReason"
            :title="createReason || undefined"
            type="submit"
            size="sm"
          >
            {{ translate('identity.createRole') }}
          </Button>
        </form>
      </AccordionItem>
    </Accordion>
  </Card>
</template>
<script setup lang="ts">
import { translate } from './messages'
import { computed, reactive, ref, useId } from 'vue'
import type { Role, RoleInput } from '@aippt/protocol/types'
import Accordion from '@/components/ui/Accordion.vue'
import AccordionItem from '@/components/ui/AccordionItem.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import Input from '@/components/ui/Input.vue'
import FormField from '@/components/ui/FormField.vue'
import Select from '@/components/ui/Select.vue'
import Table from '@/components/ui/Table.vue'
import TableBody from '@/components/ui/TableBody.vue'
import TableCell from '@/components/ui/TableCell.vue'
import TableHead from '@/components/ui/TableHead.vue'
import TableHeader from '@/components/ui/TableHeader.vue'
import TableRow from '@/components/ui/TableRow.vue'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import PermissionPicker from '../ui/PermissionPicker.vue'
import { useEditorReturn } from './editor-return'
import RoleEditor from './RoleEditor.vue'
import type { IdentityPage } from './use-identity-page'
import type { RoleDirectory } from './use-role-directory'

/** “角色与权限”分区：角色列表、角色编辑和创建自定义角色。 */
const props = defineProps<{ page: IdentityPage; directory: RoleDirectory }>()

const filterId = useId(),
  scopeFilterId = useId(),
  codeId = useId(),
  nameId = useId(),
  draftScopeId = useId()
const filter = ref(''),
  scope = ref<'' | Role['scope']>(''),
  editing = ref<string | null>(null)
const scopeFilterOptions = computed(() => [
  {
    get label() {
      return translate('identity.allScopes')
    },
    value: '' as const,
  },
  {
    get label() {
      return translate('identity.business')
    },
    value: 'business' as const,
  },
  {
    get label() {
      return translate('identity.platform')
    },
    value: 'platform' as const,
  },
])
const draftScopeOptions = computed(() => [
  {
    get label() {
      return translate('identity.business')
    },
    value: 'business' as const,
  },
  {
    get label() {
      return translate('identity.platform')
    },
    value: 'platform' as const,
  },
])
const draft = reactive<RoleInput>({ code: '', name: '', scope: 'business', permissionIds: [] })
const editorReturn = useEditorReturn(() => props.page.busy)

// 只筛选已经加载的角色：游标的第一页不能冒充全量搜索。
const visibleRoles = computed(() => {
  const keyword = filter.value.trim().toLocaleLowerCase()
  return props.directory.roles.filter(
    (role) =>
      (!scope.value || role.scope === scope.value) &&
      `${role.name} ${role.code}`.toLocaleLowerCase().includes(keyword)
  )
})
const scopedPermissions = computed(() =>
  props.directory.permissions.filter((permission) => permission.scope === draft.scope)
)
const createReason = computed(() => {
  if (props.page.busy) return translate('identity.busy')
  if (props.page.pendingCreate) return translate('identity.pendingCreateReason')
  return props.directory.ready ? '' : translate('identity.permissionDirectoryLoading')
})

function edit(roleId: string, event: Event) {
  editorReturn.remember(event)
  editing.value = roleId
}
function closeEditor() {
  editing.value = null
  void editorReturn.closed()
}
function create() {
  if (createReason.value) return
  void props.directory.create(draft, () => {
    draft.code = ''
    draft.name = ''
    draft.permissionIds = []
  })
}
</script>
