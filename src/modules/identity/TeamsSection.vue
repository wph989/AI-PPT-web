<template>
  <div class="settings-grid">
    <SurfaceCard as="section" variant="panel" class="panel" aria-labelledby="teams-title">
      <div class="panel-heading">
        <div>
          <h2 id="teams-title">我的团队</h2>
          <p class="muted">选择团队，管理信息与成员。</p>
        </div>
        <span class="count-label">已加载 {{ session.workspaces.length }} 个</span>
      </div>
      <ul class="team-list">
        <li v-for="team in session.workspaces" :key="team.id">
          <button
            class="team-choice"
            type="button"
            :aria-label="`${team.name} 查看成员 →`"
            :aria-pressed="teams.current?.id === team.id"
            :disabled="!!teams.switchReason"
            :title="teams.switchReason || undefined"
            @click="teams.select(team)"
          >
            <span>{{ team.name }}</span><span>查看成员<AppIcon name="arrow" /></span>
          </button>
        </li>
      </ul>
      <p v-if="!session.workspaces.length" class="empty">你还没有可访问的团队。</p>
      <details v-if="teams.canCreate" class="create-disclosure">
        <summary>新建团队</summary>
        <SurfaceCard as="div" variant="inline" class="form-surface">
          <p class="muted">创建一个独立的团队空间，随后添加已有账号。</p>
          <form @submit.prevent="create">
            <label for="team-name">团队名称</label>
            <div class="form-row">
              <input id="team-name" v-model="newName" maxlength="120" required /><ElButton
                :disabled="!!createReason"
                :title="createReason || undefined"
                native-type="submit"
                type="primary"
              >
                创建团队
              </ElButton>
            </div>
          </form>
        </SurfaceCard>
      </details>
      <LoadMoreButton
        v-if="session.workspaceCursor"
        :disabled="page.busy || session.busy"
        @click="session.moreWorkspaces"
      >
        加载更多团队
      </LoadMoreButton>
    </SurfaceCard>
    <TeamMembersPanel
      v-if="teams.current"
      :key="teams.opening"
      :page="page"
      :team="teams"
      :workspace="teams.current"
    />
  </div>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { ElButton } from 'element-plus'
import AppIcon from '../ui/AppIcon.vue'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import SurfaceCard from '../ui/SurfaceCard.vue'
import { useSession } from './session'
import TeamMembersPanel from './TeamMembersPanel.vue'
import type { IdentityPage } from './use-identity-page'
import type { TeamMembers } from './use-team-members'

/** “团队成员”分区：当前账号可访问的团队、新建团队，以及选中团队的成员面板。 */
const props = defineProps<{ page: IdentityPage; teams: TeamMembers }>()
const session = useSession()
const newName = ref('')
const createReason = computed(() => {
  if (props.page.busy) return '正在处理，请稍候'
  if (props.page.pendingCreate) return '有一次创建的结果待确认，请先重试原创建请求'
  return newName.value.trim() ? '' : '请填写团队名称'
})
function create() {
  if (createReason.value) return
  void props.teams.create(newName.value.trim(), () => {
    newName.value = ''
  })
}
</script>
