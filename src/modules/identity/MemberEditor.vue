<template>
  <section
    class="mt-5 space-y-4 rounded-xl border border-border bg-secondary p-5"
    aria-labelledby="member-edit-title"
    @keydown.esc.stop="close"
  >
    <header class="flex items-center justify-between gap-4 border-b border-border pb-3">
      <h3
        id="member-edit-title"
        ref="heading"
        tabindex="-1"
        class="text-base font-semibold text-foreground focus:outline-none"
      >
        {{ translate('identity.editMember') }}
      </h3>
      <Button
        variant="ghost"
        size="icon-sm"
        :aria-label="translate('identity.close')"
        :disabled="!!closeReason"
        :title="closeReason || undefined"
        @click="close"
      >
        <X class="size-4" aria-hidden="true" />
      </Button>
    </header>
    <p class="text-xs text-muted-foreground">
      {{ translate('identity.userId') }}
      <span class="font-mono text-foreground">{{ member.userId }}</span>
    </p>
    <Alert v-if="error" tone="error">{{ error }}</Alert>
    <Alert v-if="notice" tone="info" role="status">{{ notice }}</Alert>
    <form class="space-y-4" @submit.prevent="save">
      <fieldset
        :disabled="busy || unknown"
        class="space-y-4 rounded-xl border border-border bg-card p-4"
      >
        <legend class="px-1 text-xs font-semibold text-foreground">
          {{ translate('identity.memberStatusAndRoles') }}
        </legend>
        <FormField
          class="max-w-xs space-y-1.5"
          :id="statusId"
          :label="translate('identity.memberStatus')"
        >
          <Select
            :id="statusId"
            v-model="status"
            :options="statusOptions"
            :disabled="busy || unknown"
            class="w-full"
          />
        </FormField>
        <CheckboxGroup
          v-model="roleIds"
          :options="assignableRoleOptions"
          :disabled="busy || unknown || status === 'disabled'"
          class="flex-row flex-wrap gap-x-5 gap-y-2"
        />
      </fieldset>
      <p class="text-xs text-muted-foreground">{{ translate('identity.disableClearsRoles') }}</p>
      <div class="flex flex-wrap items-center gap-2.5">
        <Button :disabled="!!saveReason" :title="saveReason || undefined" type="submit" size="sm">
          {{ translate('identity.saveMember') }}
        </Button>
        <Button variant="outline" size="sm" :disabled="busy" @click="draft.load()">
          {{
            unknown
              ? translate('identity.verifyMember')
              : translate('identity.reloadMemberKeepDraft')
          }}
        </Button>
      </div>
    </form>
  </section>
</template>
<script setup lang="ts">
import FormField from '@/components/ui/FormField.vue'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import type { Membership, MembershipPatch } from '@aippt/protocol/types'
import { X } from '@lucide/vue'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import CheckboxGroup from '@/components/ui/CheckboxGroup.vue'
import Select from '@/components/ui/Select.vue'
import { api } from '../shared/api'
import { useSession } from './session'
import type { IdentityPage } from './use-identity-page'
import type { TeamMembers } from './use-team-members'
import { sameIds, useVersionedDraft } from '../shared/versioned-draft'
import { translate } from './messages'

/**
 * 在成员表下方原位编辑一位成员的状态和团队角色。与页面共用一把操作锁。
 * 每次打开都是新的实例：草稿取自打开时读到的当前成员，关闭即丢弃。
 */
const props = defineProps<{ page: IdentityPage; team: TeamMembers; member: Membership }>()
const assignableRoleOptions = computed(() =>
  props.team.assignableRoles.map((role) => ({ label: role.name, value: role.id }))
)
const emit = defineEmits<{
  close: []
  /** 不能换团队的原因；空串表示可以换。 */
  locked: [reason: string]
}>()
const session = useSession()
const heading = ref<HTMLElement>(),
  statusId = useId()
const status = ref(props.member.status),
  roleIds = ref([...props.member.roleIds])
const statusOptions = [
  {
    get label() {
      return translate('identity.enabled')
    },
    value: 'active' as const,
  },
  {
    get label() {
      return translate('identity.disabled')
    },
    value: 'disabled' as const,
  },
]
const teamId = props.member.workspaceId,
  path = `/workspaces/${teamId}/members/${props.member.userId}`

const draft = useVersionedDraft<Membership, MembershipPatch>({
  gate: props.page.gate,
  read: () => api.request<Membership>(path, { workspaceId: teamId, schema: 'Membership' }),
  adopt(current) {
    status.value = current.status
    roleIds.value = [...current.roleIds]
  },
  // 停用会清除团队角色，核对时以“没有角色”为准。
  matches: (sent, current) =>
    sent.status === current.status &&
    (sent.status === 'disabled'
      ? !current.roleIds.length
      : sameIds(sent.roleIds ?? [], current.roleIds)),
  describe: (current) =>
    translate('identity.currentMemberState', {
      get status() {
        return translate(current.status === 'active' ? 'identity.enabled' : 'identity.disabled')
      },
      roles: current.roleIds.map(props.team.roleName).join('、') || translate('identity.noRole'),
    }),
  texts: {
    get readFailed() {
      return translate('identity.memberReadFailed')
    },
    get writeFailed() {
      return translate('identity.memberSaveFailed')
    },
    get confirmed() {
      return translate('identity.memberChangeConfirmed')
    },
    get unknown() {
      return translate('identity.verifyMemberResult')
    },
  },
})
const { etag, busy, unknown, error, notice } = draft

const saveReason = computed(() => {
  if (busy.value) return translate('identity.processing')
  if (unknown.value) return translate('identity.memberSaveReason')
  return etag.value ? '' : translate('identity.reloadMemberKeepDraft')
})
const closeReason = computed(() => {
  if (busy.value) return translate('identity.processingCloseReason')
  return unknown.value ? translate('identity.memberEditCloseReason') : ''
})
function close() {
  if (!closeReason.value) emit('close')
}
watch(
  unknown,
  (value) => emit('locked', value ? translate('identity.memberEditCloseReason') : ''),
  { flush: 'sync' }
)

async function save() {
  const version = etag.value
  if (!version || saveReason.value || !props.team.canManageMembers) return
  const patch: MembershipPatch =
    status.value === 'disabled'
      ? { status: 'disabled' }
      : { status: 'active', roleIds: [...roleIds.value] }
  const self = props.member.userId === session.me?.user.id
  const saved = await draft.submit(
    patch,
    () =>
      api.request<Membership>(path, {
        method: 'PATCH',
        workspaceId: teamId,
        body: patch,
        etag: version,
        schema: 'Membership',
      }),
    // 改的是自己：按新的成员身份重读会话和团队，旧授权下读到的内容先收起（本编辑区随面板一起卸载）。
    self ? () => props.team.selfChanged(teamId, translate('identity.memberSaved')) : undefined
  )
  if (!saved || self) return
  status.value = saved.data.status
  roleIds.value = [...saved.data.roleIds]
  props.team.replaceMember(saved.data)
  notice.value = translate('identity.memberSaved')
}
onMounted(async () => {
  await draft.load(true)
  await nextTick()
  heading.value?.focus()
})
onBeforeUnmount(() => emit('locked', ''))
</script>
