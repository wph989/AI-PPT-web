<template>
  <section class="identity-settings design-page" aria-labelledby="identity-title">
    <PageHeader
      id="identity-title"
      :title="headings[section].title"
      :description="headings[section].description"
    >
      <template #actions>
        <ElButton :disabled="page.busy || page.checking" @click="page.refresh(true)">
          <AppIcon name="refresh" />{{ page.failed ? '重新核对权限' : '刷新' }}
        </ElButton>
      </template>
    </PageHeader>
    <p v-if="page.error" class="error" role="alert">{{ page.error }}</p>
    <p v-if="session.error" class="error" role="alert">{{ session.error }}</p>
    <p v-if="redirected" class="design-notice" role="status">{{ redirected }}</p>
    <div v-if="page.pendingCreate" v-show="!page.blocked" class="error" role="alert">
      <p>创建结果尚未确认，已保留原请求。重试使用相同内容和幂等键。</p>
      <ElButton
        :disabled="!!page.retryReason"
        :title="page.retryReason || undefined"
        native-type="button"
        @click="page.retryCreate"
      >
        重试原创建请求
      </ElButton>
    </div>
    <div v-if="page.uncertain" v-show="!page.blocked" class="error" role="alert">
      <p>尚未确认{{ page.uncertain.label }}结果，请读取当前状态后再操作。</p>
      <ElButton
        :disabled="!!page.verifyReason"
        :title="page.verifyReason || undefined"
        native-type="button"
        @click="page.verifyChange"
      >
        核对当前状态
      </ElButton>
    </div>
    <p class="status" role="status">{{ statusText }}</p>
    <!-- 核对期间只隐藏并冻结内容，不卸载：核对成功后草稿和待核对的请求还在原处。 -->
    <div
      v-show="!page.blocked"
      class="settings-layout"
      :inert="page.blocked"
      @click="redirected = ''"
    >
      <TeamsSection v-show="section === 'teams'" :page="page" :teams="teams" />
      <UsersSection
        v-if="users.canRead"
        v-show="section === 'users'"
        :page="page"
        :users="users"
        :directory="directory"
      />
      <RolesSection
        v-if="directory.canManage"
        v-show="section === 'roles'"
        :page="page"
        :directory="directory"
      />
    </div>
  </section>
</template>
<script setup lang="ts">
import { computed, onDeactivated, ref, watch } from 'vue'
import { ElButton } from 'element-plus'
import AppIcon from '../ui/AppIcon.vue'
import PageHeader from '../ui/PageHeader.vue'
import RolesSection from './RolesSection.vue'
import { useSession } from './session'
import TeamsSection from './TeamsSection.vue'
import { useIdentityPage } from './use-identity-page'
import { usePlatformUsers } from './use-platform-users'
import { useRoleDirectory } from './use-role-directory'
import { useTeamMembers } from './use-team-members'
import UsersSection from './UsersSection.vue'
import './identity-management.css'

/**
 * 成员与权限页：团队成员、系统账号、角色与权限三个分区共用一次授权核对和一把操作锁。
 * 分区之间切换只隐藏不卸载，各自的草稿和待核对的请求都留在原处。
 */
type Section = 'teams' | 'users' | 'roles'
const props = withDefaults(defineProps<{ view?: Section }>(), { view: 'teams' })
const emit = defineEmits<{ navigate: [view: Section] }>()

const session = useSession()
const page = useIdentityPage()
const directory = useRoleDirectory(page)
const users = usePlatformUsers(page)
const teams = useTeamMembers(page, directory)

const headings: Record<Section, { title: string; description: string }> = {
  teams: { title: '团队成员', description: '管理团队信息、成员与访问权限。' },
  users: { title: '系统账号', description: '管理本地和组织账号、登录设置与角色分配。' },
  roles: { title: '角色与权限', description: '将权限组织成角色，按业务与平台范围分配。' },
}
const permitted = (view: Section) =>
  view === 'teams' || (view === 'users' ? users.canRead : directory.canManage)
/** 实际显示的分区：没有权限的分区不留白，改为显示始终可用的团队成员。 */
const section = computed<Section>(() => (permitted(props.view) ? props.view : 'teams'))
/** 因权限不足被带回团队成员时的说明；用户在页面里继续操作或换到别的分区后收起。 */
const redirected = ref('')
watch(
  () => [props.view, permitted(props.view)] as const,
  ([view, allowed]) => {
    if (allowed) {
      if (view !== 'teams') redirected.value = ''
      return
    }
    redirected.value = `当前账号没有“${headings[view].title}”的访问权限，已回到团队成员。`
    emit('navigate', 'teams')
  },
  { immediate: true }
)
onDeactivated(() => {
  redirected.value = ''
})

const statusText = computed(() => {
  if (page.checking) return '正在核对当前权限…'
  if (page.syncing) return '正在同步当前权限…'
  return page.busy ? '正在处理…' : page.notice
})
</script>
