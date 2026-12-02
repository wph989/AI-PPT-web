<template>
  <div class="grid min-w-0 gap-5">
    <Card as="section" class="space-y-5 p-6" aria-labelledby="teams-title">
      <div class="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 id="teams-title" class="text-base font-semibold text-foreground">我的团队</h2>
          <p class="mt-1 text-sm text-muted-foreground">选择团队，管理信息与成员。</p>
        </div>
        <span class="whitespace-nowrap text-xs text-muted-foreground">
          已加载 {{ displayedTeams.length }} 个
        </span>
      </div>
      <ul v-if="displayedTeams.length" class="flex flex-wrap gap-3">
        <li
          v-for="team in displayedTeams"
          :key="team.id"
          class="min-w-[200px] max-w-[340px] flex-1"
        >
          <button
            type="button"
            class="flex min-h-[68px] w-full flex-col items-start justify-center gap-1 rounded-xl border px-4 py-3 text-left transition-colors duration-[180ms] ease-[var(--ease-apple)] cursor-pointer disabled:cursor-not-allowed disabled:bg-[var(--disabled-bg)] disabled:text-muted-foreground disabled:border-border"
            :class="
              teams.current?.id === team.id
                ? 'border-[var(--status-brand-border)] bg-[var(--status-brand-bg)] text-[var(--status-brand-fg)]'
                : 'border-border bg-card text-foreground hover:border-[#C6C6CC] hover:bg-secondary'
            "
            :aria-label="`${team.name} 查看成员 →`"
            :aria-pressed="teams.current?.id === team.id"
            :disabled="!!teams.switchReason"
            :title="teams.switchReason || undefined"
            @click="teams.select(team)"
          >
            <span class="flex w-full items-center justify-between gap-2 font-semibold">
              <span class="truncate">{{ team.name }}</span>
              <Badge v-if="team.status === 'disabled'" tone="warning">已停用</Badge>
            </span>
            <span
              class="inline-flex items-center gap-1 text-xs"
              :class="teams.current?.id === team.id ? 'text-primary' : 'text-muted-foreground'"
            >
              查看成员
              <ArrowRight class="size-3.5" aria-hidden="true" />
            </span>
          </button>
        </li>
      </ul>
      <EmptyState v-if="!displayedTeams.length" title="你还没有可访问的团队。" />
      <Accordion v-if="teams.canCreate">
        <AccordionItem value="create" title="新建团队">
          <div class="space-y-3 rounded-xl bg-secondary p-4">
            <p class="text-xs text-muted-foreground">创建一个独立的团队空间，随后添加已有账号。</p>
            <form @submit.prevent="create">
              <div class="space-y-1.5">
                <label for="team-name" class="block text-xs font-medium text-muted-foreground">
                  团队名称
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
                    创建团队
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
        加载更多团队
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
