<template>
  <div class="space-y-3">
    <DataToolbar>
      <template v-if="workspace.status !== 'disabled'" #search>
        <form class="flex items-center gap-2" @submit.prevent="submitSearch">
          <div class="relative min-w-[200px] flex-1">
            <Search
              class="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              v-model="draftQuery"
              size="sm"
              clearable
              maxlength="120"
              class="pl-8"
              :aria-label="translate('identity.filterMembers')"
              :placeholder="translate('identity.filterMembersPlaceholder')"
              :disabled="team.loading || page.busy"
              @clear="submitSearch"
            />
          </div>
          <Button variant="outline" size="sm" type="submit" :disabled="team.loading || page.busy">
            {{ translate('identity.search') }}
          </Button>
        </form>
      </template>

      <template v-if="workspace.status !== 'disabled'" #filters>
        <Select
          v-model="draftStatus"
          size="sm"
          class="w-[120px]"
          :aria-label="translate('identity.status')"
          :options="statusOptions"
          :disabled="team.loading || page.busy"
          @change="submitSearch"
        />
      </template>

      <template #actions>
        <Button
          v-if="team.canManageTeam"
          variant="outline"
          size="sm"
          :aria-expanded="renaming"
          @click="renaming = !renaming"
        >
          {{ translate('identity.teamInfo') }}
        </Button>
        <Button
          v-if="team.canManageMembers && workspace.status !== 'disabled'"
          size="sm"
          :aria-label="`＋ ${translate('identity.addTeamMember')}`"
          :aria-expanded="adding"
          :disabled="!!addReason"
          :title="addReason || undefined"
          @click="adding = !adding"
        >
          <Plus class="size-3.5" aria-hidden="true" />
          {{ translate('identity.addTeamMember') }}
        </Button>
      </template>
    </DataToolbar>

    <Alert v-if="workspace.status === 'disabled'" tone="info" role="status" class="my-0">
      {{ translate('identity.teamDisabledMessage') }}
    </Alert>

    <form
      v-if="team.canManageTeam"
      v-show="renaming"
      class="flex flex-wrap items-end justify-between gap-3 rounded-xl border border-border bg-card p-4"
      @submit.prevent="rename"
    >
      <FormField
        class="min-w-[220px] flex-1 max-w-sm gap-1"
        :id="renameId"
        :label="translate('identity.renameTeam')"
        required
      >
        <Input :id="renameId" v-model="nameDraft" size="sm" maxlength="120" required />
      </FormField>
      <div class="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          :disabled="!!renameReason"
          :title="renameReason || undefined"
          type="submit"
        >
          {{ translate('identity.saveTeamName') }}
        </Button>
        <Button
          v-if="workspace.status !== 'disabled'"
          variant="outline"
          size="sm"
          type="button"
          :disabled="page.busy || !!uncertainReason"
          @click="team.toggleStatus('disabled')"
        >
          {{ translate('identity.disableTeam') }}
        </Button>
        <Button
          v-else
          variant="outline"
          size="sm"
          type="button"
          :disabled="page.busy || !!uncertainReason"
          @click="team.toggleStatus('active')"
        >
          {{ translate('identity.enableTeam') }}
        </Button>
        <template v-if="confirmDeleteTeam">
          <Button
            variant="destructive"
            size="sm"
            type="button"
            :disabled="page.busy || !!uncertainReason"
            @click="confirmDeleteEmptyTeam"
          >
            {{ translate('identity.confirmDeleteEmptyTeam') }}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            type="button"
            :disabled="page.busy"
            @click="confirmDeleteTeam = false"
          >
            {{ translate('identity.cancel') }}
          </Button>
        </template>
        <Button
          v-else
          variant="ghost"
          size="sm"
          type="button"
          class="text-destructive hover:bg-destructive/10 hover:text-destructive"
          :disabled="page.busy || !!uncertainReason"
          :title="translate('identity.deleteTeamTitle')"
          @click="confirmDeleteTeam = true"
        >
          {{ translate('identity.deleteEmptyTeam') }}
        </Button>
      </div>
    </form>

    <p v-if="team.loading" class="text-[13px] text-muted-foreground" role="status">
      {{ translate('identity.readingTeamMembers') }}
    </p>

    <Alert v-if="team.loadError" tone="error" class="my-0">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span>{{ team.loadError }}</span>
        <Button
          variant="outline"
          size="sm"
          :disabled="page.busy || team.loading"
          @click="team.reload"
        >
          {{ translate('identity.reloadMembers') }}
        </Button>
      </div>
    </Alert>

    <MemberAddForm
      v-if="team.canManageMembers"
      v-show="adding || team.addPending"
      :page="page"
      :team="team"
      :team-id="workspace.id"
    />

    <template v-if="workspace.status !== 'disabled'">
      <div class="data-table-frame">
        <table
          v-if="team.members.length"
          class="data-table"
          :aria-label="translate('identity.membersTable')"
        >
          <thead>
            <tr>
              <th class="w-[34%]">{{ translate('identity.member') }}</th>
              <th class="w-[14%]">{{ translate('identity.status') }}</th>
              <th class="w-[34%]">{{ translate('identity.role') }}</th>
              <th v-if="team.canManageMembers" class="w-[132px] text-right">
                {{ translate('identity.actions') }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="member in team.members"
              :key="member.userId"
              :data-selected="member.userId === editing?.userId || undefined"
            >
              <td class="max-w-0">
                <div class="copy-host flex items-center gap-2.5 min-w-0">
                  <Avatar
                    :fallback="
                      (member.displayName || translate('identity.unnamedMember')).slice(0, 1)
                    "
                    size="sm"
                  />
                  <strong class="truncate font-medium text-foreground">
                    {{ member.displayName || translate('identity.unnamedMember') }}
                  </strong>
                  <span
                    class="hidden font-mono text-[11px] text-muted-foreground lg:inline"
                    :title="member.userId"
                  >
                    {{ member.userId.slice(0, 8) }}
                  </span>
                  <CopyButton
                    :text="member.userId"
                    :target="translate('identity.userId')"
                    reveal-on-hover
                  />
                </div>
              </td>
              <td class="whitespace-nowrap">
                <Badge :tone="member.status === 'active' ? 'success' : 'neutral'">
                  {{
                    translate(member.status === 'active' ? 'identity.enabled' : 'identity.disabled')
                  }}
                </Badge>
              </td>
              <td class="max-w-0">
                <div class="flex flex-nowrap items-center gap-1 overflow-hidden">
                  <template v-if="member.roleIds.length">
                    <Badge
                      v-for="roleId in member.roleIds.slice(0, 3)"
                      :key="roleId"
                      tone="neutral"
                    >
                      {{ team.roleName(roleId) }}
                    </Badge>
                    <Badge v-if="member.roleIds.length > 3" tone="neutral">
                      +{{ member.roleIds.length - 3 }}
                    </Badge>
                  </template>
                  <span v-else class="text-xs text-muted-foreground">
                    {{ translate('identity.noRole') }}
                  </span>
                </div>
              </td>
              <td v-if="team.canManageMembers" class="whitespace-nowrap text-right">
                <div class="inline-flex items-center justify-end gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    class="h-7 px-2 text-[12px]"
                    :data-editor-trigger="'member:' + member.userId"
                    :disabled="!!editReason"
                    :title="editReason || undefined"
                    @click="edit(member, $event)"
                  >
                    {{ translate('identity.editMember') }}
                  </Button>
                  <RowActionMenu
                    :label="`${member.displayName || member.userId} ${translate('identity.actions')}`"
                    :items="[
                      {
                        key: 'edit',
                        label: translate('identity.editMember'),
                        disabled: !!editReason,
                      },
                      {
                        key: 'remove',
                        label: translate('identity.removeMember'),
                        danger: true,
                        separatorBefore: true,
                        disabled: !!rowReason,
                      },
                    ]"
                    @select="(key, ev) => (key === 'edit' ? edit(member, ev) : remove(member))"
                  />
                </div>
              </td>
            </tr>
          </tbody>
        </table>
        <EmptyState
          v-else-if="team.ready && !team.loading"
          :visual="team.memberQuery || team.memberStatus ? 'no-match' : 'tray'"
          :title="
            translate(
              team.memberQuery || team.memberStatus ? 'identity.noMembers' : 'identity.emptyTeam'
            )
          "
          class="border-0 py-10"
        />
      </div>

      <CursorPager
        v-if="team.ready && (team.members.length || team.memberPageIndex > 0)"
        id="teammembers-page-size"
        :page="team.memberPageIndex + 1"
        :count="team.members.length"
        :total="team.memberTotal"
        :size="team.memberLimit"
        :has-next="!!team.memberCursor"
        :disabled="page.busy || team.loading"
        @size="team.resizeMembers"
        @first="team.firstMemberPage()"
        @previous="team.prevMemberPage()"
        @next="team.nextMemberPage()"
      />
    </template>

    <MemberEditor
      v-if="editing && team.canManageMembers"
      :key="editKey"
      :page="page"
      :team="team"
      :member="editing"
      @close="closeEditor"
      @locked="memberLocked"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, useId, watch } from 'vue'
