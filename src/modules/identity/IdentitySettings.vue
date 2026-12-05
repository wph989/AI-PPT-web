<template>
  <section class="identity-settings space-y-5" aria-labelledby="identity-title">
    <PageHeader id="identity-title" tag="h2" :title="translate(headings[section].title)">
      <template #actions>
        <div
          class="inline-flex items-center gap-0.5 rounded-[10px] bg-black/[0.05] p-[3px]"
          role="tablist"
          :aria-label="translate('identity.sectionLabel')"
        >
          <button
            type="button"
            role="tab"
            :aria-selected="section === 'teams'"
            :class="[
              'inline-flex h-[28px] items-center justify-center rounded-[8px] px-3 text-[13px] font-medium transition-all duration-[180ms] ease-[var(--ease-apple)] cursor-pointer',
              section === 'teams'
                ? 'bg-card text-foreground shadow-[0_1px_3px_rgba(0,0,0,0.08)]'
                : 'text-muted-foreground hover:text-foreground',
            ]"
            @click="emit('navigate', 'teams')"
          >
            {{ translate('identity.teams') }}
          </button>
          <button
            v-if="users.canRead"
            type="button"
            role="tab"
            :aria-selected="section === 'users'"
            :class="[
              'inline-flex h-[28px] items-center justify-center rounded-[8px] px-3 text-[13px] font-medium transition-all duration-[180ms] ease-[var(--ease-apple)] cursor-pointer',
              section === 'users'
                ? 'bg-card text-foreground shadow-[0_1px_3px_rgba(0,0,0,0.08)]'
                : 'text-muted-foreground hover:text-foreground',
            ]"
            @click="emit('navigate', 'users')"
          >
            {{ translate('identity.users') }}
          </button>
          <button
            v-if="directory.canManage"
            type="button"
            role="tab"
            :aria-selected="section === 'roles'"
            :class="[
              'inline-flex h-[28px] items-center justify-center rounded-[8px] px-3 text-[13px] font-medium transition-all duration-[180ms] ease-[var(--ease-apple)] cursor-pointer',
              section === 'roles'
                ? 'bg-card text-foreground shadow-[0_1px_3px_rgba(0,0,0,0.08)]'
                : 'text-muted-foreground hover:text-foreground',
            ]"
            @click="emit('navigate', 'roles')"
          >
            {{ translate('identity.roles') }}
          </button>
          <button
            v-if="canSecurityRead"
            type="button"
            role="tab"
            :aria-selected="section === 'security'"
            :class="[
              'inline-flex h-[28px] items-center justify-center rounded-[8px] px-3 text-[13px] font-medium transition-all duration-[180ms] ease-[var(--ease-apple)] cursor-pointer',
              section === 'security'
                ? 'bg-card text-foreground shadow-[0_1px_3px_rgba(0,0,0,0.08)]'
                : 'text-muted-foreground hover:text-foreground',
            ]"
            @click="emit('navigate', 'security')"
          >
            {{ translate('identity.security') }}
          </button>
        </div>
        <Button
          variant="outline"
          size="sm"
          :disabled="page.busy || page.checking"
          @click="page.refresh(true)"
        >
          <RefreshCw class="size-3.5" aria-hidden="true" />
          {{
            page.failed ? translate('identity.refreshPermissions') : translate('identity.refresh')
          }}
        </Button>
      </template>
    </PageHeader>
    <Alert v-if="page.error" tone="error">{{ page.error }}</Alert>
    <Alert v-if="session.error" tone="error">{{ session.error }}</Alert>
    <Alert v-if="redirected" tone="info" role="status">{{ redirected }}</Alert>
    <Alert v-if="page.pendingCreate" v-show="!page.blocked" tone="error">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span>{{ translate('identity.pendingCreate') }}</span>
        <Button
          variant="outline"
          size="sm"
          :disabled="!!page.retryReason"
          :title="page.retryReason || undefined"
          @click="page.retryCreate"
        >
          {{ translate('identity.retryCreate') }}
        </Button>
      </div>
    </Alert>
    <Alert v-if="page.uncertain" v-show="!page.blocked" tone="error">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span>{{ translate('identity.uncertainChange', { label: page.uncertain.label }) }}</span>
        <Button
          variant="outline"
          size="sm"
          :disabled="!!page.verifyReason"
          :title="page.verifyReason || undefined"
          @click="page.verifyChange"
        >
          {{ translate('identity.verifyCurrent') }}
        </Button>
      </div>
    </Alert>
    <p v-if="statusText" class="text-sm text-muted-foreground" role="status">{{ statusText }}</p>
    <!-- 核对期间只隐藏并冻结内容，不卸载：核对成功后草稿和待核对的请求还在原处。 -->
    <div
      v-show="!page.blocked"
      class="settings-layout min-w-0 space-y-6"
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
      <SecurityPolicyPanel v-if="canSecurityRead" v-show="section === 'security'" />
    </div>
  </section>
</template>
<script setup lang="ts">
import { computed, onDeactivated, ref, watch } from 'vue'
import { RefreshCw } from '@lucide/vue'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import PageHeader from '../ui/PageHeader.vue'
import RolesSection from './RolesSection.vue'
import SecurityPolicyPanel from './SecurityPolicyPanel.vue'
import { useSession } from './session'
import TeamsSection from './TeamsSection.vue'
import { useIdentityPage } from './use-identity-page'
import { usePlatformUsers } from './use-platform-users'
import { useRoleDirectory } from './use-role-directory'
import { useTeamMembers } from './use-team-members'
import UsersSection from './UsersSection.vue'
import { translate } from './messages'

/**
 * 成员与权限页：团队成员、系统账号、角色与权限、平台安全策略共用一次授权核对和一把操作锁。
 * 分区之间切换只隐藏不卸载，各自的草稿和待核对的请求都留在原处。
 */
type Section = 'teams' | 'users' | 'roles' | 'security'
const props = withDefaults(defineProps<{ view?: Section }>(), { view: 'teams' })
const emit = defineEmits<{ navigate: [view: Section] }>()

const session = useSession()
const page = useIdentityPage()
const directory = useRoleDirectory(page)
const users = usePlatformUsers(page)
const teams = useTeamMembers(page, directory)
const canSecurityRead = computed(
  () => !!session.me?.platformActions.includes('platform.security.read')
)

const headings: Record<Section, { title: Parameters<typeof translate>[0] }> = {
  teams: { title: 'identity.teams' },
  users: { title: 'identity.users' },
  roles: { title: 'identity.roles' },
  security: { title: 'identity.security' },
}
const permitted = (view: Section) =>
  view === 'teams' ||
  (view === 'users'
    ? users.canRead
    : view === 'roles'
      ? directory.canManage
      : canSecurityRead.value)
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
    redirected.value = translate('identity.deniedSection', {
      get section() {
        return translate(headings[view].title)
      },
    })
    emit('navigate', 'teams')
  },
  { immediate: true }
)
onDeactivated(() => {
  redirected.value = ''
})

const statusText = computed(() => {
  if (page.checking) return translate('identity.checkingPermissions')
  if (page.syncing) return translate('identity.syncingPermissions')
  return page.busy ? translate('identity.processing') : page.notice
})
</script>
