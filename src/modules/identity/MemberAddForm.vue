<template>
  <form class="space-y-4 rounded-xl bg-secondary p-5" @submit.prevent="submit">
    <div>
      <h3 class="text-sm font-semibold text-foreground">
        {{ translate('identity.addExistingAccount') }}
      </h3>
      <p class="mt-0.5 text-xs text-muted-foreground">
        {{ translate('identity.addExistingAccountHint') }}
      </p>
    </div>
    <div class="space-y-1.5">
      <label for="member-query" class="block text-xs font-medium text-muted-foreground">{{
        translate('identity.findAccount')
      }}</label>
      <div class="flex flex-wrap items-center gap-2.5">
        <div class="min-w-[200px] max-w-xs flex-1">
          <Input
            id="member-query"
            v-model="query"
            :placeholder="translate('identity.searchAccountPlaceholder')"
            maxlength="120"
            :disabled="frozen"
            @keydown.enter.prevent="searchOnEnter"
          />
        </div>
        <Button
          variant="outline"
          size="sm"
          :disabled="!!searchReason"
          :title="searchReason || undefined"
          @click="search"
        >
          {{ translate('identity.search') }}
        </Button>
      </div>
    </div>
    <Alert v-if="candidates.error" tone="error">{{ candidates.error }}</Alert>
    <p
      v-if="searched && !candidates.items.length && !candidates.busy"
      class="text-xs text-muted-foreground"
      role="status"
    >
      {{ translate('identity.noMatchingAccounts') }}
    </p>
    <FormField
      class="max-w-sm space-y-1.5"
      id="member-id"
      :label="translate('identity.selectExistingAccount')"
    >
      <Select
        id="member-id"
        v-model="selected"
        :options="candidateOptions"
        :placeholder="translate('identity.chooseAccount')"
        :disabled="frozen"
        class="w-full"
      />
    </FormField>
    <LoadMoreButton
      v-if="candidates.nextCursor"
      :disabled="candidates.busy"
      @click="candidates.more"
    >
      {{ translate('identity.loadMoreCandidates') }}
    </LoadMoreButton>
    <fieldset class="space-y-2.5 rounded-xl border border-border bg-card p-4">
      <legend class="px-1 text-xs font-semibold text-foreground">
        {{ translate('identity.assignableRoles') }}
      </legend>
      <CheckboxGroup
        v-model="roleIds"
        :options="assignableRoleOptions"
        :disabled="frozen"
        class="flex-row flex-wrap gap-x-5 gap-y-2"
      />
    </fieldset>
    <Button size="sm" :disabled="!!submitReason" :title="submitReason || undefined" type="submit">
      {{ translate('identity.addMember') }}
    </Button>
  </form>
</template>
<script setup lang="ts">
import FormField from '@/components/ui/FormField.vue'
import { computed, reactive, ref, watch } from 'vue'
import type { MemberCandidate, MemberCandidateList } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import CheckboxGroup from '@/components/ui/CheckboxGroup.vue'
import Input from '@/components/ui/Input.vue'
import Select from '@/components/ui/Select.vue'
import { api, isAccessDenied } from '../shared/api'
import { useAppendList } from '../shared/cursor-list'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import type { IdentityPage } from './use-identity-page'
import type { TeamMembers } from './use-team-members'
import { translate } from './messages'

/**
 * 把已有账号加入团队：按姓名查找候选账号，选中一个并勾选角色。
 * 候选只在当前团队、当前管理权限下有效；权限变化即清空。
 */
const props = defineProps<{ page: IdentityPage; team: TeamMembers; teamId: string }>()
const assignableRoleOptions = computed(() =>
  props.team.assignableRoles.map((role) => ({ label: role.name, value: role.id }))
)
const query = ref(''),
  selected = ref(''),
  roleIds = ref<string[]>([]),
  /** 已经按某个查询词读到过结果，用来区分“还没查”和“查不到”。 */
  searched = ref(false)
/** 当前候选列表对应的查询词；“加载更多候选”沿用它，不随输入框变化。 */
let term = ''

const candidates = reactive(
  useAppendList<MemberCandidate>({
    canRead: () => props.team.canManageMembers,
    async read(cursor) {
      const params = new URLSearchParams({ q: term, limit: '20' })
      if (cursor) params.set('cursor', cursor)
      return (
        await api.request<MemberCandidateList>(
          `/workspaces/${props.teamId}/member-candidates?${params}`,
          { schema: 'MemberCandidateList', workspaceId: props.teamId }
        )
      ).data
    },
    key: (candidate) => candidate.userId,
    get failureText() {
      return translate('identity.candidateReadFailed')
    },
    // 已经无权查找：不留着此前读到的候选。
    dropOnFailure: isAccessDenied,
  })
)
/** 有创建结果待确认时冻结表单：重试用的是原请求，这里再改不会生效。 */
const frozen = computed(() => !!props.page.pendingCreate)
const candidateOptions = computed(() =>
  candidates.items.map((candidate) => ({
    label: `${candidate.displayName} · ${candidate.userId}`,
    value: candidate.userId,
  }))
)
function searchOnEnter(event: KeyboardEvent | Event) {
  if ('isComposing' in event && (event.isComposing || event.keyCode === 229)) return
  void search()
}
const pendingReason = computed(() =>
  props.page.pendingCreate ? translate('identity.pendingCreateReason') : ''
)
const searchReason = computed(() => {
  if (pendingReason.value) return pendingReason.value
  if (candidates.busy) return translate('identity.searching')
  return query.value.trim().length < 2 ? translate('identity.minSearchCharacters') : ''
})
const submitReason = computed(() => {
  if (props.page.busy) return translate('identity.processing')
  if (pendingReason.value) return pendingReason.value
  return props.team.ready ? '' : translate('identity.teamNotReady')
})

function reset() {
  candidates.clear()
  term = ''
  query.value = ''
  selected.value = ''
  roleIds.value = []
  searched.value = false
}
async function search() {
  if (searchReason.value) return
  term = query.value.trim()
  // 换了查询词：上一批候选和已选的账号都不再对应。
  candidates.clear()
  selected.value = ''
  searched.value = false
  await candidates.reload()
  searched.value = !candidates.error
}
function submit() {
  if (submitReason.value || !selected.value) return
  void props.team.add(selected.value, roleIds.value, reset)
}
watch(() => props.team.canManageMembers, reset)
</script>
