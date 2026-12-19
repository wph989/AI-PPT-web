<template>
  <section class="space-y-3" aria-labelledby="roles-title">
    <h2 id="roles-title" class="sr-only">{{ translate('identity.rolesTitle') }}</h2>

    <DataToolbar>
      <template #search>
        <form class="flex items-center gap-2" @submit.prevent="submitSearch">
          <div class="relative min-w-[220px] flex-1">
            <Search
              class="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              v-model="draftQuery"
              size="sm"
              clearable
              maxlength="120"
              class="pl-8"
              :aria-label="translate('identity.filterRoles')"
              :placeholder="translate('identity.filterRolesPlaceholder')"
              :disabled="page.busy"
              @clear="submitSearch"
            />
          </div>
          <Button variant="outline" size="sm" type="submit" :disabled="page.busy">
            {{ translate('identity.search') }}
          </Button>
        </form>
      </template>

      <template #filters>
        <Select
          v-model="draftScope"
          size="sm"
          class="w-[144px]"
          :aria-label="translate('identity.roleScope')"
          :options="scopeFilterOptions"
          :disabled="page.busy"
          @change="submitSearch"
        />
      </template>

      <template #actions>
        <Button size="sm" type="button" :disabled="page.busy" @click="openCreateDialog">
          <Plus class="size-3.5" aria-hidden="true" />
          {{ translate('identity.createCustomRole') }}
        </Button>
      </template>
    </DataToolbar>

    <div class="data-table-frame">
      <table
        v-if="directory.roles.length"
        class="data-table"
        :aria-label="translate('identity.rolesTable')"
      >
        <thead>
          <tr>
            <th class="w-[30%]">{{ translate('identity.role') }}</th>
            <th class="w-[14%]">{{ translate('identity.scope') }}</th>
            <th class="w-[42%]">{{ translate('identity.permissions') }}</th>
            <th class="w-[116px] text-right">{{ translate('identity.actions') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="role in directory.roles"
            :key="role.id"
            :data-selected="role.id === editing || undefined"
          >
            <td class="max-w-0">
              <div class="flex items-center gap-2 min-w-0">
                <strong class="truncate font-medium text-foreground">{{ role.name }}</strong>
                <span
                  class="truncate rounded bg-secondary px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground"
                >
                  {{ role.code }}
                </span>
                <Badge v-if="role.system" tone="neutral">{{ translate('内置') }}</Badge>
              </div>
            </td>
            <td class="whitespace-nowrap">
              <Badge :tone="role.scope === 'platform' ? 'brand' : 'neutral'">
                {{
                  role.scope === 'platform'
                    ? translate('identity.platform')
                    : translate('identity.business')
                }}
              </Badge>
            </td>
            <td class="max-w-0">
              <div class="flex flex-nowrap items-center gap-1 overflow-hidden">
                <Badge
                  v-for="permissionId in role.permissionIds.slice(0, 3)"
                  :key="permissionId"
                  tone="neutral"
                >
                  {{ directory.permissionName(permissionId) }}
                </Badge>
                <Badge v-if="role.permissionIds.length > 3" tone="neutral">
                  +{{ role.permissionIds.length - 3 }}
                </Badge>
                <span v-if="!role.permissionIds.length" class="text-xs text-muted-foreground">
                  {{ translate('identity.noPermissions') }}
                </span>
              </div>
            </td>
            <td class="whitespace-nowrap text-right">
              <Button
                variant="ghost"
                size="sm"
                class="h-7 px-2 text-[12px]"
                :data-editor-trigger="'role:' + role.id"
                :disabled="page.busy"
                :title="page.busy ? translate('identity.busy') : undefined"
                @click="edit(role.id, $event)"
              >
                {{ translate('identity.editRole') }}
              </Button>
            </td>
          </tr>
        </tbody>
      </table>
      <EmptyState
        v-else-if="!page.busy"
        :title="translate('identity.noMatchingRoles')"
        class="border-0 py-10"
      />
    </div>

    <CursorPager
      id="roles-page-size"
      :page="directory.pageIndex + 1"
      :count="directory.roles.length"
      :total="directory.total"
      :size="directory.limit"
      :has-next="!!directory.roleCursor"
      :disabled="page.busy"
      @size="directory.resize"
      @first="directory.firstPage()"
      @previous="directory.previous()"
      @next="directory.next()"
    />

    <RoleEditor
      v-if="editing"
      :key="editing"
      :role-id="editing"
      :permissions="directory.permissions"
      :permissions-ready="directory.ready"
      @close="closeEditor"
      @changed="page.refresh(false)"
    />

    <Dialog
      v-if="createOpen"
      :open="createOpen"
      :labelledby="createTitleId"
      close-on-outside
      class="max-w-[640px]"
      @dismiss="createOpen = false"
    >
      <div class="space-y-4">
        <div class="flex items-center justify-between border-b border-border pb-3">
          <DialogTitle :id="createTitleId" class="text-[15px] font-semibold text-foreground">
            {{ translate('identity.createCustomRole') }}
          </DialogTitle>
          <Button variant="ghost" size="icon-sm" type="button" @click="createOpen = false">
            <X class="size-4" aria-hidden="true" />
          </Button>
        </div>

        <form class="space-y-4" @submit.prevent="create">
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <FormField class="gap-1" :id="codeId" :label="translate('identity.roleCode')" required>
              <Input :id="codeId" v-model="draft.code" size="sm" required maxlength="80" />
            </FormField>
            <FormField class="gap-1" :id="nameId" :label="translate('identity.roleName')" required>
              <Input :id="nameId" v-model="draft.name" size="sm" required maxlength="120" />
            </FormField>
            <FormField
              class="gap-1"
              :id="draftScopeId"
              :label="translate('identity.roleScopeLabel')"
            >
              <Select
                :id="draftScopeId"
                v-model="draft.scope"
                size="sm"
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
          <div class="flex justify-end gap-2 border-t border-border pt-3">
            <Button variant="outline" size="sm" type="button" @click="createOpen = false">
              {{ translate('identity.cancel') }}
            </Button>
            <Button
              :disabled="!!createReason"
              :title="createReason || undefined"
              type="submit"
              size="sm"
            >
              {{ translate('identity.createRole') }}
            </Button>
          </div>
        </form>
      </div>
    </Dialog>
  </section>
</template>

<script setup lang="ts">
import { computed, reactive, ref, useId } from 'vue'
import { DialogTitle } from 'reka-ui'
import { Plus, Search, X } from '@lucide/vue'
import type { Role, RoleInput } from '@aippt/protocol/types'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import FormField from '@/components/ui/FormField.vue'
import Input from '@/components/ui/Input.vue'
import Select from '@/components/ui/Select.vue'
import CursorPager from '../ui/CursorPager.vue'
import DataToolbar from '../ui/DataToolbar.vue'
import PermissionPicker from '../ui/PermissionPicker.vue'
import { useEditorReturn } from './editor-return'
import { translate } from './messages'
import RoleEditor from './RoleEditor.vue'
import type { IdentityPage } from './use-identity-page'
import type { RoleDirectory } from './use-role-directory'

const props = defineProps<{ page: IdentityPage; directory: RoleDirectory }>()

const codeId = useId()
const nameId = useId()
const draftScopeId = useId()
const createTitleId = useId()

const draftQuery = ref(props.directory.query)
const draftScope = ref<'' | Role['scope']>((props.directory.scope as '' | Role['scope']) || '')
const editing = ref<string | null>(null)
const createOpen = ref(false)

const scopeFilterOptions = computed(() => [
  { label: translate('identity.allScopes'), value: '' as const },
  { label: translate('identity.business'), value: 'business' as const },
  { label: translate('identity.platform'), value: 'platform' as const },
])

const draftScopeOptions = computed(() => [
  { label: translate('identity.business'), value: 'business' as const },
  { label: translate('identity.platform'), value: 'platform' as const },
])

const draft = reactive<RoleInput>({ code: '', name: '', scope: 'business', permissionIds: [] })
const editorReturn = useEditorReturn(() => props.page.busy)

const scopedPermissions = computed(() =>
  props.directory.permissions.filter((permission) => permission.scope === draft.scope)
)

const createReason = computed(() => {
  if (props.page.busy) return translate('identity.busy')
  if (props.page.pendingCreate) return translate('identity.pendingCreateReason')
  return props.directory.ready ? '' : translate('identity.permissionDirectoryLoading')
})

function submitSearch() {
  void props.directory.search(draftQuery.value, draftScope.value)
}

function openCreateDialog() {
  createOpen.value = true
}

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
    createOpen.value = false
  })
}
</script>