import type { Membership, Workspace } from '@aippt/protocol/types'
import { Plus, Search } from '@lucide/vue'
import Alert from '@/components/ui/Alert.vue'
import Avatar from '@/components/ui/Avatar.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import CopyButton from '@/components/ui/CopyButton.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import FormField from '@/components/ui/FormField.vue'
import Input from '@/components/ui/Input.vue'
import Select from '@/components/ui/Select.vue'
import CursorPager from '../ui/CursorPager.vue'
import DataToolbar from '../ui/DataToolbar.vue'
import RowActionMenu from '../ui/RowActionMenu.vue'
import { useEditorReturn } from './editor-return'
import MemberAddForm from './MemberAddForm.vue'
import MemberEditor from './MemberEditor.vue'
import { translate } from './messages'
import type { IdentityPage } from './use-identity-page'
import type { TeamMembers } from './use-team-members'

const props = defineProps<{ page: IdentityPage; team: TeamMembers; workspace: Workspace }>()

const renameId = useId()
const renaming = ref(false)
const adding = ref(false)
const confirmDeleteTeam = ref(false)
const nameDraft = ref(props.workspace.name)
const draftQuery = ref(props.team.memberQuery)
const draftStatus = ref(props.team.memberStatus)

const editing = shallowRef<Membership | null>(null)
const editKey = ref(0)
const editLock = ref('')
const editorReturn = useEditorReturn(() => props.page.busy)

