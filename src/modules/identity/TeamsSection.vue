<template>
  <section class="min-w-0 space-y-4" aria-labelledby="members-title">
    <div
      class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3"
    >
      <div class="flex flex-wrap items-center gap-3 min-w-0">
        <h2
          id="members-title"
          tabindex="-1"
          :class="
            displayedTeams.length > 1
              ? 'sr-only'
              : 'min-w-0 truncate text-[14px] font-semibold text-foreground'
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
          size="sm"
          class="w-[240px] max-w-full"
          :model-value="teams.current?.id"
          :options="teamOptions"
          :disabled="!!teams.switchReason"
          :title="teams.switchReason || undefined"
          @change="switchTeam"
        />
        <Badge
          v-if="teams.current"
          :tone="teams.current.status === 'disabled' ? 'warning' : 'success'"
        >
          {{
            teams.current.status === 'disabled'
              ? translate('identity.disabled')
              : translate('identity.enabled')
          }}
        </Badge>
      </div>

      <Button
        v-if="teams.canCreate"
        variant="outline"
        size="sm"
        :aria-expanded="creating"
        aria-controls="create-team-form"
        @click="creating = !creating"
      >
        <Plus class="size-3.5" aria-hidden="true" />
        {{ translate('identity.createTeam') }}
      </Button>
    </div>

    <form
      v-if="teams.canCreate"
      v-show="creating"
      id="create-team-form"
      class="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4"
      @submit.prevent="create"
    >
      <FormField
        class="min-w-[220px] flex-1 max-w-sm gap-1"
        id="team-name"
        :label="translate('identity.teamName')"
        required
      >
        <Input id="team-name" v-model="newName" size="sm" maxlength="120" required />
      </FormField>
      <div class="flex items-center gap-2">
        <Button
          size="sm"
          :disabled="!!createReason"
          :title="createReason || undefined"
          type="submit"
        >
          {{ translate('identity.create') }}
        </Button>
        <Button variant="ghost" size="sm" type="button" @click="creating = false">
          {{ translate('identity.cancel') }}
        </Button>
      </div>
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
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Plus } from '@lucide/vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import FormField from '@/components/ui/FormField.vue'
import Input from '@/components/ui/Input.vue'
import Select from '@/components/ui/Select.vue'
import { translate } from './messages'
import TeamMembersPanel from './TeamMembersPanel.vue'
import type { IdentityPage } from './use-identity-page'
import type { TeamMembers } from './use-team-members'

const props = defineProps<{ active: boolean; page: IdentityPage; teams: TeamMembers }>()
const creating = ref(false)
const newName = ref('')

const displayedTeams = computed(() => {
  const { current, workspaces } = props.teams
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
