<template>
  <form class="rounded-xl border border-border bg-card p-4 space-y-3.5" @submit.prevent="submit">
    <div class="flex flex-wrap items-end gap-3">
      <FormField
        class="min-w-[200px] max-w-xs flex-1 gap-1"
        id="member-query"
        :label="translate('identity.findAccount')"
      >
        <Input
          id="member-query"
          v-model="query"
          size="sm"
          :placeholder="translate('identity.searchAccountPlaceholder')"
          maxlength="120"
          :disabled="frozen"
          @keydown.enter.prevent="searchOnEnter"
        />
      </FormField>
      <Button
        variant="outline"
        size="sm"
        type="button"
        :disabled="!!searchReason"
        :title="searchReason || undefined"
        @click="search"
      >
        {{ translate('identity.search') }}
      </Button>
      <FormField
        class="min-w-[220px] max-w-sm flex-1 gap-1"
        id="member-id"
        :label="translate('identity.selectExistingAccount')"
      >
        <Select
          id="member-id"
          v-model="selected"
          size="sm"
          :options="candidateOptions"
          :placeholder="translate('identity.chooseAccount')"
          :disabled="frozen"
          class="w-full"
        />
      </FormField>
    </div>

    <Alert v-if="candidates.error" tone="error" class="my-0">{{ candidates.error }}</Alert>
    <p
      v-if="searched && !candidates.items.length && !candidates.busy"
      class="text-xs text-muted-foreground"
      role="status"
    >
      {{ translate('identity.noMatchingAccounts') }}
    </p>

    <div class="flex flex-wrap items-center justify-between gap-3 pt-1">
      <fieldset class="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-0 p-0 m-0">
        <legend class="mr-2 text-xs font-medium text-muted-foreground float-left">
          {{ translate('identity.assignableRoles') }}
        </legend>
        <CheckboxGroup
          v-model="roleIds"
          :options="assignableRoleOptions"
          :disabled="frozen"
          class="flex-row flex-wrap gap-x-4 gap-y-1.5"
        />
      </fieldset>
      <Button
        size="sm"
        :disabled="!!submitReason || !selected"
        :title="submitReason || undefined"
        type="submit"
      >
        {{ translate('identity.addMember') }}
      </Button>
    </div>
  </form>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import type { MemberCandidate, MemberCandidateList } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import CheckboxGroup from '@/components/ui/CheckboxGroup.vue'
import FormField from '@/components/ui/FormField.vue'
import Input from '@/components/ui/Input.vue'
import Select from '@/components/ui/Select.vue'
import { api, isAccessDenied } from '../shared/api'
import { useAppendList } from '../shared/cursor-list'
import { translate } from './messages'
import type { IdentityPage } from './use-identity-page'
import type { TeamMembers } from './use-team-members'

const props = defineProps<{ page: IdentityPage; team: TeamMembers; teamId: string }>()
const assignableRoleOptions = computed(() =>
  props.team.assignableRoles.map((role) => ({ label: role.name, value: role.id }))
)
const query = ref('')
const selected = ref('')
const roleIds = ref<string[]>([])
const searched = ref(false)
let term = ''

const candidates = reactive(
  useAppendList<MemberCandidate>({
    canRead: () => props.team.canManageMembers,
    async read(cursor) {
      const params = new URLSearchParams({ q: term, limit: '50' })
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
    dropOnFailure: isAccessDenied,
  })
)

const frozen = computed(() => !!props.page.pendingCreate)
const candidateOptions = computed(() =>
  candidates.items.map((candidate) => ({
    label: `${candidate.displayName} · ${candidate.userId.slice(0, 8)}`,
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
