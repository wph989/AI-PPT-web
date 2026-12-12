<template>
  <Card as="section" class="space-y-5 p-6" aria-labelledby="members-title">
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h2
          id="members-title"
          ref="heading"
          tabindex="-1"
          class="flex flex-wrap items-center gap-2 text-base font-semibold text-foreground focus:not(:focus-visible):outline-none focus-visible:outline-2 focus-visible:outline-ring focus-visible:rounded-sm"
        >
          <span>{{ translate('identity.membersTitle', { name: workspace.name }) }}</span>
          <Badge v-if="workspace.status === 'disabled'" tone="warning">{{
            translate('identity.disabled')
          }}</Badge>
        </h2>
      </div>
      <div class="flex flex-wrap items-center gap-2">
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
      </div>
    </div>
    <Alert v-if="workspace.status === 'disabled'" tone="info" role="status">
      {{ translate('identity.teamDisabledMessage') }}
    </Alert>
    <form
      v-if="team.canManageTeam"
      v-show="renaming"
      class="max-w-2xl space-y-3 border-y border-border py-4"
      @submit.prevent="rename"
    >
      <FormField
        class="max-w-md space-y-1.5"
        :id="renameId"
        :label="translate('identity.renameTeam')"
        required
      >
        <Input :id="renameId" v-model="nameDraft" maxlength="120" required />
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
          :disabled="page.busy || !!uncertainReason"
          @click="team.toggleStatus('disabled')"
        >
          {{ translate('identity.disableTeam') }}
        </Button>
        <Button
          v-else
          variant="outline"
          size="sm"
          :disabled="page.busy || !!uncertainReason"
          @click="team.toggleStatus('active')"
        >
          {{ translate('identity.enableTeam') }}
        </Button>
        <template v-if="confirmDeleteTeam">
          <Button
            variant="destructive"
            size="sm"
            :disabled="page.busy || !!uncertainReason"
            @click="confirmDeleteEmptyTeam"
          >
            {{ translate('identity.confirmDeleteEmptyTeam') }}
          </Button>
          <Button
            variant="ghost"
            size="sm"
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
          class="text-destructive hover:bg-destructive/10 hover:text-destructive"
          :disabled="page.busy || !!uncertainReason"
          :title="translate('identity.deleteTeamTitle')"
          @click="confirmDeleteTeam = true"
        >
          {{ translate('identity.deleteEmptyTeam') }}
        </Button>
      </div>
    </form>
    <p v-if="team.loading" class="text-sm text-muted-foreground" role="status">
      {{ translate('identity.readingTeamMembers') }}
    </p>
    <Alert v-if="team.loadError" tone="error">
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
    <div class="flex flex-wrap items-end justify-between gap-4">
      <FormField
        class="min-w-[240px] max-w-sm flex-1 space-y-1.5"
        :id="filterId"
        :label="translate('identity.filterMembers')"
      >
        <Input
          :id="filterId"
          v-model="filter"
          clearable
          :placeholder="translate('identity.filterMembersPlaceholder')"
        />
      </FormField>
      <span class="whitespace-nowrap text-xs text-muted-foreground">
        {{ translate('identity.loadedMembers', { count: team.members.length }) }}
      </span>
    </div>
    <div
      class="overflow-x-auto"
      tabindex="0"
      role="region"
      :aria-label="translate('identity.membersTable')"
    >
      <Table v-if="visibleMembers.length">
        <TableHeader>
          <TableRow>
            <TableHead class="min-w-[200px]">{{ translate('identity.member') }}</TableHead>
            <TableHead class="min-w-[120px]">{{ translate('identity.status') }}</TableHead>
            <TableHead class="min-w-[180px]">{{ translate('identity.role') }}</TableHead>
            <TableHead v-if="team.canManageMembers" class="min-w-[180px]">{{
              translate('identity.actions')
            }}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow
            v-for="member in visibleMembers"
            :key="member.userId"
            :data-selected="member.userId === editing?.userId || undefined"
          >
            <TableCell>
              <strong class="block font-semibold text-foreground">
                {{ member.displayName || translate('identity.unnamedMember') }}
              </strong>
              <Accordion class="mt-1.5 border-0 bg-transparent">
                <AccordionItem
                  value="id"
                  :title="translate('identity.accountIdentity')"
                  class="border-0"
                >
                  <span class="break-all font-mono text-xs text-muted-foreground">
                    {{ member.userId }}
                  </span>
                </AccordionItem>
              </Accordion>
            </TableCell>
            <TableCell class="whitespace-nowrap">
              <Badge :tone="member.status === 'active' ? 'success' : 'neutral'">
                {{
                  translate(member.status === 'active' ? 'identity.enabled' : 'identity.disabled')
                }}
              </Badge>
            </TableCell>
            <TableCell class="text-muted-foreground">
              {{ member.roleIds.map(team.roleName).join('、') || translate('identity.noRole') }}
            </TableCell>
            <TableCell v-if="team.canManageMembers" class="whitespace-nowrap">
              <div class="flex flex-wrap items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  :data-editor-trigger="'member:' + member.userId"
                  :disabled="!!editReason"
                  :title="editReason || undefined"
                  @click="edit(member, $event)"
                >
                  {{ translate('identity.editMember') }}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  class="text-destructive hover:bg-destructive/10 hover:text-destructive"
                  :disabled="!!rowReason"
                  :title="rowReason || undefined"
                  @click="remove(member)"
                >
                  {{ translate('identity.removeMember') }}
                </Button>
              </div>
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
      <EmptyState
        v-if="!visibleMembers.length && !team.loading && !team.loadError"
        :title="translate('identity.noMembers')"
      />
    </div>
    <LoadMoreButton
      v-if="team.memberCursor"
      :disabled="page.busy || team.loading"
      @click="team.more"
    >
      {{ translate('identity.loadMoreMembers') }}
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
  </Card>
</template>
<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, useId, watch } from 'vue'
import type { Membership, Workspace } from '@aippt/protocol/types'
import { Plus } from '@lucide/vue'
import Accordion from '@/components/ui/Accordion.vue'
import AccordionItem from '@/components/ui/AccordionItem.vue'
import Alert from '@/components/ui/Alert.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import Input from '@/components/ui/Input.vue'
import FormField from '@/components/ui/FormField.vue'
import Table from '@/components/ui/Table.vue'
import TableBody from '@/components/ui/TableBody.vue'
import TableCell from '@/components/ui/TableCell.vue'
import TableHead from '@/components/ui/TableHead.vue'
import TableHeader from '@/components/ui/TableHeader.vue'
import TableRow from '@/components/ui/TableRow.vue'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import { useEditorReturn } from './editor-return'
import MemberAddForm from './MemberAddForm.vue'
import MemberEditor from './MemberEditor.vue'
import type { IdentityPage } from './use-identity-page'
import type { TeamMembers } from './use-team-members'
import { translate } from './messages'

/**
 * 选中团队的成员面板：团队信息、添加成员、成员表和成员编辑。
 * 每次选中团队都是新的实例：表单填写、候选和编辑中的成员随之丢弃；授权核对只换成员快照，面板留在原处。
 */
const props = defineProps<{ page: IdentityPage; team: TeamMembers; workspace: Workspace }>()

const heading = ref<HTMLElement>(),
  renameId = useId(),
  filterId = useId()
const renaming = ref(false),
  adding = ref(false),
  confirmDeleteTeam = ref(false),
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
  props.page.uncertain
    ? translate('identity.verifyChangeReason', { label: props.page.uncertain.label })
    : ''
)
/** 成员行上的操作共同的置灰原因；可以操作时为空。 */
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
