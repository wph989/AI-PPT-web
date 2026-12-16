<template>
  <Card as="section" class="min-w-0 space-y-4 p-6" aria-labelledby="members-title">
    <div class="flex items-center gap-3">
      <h2
        id="members-title"
        tabindex="-1"
        :class="
          displayedTeams.length > 1 ? 'sr-only' : 'min-w-0 break-all text-title font-semibold'
        "
      >
        {{
          teams.current
            ? translate('identity.membersTitle', { name: teams.current.name })
            : translate('identity.teamsTitle')
        }}
      </h2>
      <Select
        v-if="displayedTeams.length > 1"
        :aria-label="translate('identity.switchTeam')"
        class="w-64 max-w-full"
        :model-value="teams.current?.id"
        :options="teamOptions"
        :disabled="!!teams.switchReason"
        :title="teams.switchReason || undefined"
        @change="switchTeam"
      />
      <Badge
        v-if="teams.current?.status === 'disabled' && displayedTeams.length === 1"
        tone="warning"
      >
        {{ translate('identity.disabled') }}
      </Badge>
      <LoadMoreButton
        v-if="teams.workspaceCursor"
        :disabled="page.busy"
        @click="teams.moreWorkspaces"
      >
        {{ translate('identity.loadMoreTeams') }}
      </LoadMoreButton>
      <Button
        v-if="teams.canCreate"
        class="ml-auto shrink-0"
        variant="ghost"
        size="sm"
        :aria-expanded="creating"
        aria-controls="create-team-form"
        @click="creating = !creating"
      >
        <Plus class="size-4" aria-hidden="true" />
        {{ translate('identity.createTeam') }}
      </Button>
    </div>
    <form
      v-if="teams.canCreate"
      v-show="creating"
      id="create-team-form"
      class="space-y-2 rounded-lg bg-secondary p-4"
      @submit.prevent="create"
    >
      <div class="flex items-center gap-3">
        <label for="team-name" class="text-control font-medium">{{
          translate('identity.teamName')
        }}</label>
        <Input id="team-name" v-model="newName" class="max-w-sm" maxlength="120" required />
        <Button :disabled="!!createReason" :title="createReason || undefined" type="submit">
          {{ translate('identity.create') }}
        </Button>
      </div>
      <p class="text-sm text-muted-foreground">{{ translate('identity.createTeamDescription') }}</p>
    </form>
    <TeamMembersPanel
      v-if="teams.current"
      :key="teams.opening"
      :page="page"
      :team="teams"
      :workspace="teams.current"
    />
    <EmptyState
      v-else-if="!page.busy && !page.error && !displayedTeams.length"
      visual="tray"
      :title="translate('identity.noTeams')"
    />
  </Card>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Plus } from '@lucide/vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import Input from '@/components/ui/Input.vue'
import Select from '@/components/ui/Select.vue'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import TeamMembersPanel from './TeamMembersPanel.vue'
import { translate } from './messages'
import type { IdentityPage } from './use-identity-page'
import type { TeamMembers } from './use-team-members'

const props = defineProps<{ active: boolean; page: IdentityPage; teams: TeamMembers }>()
const creating = ref(false)
const newName = ref('')
const displayedTeams = computed(() => {
  const { current, workspaces } = props.teams
  // 刷新只重读第一页，已选中的后续页团队仍需保留在切换器里。
  return current && !workspaces.some((item) => item.id === current.id)
    ? [current, ...workspaces]
    : workspaces
})
const teamOptions = computed(() =>
  displayedTeams.value.map((team) => ({
    value: team.id,
    label:
      team.status === 'disabled' ? `${team.name} · ${translate('identity.disabled')}` : team.name,
  }))
)

function switchTeam(id: string) {
  const team = displayedTeams.value.find((item) => item.id === id)
  if (team && team.id !== props.teams.current?.id) void props.teams.select(team)
}

// 授权核对成功后才打开首个可用团队，后台分区和权限读取失败时不触发成员读取。
watch(
  [
    () => props.active,
    () => props.teams.workspaces,
    () => props.page.blocked,
    () => props.page.busy,
  ],
  () => {
    const { active, page, teams } = props
    if (!active || page.blocked || page.busy || page.error || teams.current) return
    const initial =
      teams.workspaces.find((item) => item.status !== 'disabled') ?? teams.workspaces[0]
    if (initial) void teams.select(initial)
  },
  { immediate: true }
)

const createReason = computed(() => {
  if (props.page.busy) return translate('identity.processing')
  if (props.page.pendingCreate) return translate('identity.pendingCreateReason')
  return newName.value.trim() ? '' : translate('identity.fillTeamName')
})
function create() {
  if (createReason.value) return
  void props.teams.create(newName.value.trim(), () => {
    newName.value = ''
    creating.value = false
  })
}
</script>
