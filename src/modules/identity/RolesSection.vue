<template>
  <SurfaceCard as="section" variant="panel" class="panel wide" aria-labelledby="roles-title">
    <div class="panel-heading">
      <div>
        <h2 id="roles-title">角色列表</h2>
        <p class="muted">用角色组织访问能力，再分配给账号或团队成员。</p>
      </div>
      <span class="count-label">已加载 {{ directory.roles.length }} 个角色</span>
    </div>
    <div class="list-toolbar">
      <label>筛选已加载角色<input v-model="filter" placeholder="按角色名称或代码筛选" /></label
      ><label class="scope-filter"
        >角色范围<select v-model="scope">
          <option value="">全部范围</option>
          <option value="business">业务</option>
          <option value="platform">平台</option>
        </select></label
      >
    </div>
    <div class="table-scroll" tabindex="0" role="region" aria-label="角色列表，可横向滚动查看">
      <ResourceTable :data="visibleRoles" :selected="(role) => role.id === editing" hide-empty>
        <RoleColumn min-width="200">
          <template #header>角色</template>
          <template #default="{ row: role }">
            <strong>{{ role.name }}</strong><small class="entity-code"
              >{{ role.code }}{{ role.system ? ' · 系统内置' : '' }}</small
            >
          </template>
        </RoleColumn>
        <RoleColumn min-width="160">
          <template #header>范围</template>
          <template #default="{ row: role }">
            <span class="badge">{{ role.scope === 'platform' ? '平台' : '业务' }}</span>
          </template>
        </RoleColumn>
        <RoleColumn min-width="160">
          <template #header>权限</template>
          <template #default="{ row: role }">
            <div class="permission-tags">
              <span v-for="permissionId in role.permissionIds.slice(0, 3)" :key="permissionId">{{
                directory.permissionName(permissionId)
              }}</span><span v-if="role.permissionIds.length > 3"
                >另 {{ role.permissionIds.length - 3 }} 项</span
              ><span v-if="!role.permissionIds.length" class="muted">尚未分配权限</span>
            </div>
          </template>
        </RoleColumn>
        <RoleColumn min-width="240">
          <template #header>操作</template>
          <template #default="{ row: role }">
            <ElButton
              :data-editor-trigger="'role:' + role.id"
              :disabled="page.busy"
              :title="page.busy ? '正在处理，请稍候' : undefined"
              native-type="button"
              @click="edit(role.id, $event)"
            >
              编辑角色
            </ElButton>
          </template>
        </RoleColumn>
      </ResourceTable>
      <p v-if="!visibleRoles.length && !page.busy" class="empty">暂无符合条件的已加载角色。</p>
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
    <details class="role-create create-disclosure">
      <summary>创建自定义角色</summary>
      <SurfaceCard as="form" variant="inline" class="form-surface" @submit.prevent="create">
        <div class="form-row">
          <label>角色代码<input v-model="draft.code" required maxlength="80" /></label
          ><label>角色名称<input v-model="draft.name" required maxlength="120" /></label
          ><label
            >作用域<select v-model="draft.scope" @change="draft.permissionIds = []">
              <option value="business">业务</option>
              <option value="platform">平台</option>
            </select></label
          >
        </div>
        <PermissionPicker
          id="new-role-permission-search"
          v-model="draft.permissionIds"
          :permissions="scopedPermissions"
          :disabled="!!createReason"
          search-label="筛选新角色权限"
        />
        <ElButton
          :disabled="!!createReason"
          :title="createReason || undefined"
          native-type="submit"
          type="primary"
        >
          创建角色
        </ElButton>
      </SurfaceCard>
    </details>
  </SurfaceCard>
</template>
<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { ElButton, ElTableColumn } from 'element-plus'
import type { Role, RoleInput } from '@aippt/protocol/types'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import PermissionPicker from '../ui/PermissionPicker.vue'
import ResourceTable from '../ui/ResourceTable.vue'
import SurfaceCard from '../ui/SurfaceCard.vue'
import { useEditorReturn } from './editor-return'
import RoleEditor from './RoleEditor.vue'
import type { IdentityPage } from './use-identity-page'
import type { RoleDirectory } from './use-role-directory'

/** “角色与权限”分区：角色列表、角色编辑和创建自定义角色。 */
const props = defineProps<{ page: IdentityPage; directory: RoleDirectory }>()
// 列组件不随表格推导行类型，显式绑定协议类型才能保留单元格的严格检查。
const RoleColumn = ElTableColumn<Role>

const filter = ref(''),
  scope = ref<'' | Role['scope']>(''),
  editing = ref<string | null>(null)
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
