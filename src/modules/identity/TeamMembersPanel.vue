<template>
  <SurfaceCard as="section" variant="panel" class="panel" aria-labelledby="members-title">
    <div class="panel-heading">
      <div>
        <h2 id="members-title" ref="heading" tabindex="-1">{{ workspace.name }} · 成员</h2>
        <p class="muted">团队授权仅在该团队内生效。</p>
      </div>
      <div class="heading-actions">
        <ElButton
          v-if="team.canManageTeam"
          :aria-expanded="renaming"
          native-type="button"
          @click="renaming = !renaming"
        >
          团队信息
        </ElButton>
        <ElButton
          v-if="team.canManageMembers"
          aria-label="＋ 添加团队成员"
          :aria-expanded="adding"
          :disabled="!!addReason"
          :title="addReason || undefined"
          native-type="button"
          type="primary"
          @click="adding = !adding"
        >
          <AppIcon name="plus" />添加团队成员
        </ElButton>
      </div>
    </div>
    <SurfaceCard
      v-if="team.canManageTeam"
      v-show="renaming"
      as="form"
      variant="inline"
      class="form-surface team-settings"
      @submit.prevent="rename"
    >
      <label>团队名称修改<input v-model="nameDraft" maxlength="120" required /></label>
      <ElButton :disabled="!!renameReason" :title="renameReason || undefined" native-type="submit">
        保存团队名称
      </ElButton>
    </SurfaceCard>
    <p v-if="team.loading" role="status">正在读取团队成员…</p>
    <div v-if="team.loadError" class="error" role="alert">
      <p>{{ team.loadError }}</p>
      <ElButton :disabled="page.busy || team.loading" native-type="button" @click="team.reload">
        重新读取成员
      </ElButton>
    </div>
    <MemberAddForm
      v-if="team.canManageMembers"
      v-show="adding || team.addPending"
      :page="page"
      :team="team"
      :team-id="workspace.id"
    />
    <div class="list-toolbar">
      <label
        >筛选已加载成员<input
          v-model="filter"
          placeholder="按姓名、用户 ID 或角色名称筛选" /></label
      ><span class="count-label">已加载 {{ team.members.length }} 位成员</span>
    </div>
    <div class="table-scroll" tabindex="0" role="region" aria-label="团队成员，可横向滚动查看">
      <ResourceTable
        :data="visibleMembers"
        :selected="(member) => member.userId === editing?.userId"
        hide-empty
      >
        <MemberColumn min-width="200">
          <template #header>成员</template>
          <template #default="{ row: member }">
            <strong>{{ member.displayName || '未命名成员' }}</strong>
            <details>
              <summary>账号身份</summary>
              {{ member.userId }}
            </details>
          </template>
        </MemberColumn>
        <MemberColumn min-width="160">
          <template #header>状态</template>
          <template #default="{ row: member }">
            <span class="state-badge" :class="{ disabled: member.status !== 'active' }">{{
              member.status === 'active' ? '已启用' : '已停用'
            }}</span>
          </template>
        </MemberColumn>
        <MemberColumn min-width="160">
          <template #header>角色</template>
          <template #default="{ row: member }">{{
            member.roleIds.map(team.roleName).join('、') || '无角色'
          }}</template>
        </MemberColumn>
        <MemberColumn v-if="team.canManageMembers" min-width="240">
          <template #header>操作</template>
          <template #default="{ row: member }">
            <ElButton
              :data-editor-trigger="'member:' + member.userId"
              :disabled="!!editReason"
              :title="editReason || undefined"
              native-type="button"
              @click="edit(member, $event)"
            >
              编辑成员
            </ElButton>
            <ElButton
              :disabled="!!rowReason"
              :title="rowReason || undefined"
              native-type="button"
              @click="remove(member)"
            >
              移除
            </ElButton>
          </template>
        </MemberColumn>
      </ResourceTable>
      <p v-if="!visibleMembers.length && !team.loading && !team.loadError" class="empty">
        暂无符合条件的已加载成员。
      </p>
    </div>
    <LoadMoreButton
      v-if="team.memberCursor"
      :disabled="page.busy || team.loading"
      @click="team.more"
    >
      加载更多成员
    </LoadMoreButton>
    <MemberEditor
      v-if="editing && team.canManageMembers"
      :key="editKey"
      :page="page"
      :team="team"
      :member="editing"
      @close="closeEditor"
      @locked="memberLocked"
    />
  </SurfaceCard>