const statusOptions = computed(() => [
  { label: translate('全部状态'), value: '' },
  { label: translate('identity.enabled'), value: 'active' },
  { label: translate('identity.disabled'), value: 'disabled' },
])

function submitSearch() {
  void props.team.searchMembers(draftQuery.value, draftStatus.value)
}

const uncertainReason = computed(() =>
  props.page.uncertain
    ? translate('identity.verifyChangeReason', { label: props.page.uncertain.label })
    : ''
)
const rowReason = computed(() => {
  if (props.page.busy) return translate('identity.processing')
  if (!props.team.ready) return translate('identity.teamNotReady')
  return uncertainReason.value
})
const editReason = computed(() => rowReason.value || editLock.value)
const addReason = computed(() => {
  if (props.page.busy) return translate('identity.processing')
  return props.page.pendingCreate ? translate('identity.pendingCreateReason') : ''
})
const renameReason = computed(() => {
  if (props.page.busy) return translate('identity.processing')
  if (uncertainReason.value) return uncertainReason.value
  const name = nameDraft.value.trim()
  if (!name) return translate('identity.fillTeamName')
  return name === props.workspace.name ? translate('identity.teamNameUnchanged') : ''
})

function rename() {
  if (!renameReason.value) void props.team.rename(nameDraft.value.trim())
}
async function confirmDeleteEmptyTeam() {
  confirmDeleteTeam.value = false
  await props.team.removeTeam()
}
function memberLocked(reason: string) {
  editLock.value = reason
  props.team.hold(reason)
}
function edit(member: Membership, event: Event | HTMLElement | null) {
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
  if (document.activeElement === document.body) document.getElementById('members-title')?.focus()
}
watch(
  () => props.team.canManageMembers,
  (value) => {
    if (value) return
    editing.value = null
    adding.value = false
  }
)
</script>
