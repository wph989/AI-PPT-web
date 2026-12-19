<template>
  <div class="identity-settings flex min-h-full flex-col">
    <WorkspaceTopbar
      :title="translate(headings[section].title)"
      :breadcrumb="
        section === 'teams'
          ? `${translate('设置')} · ${translate('团队协作')}`
          : `${translate('设置')} · ${translate('平台全局')}`
      "
    >
      <template #actions>
        <h2 id="identity-title" tabindex="-1" class="sr-only">
          {{ translate(headings[section].title) }}
        </h2>
        <div
          v-if="(section === 'users' || section === 'security') && users.canRead && canSecurityRead"
          class="inline-flex items-center rounded-lg border border-border bg-secondary/70 p-0.5"
          role="group"
          :aria-label="translate('账号与安全策略切换')"
        >
          <button
            type="button"
            :aria-pressed="section === 'users'"
            :class="[
              'h-7 cursor-pointer rounded-md px-2.5 text-[12px] font-medium transition-colors',
              section === 'users'
                ? 'bg-card text-foreground shadow-2xs'
                : 'text-muted-foreground hover:text-foreground',
            ]"
            @click="emit('navigate', 'users')"
          >
            {{ translate('identity.users') }}
          </button>
          <button
            type="button"
            :aria-pressed="section === 'security'"
            :class="[
              'h-7 cursor-pointer rounded-md px-2.5 text-[12px] font-medium transition-colors',
              section === 'security'
                ? 'bg-card text-foreground shadow-2xs'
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
          <RefreshCw
            :class="['size-3.5', page.busy || page.checking ? 'animate-spin' : '']"
            aria-hidden="true"
          />
          {{
            page.failed ? translate('identity.refreshPermissions') : translate('identity.refresh')
          }}
        </Button>
      </template>
    </WorkspaceTopbar>

    <div class="flex-1 px-6 py-5 space-y-4">
      <Alert v-if="page.error" tone="error" class="my-0">{{ page.error }}</Alert>
      <Alert v-if="session.error" tone="error" class="my-0">{{ session.error }}</Alert>
      <Alert v-if="redirected" tone="info" role="status" class="my-0">{{ redirected }}</Alert>

      <Alert v-if="page.pendingCreate" v-show="!page.blocked" tone="error" class="my-0">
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

      <Alert v-if="page.uncertain" v-show="!page.blocked" tone="error" class="my-0">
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

      <p v-if="statusText" class="text-[13px] text-muted-foreground" role="status">
        {{ statusText }}
      </p>

      <div
        v-show="!page.blocked"
        class="settings-layout min-w-0"
        :inert="page.blocked"
        @click="redirected = ''"
      >
        <div
          v-for="item in visibleTabs"
          v-show="section === item.value"
          :id="`identity-panel-${item.value}`"
          :key="item.value"
        >
          <TeamsSection
            v-if="item.value === 'teams'"
            :active="section === 'teams'"
            :page="page"
            :teams="teams"
          />
          <UsersSection
            v-else-if="item.value === 'users'"
            :page="page"
            :users="users"
            :directory="directory"
          />
          <RolesSection v-else-if="item.value === 'roles'" :page="page" :directory="directory" />
          <SecurityPolicyPanel v-else />
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onDeactivated, ref, watch } from 'vue'
import { RefreshCw } from '@lucide/vue'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import WorkspaceTopbar from '../ui/WorkspaceTopbar.vue'
import { translate } from './messages'
import RolesSection from './RolesSection.vue'
import SecurityPolicyPanel from './SecurityPolicyPanel.vue'
import { useSession } from './session'
import TeamsSection from './TeamsSection.vue'
import { useIdentityPage } from './use-identity-page'
import { usePlatformUsers } from './use-platform-users'
import { useRoleDirectory } from './use-role-directory'
import { useTeamMembers } from './use-team-members'
import UsersSection from './UsersSection.vue'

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

const visibleTabs = computed<Array<{ value: Section; label: string }>>(() => [
  { value: 'teams', label: translate('identity.teams') },
  ...(users.canRead ? [{ value: 'users' as const, label: translate('identity.users') }] : []),
  ...(directory.canManage ? [{ value: 'roles' as const, label: translate('identity.roles') }] : []),
  ...(canSecurityRead.value
    ? [{ value: 'security' as const, label: translate('identity.security') }]
    : []),
])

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

const section = computed<Section>(() => (permitted(props.view) ? props.view : 'teams'))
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