</template>
<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import { ElButton, ElTableColumn } from 'element-plus'
import type { Membership, Workspace } from '@aippt/protocol/types'
import AppIcon from '../ui/AppIcon.vue'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import ResourceTable from '../ui/ResourceTable.vue'
import SurfaceCard from '../ui/SurfaceCard.vue'
import { useEditorReturn } from './editor-return'
import MemberAddForm from './MemberAddForm.vue'
import MemberEditor from './MemberEditor.vue'
import type { IdentityPage } from './use-identity-page'
import type { TeamMembers } from './use-team-members'

/**
 * 选中团队的成员面板：团队信息、添加成员、成员表和成员编辑。
 * 每次选中团队都是新的实例：表单填写、候选和编辑中的成员随之丢弃；授权核对只换成员快照，面板留在原处。
 */
const props = defineProps<{ page: IdentityPage; team: TeamMembers; workspace: Workspace }>()
// 列组件不随表格推导行类型，显式绑定协议类型才能保留单元格的严格检查。
const MemberColumn = ElTableColumn<Membership>

const heading = ref<HTMLElement>()
const renaming = ref(false),
  adding = ref(false),
  nameDraft = ref(props.workspace.name),
  filter = ref('')
const editing = shallowRef<Membership | null>(null),
  editKey = ref(0),
  /** 成员编辑里有结果待核对的修改。 */
  editLock = ref('')
const editorReturn = useEditorReturn(() => props.page.busy)

// 只筛选已经加载的成员：游标的第一页不能冒充全量搜索。
const visibleMembers = computed(() => {
  const keyword = filter.value.trim().toLocaleLowerCase()
  return props.team.members.filter((member) =>
    `${member.displayName} ${member.userId} ${member.roleIds.map(props.team.roleName).join(' ')}`
      .toLocaleLowerCase()
      .includes(keyword)
  )
})

const uncertainReason = computed(() =>
  props.page.uncertain ? `${props.page.uncertain.label}的结果待核对，请先核对当前状态` : ''
)
/** 成员行上的操作共同的置灰原因；可以操作时为空。 */
const rowReason = computed(() => {
  if (props.page.busy) return '正在处理，请稍候'
  if (!props.team.ready) return '团队成员尚未读取完成'
  return uncertainReason.value
})
const editReason = computed(() => rowReason.value || editLock.value)
const addReason = computed(() => {
  if (props.page.busy) return '正在处理，请稍候'
  return props.page.pendingCreate ? '有一次创建的结果待确认，请先重试原创建请求' : ''
})
const renameReason = computed(() => {
  if (props.page.busy) return '正在处理，请稍候'
  if (uncertainReason.value) return uncertainReason.value
  const name = nameDraft.value.trim()
  if (!name) return '请填写团队名称'
  return name === props.workspace.name ? '团队名称没有变化' : ''
})

function rename() {
  if (!renameReason.value) void props.team.rename(nameDraft.value.trim())
}
function memberLocked(reason: string) {
  editLock.value = reason
  props.team.hold(reason)
}
function edit(member: Membership, event: Event) {
  if (editReason.value) return
  editorReturn.remember(event)
  editing.value = member
  editKey.value++
}
function closeEditor() {
  editing.value = null
  void editorReturn.closed()
}
async function remove(member: Membership) {
  if (rowReason.value || !(await props.team.remove(member))) return
  if (editing.value?.userId === member.userId) editing.value = null
  await nextTick()
  // 被移除的那一行连同按钮都不在了：让键盘用户落在面板标题上。
  if (document.activeElement === document.body) heading.value?.focus()
}
// 管理权限被收回时收起添加表单和成员编辑；权限回来后不自动恢复旧草稿。
watch(
  () => props.team.canManageMembers,
  (value) => {
    if (value) return
    editing.value = null
    adding.value = false
  }
)
</script>
