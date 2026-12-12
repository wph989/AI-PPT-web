<template>
  <div class="grid min-w-0 items-start gap-5 lg:grid-cols-[300px_minmax(0,1fr)]">
    <Card
      as="section"
      class="space-y-4 p-6 lg:sticky lg:top-[calc(var(--app-topbar-height)+20px)]"
      aria-labelledby="teams-title"
    >
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="teams-title" class="text-base font-semibold text-foreground">
            {{ translate('identity.teamsTitle') }}
          </h2>
          <p class="mt-0.5 text-sm text-muted-foreground">
            {{ translate('identity.chooseTeam') }}
          </p>
        </div>
        <span class="whitespace-nowrap text-xs text-muted-foreground tabular-nums">
          {{ translate('identity.loadedCount', { count: displayedTeams.length }) }}
        </span>
      </div>
      <ul v-if="displayedTeams.length" class="space-y-2">
        <li v-for="team in displayedTeams" :key="team.id">
          <button
            type="button"
            class="flex min-h-[58px] w-full flex-col items-start justify-center gap-0.5 rounded-xl border px-3.5 py-2.5 text-left transition-colors duration-[180ms] ease-[var(--ease-apple)] cursor-pointer disabled:cursor-not-allowed disabled:bg-[var(--disabled-bg)] disabled:text-muted-foreground disabled:border-border"
            :class="
              teams.current?.id === team.id
                ? 'border-[var(--status-brand-border)] bg-[var(--status-brand-bg)] text-[var(--status-brand-fg)]'
                : 'border-border bg-card text-foreground hover:border-[#bfdbfe] hover:bg-secondary/70'
            "
            :aria-label="translate('{value1} 查看成员 →', { value1: team.name })"
            :aria-pressed="teams.current?.id === team.id"
            :disabled="!!teams.switchReason"
            :title="teams.switchReason || undefined"
            @click="teams.select(team)"
          >
            <span class="flex w-full items-center justify-between gap-2 font-semibold">
              <span class="truncate">{{ team.name }}</span>
              <Badge v-if="team.status === 'disabled'" tone="warning">{{
                translate('identity.disabled')
              }}</Badge>
            </span>
            <span
              class="inline-flex items-center gap-1 text-xs"
              :class="teams.current?.id === team.id ? 'text-primary' : 'text-muted-foreground'"
            >
              {{ translate('identity.viewMembers') }}
              <ArrowRight class="size-3.5" aria-hidden="true" />
            </span>
          </button>
        </li>
      </ul>
      <EmptyState v-if="!displayedTeams.length" :title="translate('identity.noTeams')" />
      <Accordion v-if="teams.canCreate">
        <AccordionItem value="create" :title="translate('identity.createTeam')">
          <div class="space-y-3 border-t border-border pt-3">
            <p class="text-xs text-muted-foreground">
              {{ translate('identity.createTeamDescription') }}
            </p>
            <form @submit.prevent="create">
              <div class="space-y-1.5">
                <label for="team-name" class="block text-xs font-medium text-muted-foreground">
                  {{ translate('identity.teamName') }}
                </label>
                <div class="flex flex-wrap items-center gap-3">
                  <div class="min-w-[200px] max-w-sm flex-1">
                    <Input id="team-name" v-model="newName" maxlength="120" required />
                  </div>
                  <Button
                    :disabled="!!createReason"
                    :title="createReason || undefined"
                    type="submit"
                    size="sm"
                  >
                    {{ translate('identity.create') }}
                  </Button>
                </div>
              </div>
            </form>
          </div>
        </AccordionItem>
      </Accordion>
      <LoadMoreButton
        v-if="teams.workspaceCursor || session.workspaceCursor"
        :disabled="page.busy || session.busy"
        @click="teams.workspaceCursor ? teams.moreWorkspaces() : session.moreWorkspaces()"
      >
        {{ translate('identity.loadMoreTeams') }}
      </LoadMoreButton>
    </Card>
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
import { ArrowRight } from '@lucide/vue'
import Accordion from '@/components/ui/Accordion.vue'
import AccordionItem from '@/components/ui/AccordionItem.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import Input from '@/components/ui/Input.vue'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import { useSession } from './session'
import TeamMembersPanel from './TeamMembersPanel.vue'
import { translate } from './messages'
import type { IdentityPage } from './use-identity-page'
import type { TeamMembers } from './use-team-members'

/** “团队成员”分区：当前账号可访问的团队、新建团队，以及选中团队的成员面板。 */
const props = defineProps<{ page: IdentityPage; teams: TeamMembers }>()
const session = useSession()
const displayedTeams = computed(() =>
  props.teams.workspaces.length ? props.teams.workspaces : session.workspaces
)
const newName = ref('')
const createReason = computed(() => {
  if (props.page.busy) return translate('identity.processing')
  if (props.page.pendingCreate) return translate('identity.pendingCreateReason')
  return newName.value.trim() ? '' : translate('identity.fillTeamName')
})
function create() {
  if (createReason.value) return
  void props.teams.create(newName.value.trim(), () => {
    newName.value = ''
  })
}
</script>
