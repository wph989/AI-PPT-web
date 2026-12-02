<template>
  <Card as="section" class="space-y-5 p-6" aria-labelledby="roles-title">
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h2 id="roles-title" class="text-base font-semibold text-foreground">角色列表</h2>
        <p class="mt-1 text-sm text-muted-foreground">
          用角色组织访问能力，再分配给账号或团队成员。
        </p>
      </div>
      <span class="whitespace-nowrap text-xs text-muted-foreground">
        已加载 {{ directory.roles.length }} 个角色
      </span>
    </div>
    <div class="flex flex-wrap items-end gap-4">
      <div class="min-w-[240px] max-w-sm flex-1 space-y-1.5">
        <label :for="filterId" class="block text-xs font-medium text-muted-foreground">
          筛选已加载角色
        </label>
        <Input :id="filterId" v-model="filter" clearable placeholder="按角色名称或代码筛选" />
      </div>
      <div class="w-44 space-y-1.5">
        <label :for="scopeFilterId" class="block text-xs font-medium text-muted-foreground">
          角色范围
        </label>
        <Select
          :id="scopeFilterId"
          v-model="scope"
          :options="scopeFilterOptions"
          placeholder="全部范围"
          class="w-full"
        />
      </div>
    </div>
    <div class="overflow-x-auto" tabindex="0" role="region" aria-label="角色列表，可横向滚动查看">
      <Table v-if="visibleRoles.length">
        <TableHeader>
          <TableRow>
            <TableHead class="min-w-[180px]">角色</TableHead>
            <TableHead class="min-w-[120px]">范围</TableHead>
            <TableHead class="min-w-[220px]">权限</TableHead>
            <TableHead class="min-w-[120px]">操作</TableHead>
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
                {{ role.code }}{{ role.system ? ' · 系统内置' : '' }}
              </small>
            </TableCell>
            <TableCell class="whitespace-nowrap">
              <Badge :tone="role.scope === 'platform' ? 'brand' : 'neutral'">
                {{ role.scope === 'platform' ? '平台' : '业务' }}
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
                  另 {{ role.permissionIds.length - 3 }} 项
                </Badge>
                <span v-if="!role.permissionIds.length" class="text-xs text-muted-foreground">
                  尚未分配权限
                </span>
              </div>
            </TableCell>
            <TableCell class="whitespace-nowrap">
              <Button
                variant="outline"
                size="sm"
                :data-editor-trigger="'role:' + role.id"
                :disabled="page.busy"
                :title="page.busy ? '正在处理，请稍候' : undefined"
                @click="edit(role.id, $event)"
              >
                编辑角色
              </Button>
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
      <EmptyState v-if="!visibleRoles.length && !page.busy" title="暂无符合条件的已加载角色。" />
    </div>
    <LoadMoreButton v-if="directory.roleCursor" :disabled="page.busy" @click="directory.more">
      加载更多角色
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
      <AccordionItem value="create" title="创建自定义角色">
        <form class="space-y-4 rounded-xl bg-secondary/45 p-4" @submit.prevent="create">
          <div class="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div class="space-y-1.5">
              <label :for="codeId" class="block text-xs font-medium text-muted-foreground">
                角色代码
              </label>
              <Input :id="codeId" v-model="draft.code" required maxlength="80" />
            </div>
            <div class="space-y-1.5">
              <label :for="nameId" class="block text-xs font-medium text-muted-foreground">
                角色名称
              </label>
              <Input :id="nameId" v-model="draft.name" required maxlength="120" />
            </div>
            <div class="space-y-1.5">
              <label :for="draftScopeId" class="block text-xs font-medium text-muted-foreground">
                作用域
              </label>
              <Select
                :id="draftScopeId"
                v-model="draft.scope"
                :options="draftScopeOptions"
                class="w-full"
                @change="draft.permissionIds = []"
              />
            </div>
          </div>
          <PermissionPicker
            id="new-role-permission-search"
            v-model="draft.permissionIds"
            :permissions="scopedPermissions"
            :disabled="!!createReason"
            search-label="筛选新角色权限"
          />
          <Button
            :disabled="!!createReason"
            :title="createReason || undefined"
            type="submit"
            size="sm"
          >
            创建角色
          </Button>
        </form>
      </AccordionItem>
    </Accordion>
  </Card>
</template>
<script setup lang="ts">
import { computed, reactive, ref, useId } from 'vue'
import type { Role, RoleInput } from '@aippt/protocol/types'
import Accordion from '@/components/ui/Accordion.vue'
import AccordionItem from '@/components/ui/AccordionItem.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import Input from '@/components/ui/Input.vue'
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
const scopeFilterOptions = [
  { label: '全部范围', value: '' as const },
  { label: '业务', value: 'business' as const },
  { label: '平台', value: 'platform' as const },
]
const draftScopeOptions = [
  { label: '业务', value: 'business' as const },
  { label: '平台', value: 'platform' as const },
]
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
  if (props.page.busy) return '正在处理，请稍候'
  if (props.page.pendingCreate) return '有一次创建的结果待确认，请先重试原创建请求'
  return props.directory.ready ? '' : '权限目录尚未读取完成'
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
