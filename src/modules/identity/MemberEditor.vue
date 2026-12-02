<template>
  <section
    class="mt-5 space-y-4 rounded-xl border border-border bg-secondary/35 p-5"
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
        编辑成员
      </h3>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="关闭成员编辑"
        :disabled="!!closeReason"
        :title="closeReason || undefined"
        @click="close"
      >
        <X class="size-4" aria-hidden="true" />
      </Button>
    </header>
    <p class="text-xs text-muted-foreground">
      用户 ID <span class="font-mono text-foreground">{{ member.userId }}</span>
    </p>
    <Alert v-if="error" tone="error">{{ error }}</Alert>
    <Alert v-if="notice" tone="info" role="status">{{ notice }}</Alert>
    <form class="space-y-4" @submit.prevent="save">
      <fieldset
        :disabled="busy || unknown"
        class="space-y-4 rounded-xl border border-border bg-card p-4"
      >
        <legend class="px-1 text-xs font-semibold text-foreground">成员状态与角色</legend>
        <div class="max-w-xs space-y-1.5">
          <label :for="statusId" class="block text-xs font-medium text-muted-foreground">
            成员状态
          </label>
          <Select
            :id="statusId"
            v-model="status"
            :options="statusOptions"
            :disabled="busy || unknown"
            class="w-full"
          />
        </div>
        <CheckboxGroup
          v-model="roleIds"
          :options="assignableRoleOptions"
          :disabled="busy || unknown || status === 'disabled'"
          class="flex-row flex-wrap gap-x-5 gap-y-2"
        />
      </fieldset>
      <p class="text-xs text-muted-foreground">停用会清除该团队角色；重新启用时请明确选择角色。</p>
      <div class="flex flex-wrap items-center gap-2.5">
        <Button :disabled="!!saveReason" :title="saveReason || undefined" type="submit" size="sm">
          保存成员
        </Button>
        <Button variant="outline" size="sm" :disabled="busy" @click="draft.load()">
          {{ unknown ? '核对成员结果' : '读取当前成员并保留草稿' }}
        </Button>
      </div>
    </form>
  </section>
</template>
<script setup lang="ts">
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
  { label: '已启用', value: 'active' as const },
  { label: '已停用', value: 'disabled' as const },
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
    `当前状态：${current.status === 'active' ? '已启用' : '已停用'}；当前角色：${current.roleIds.map(props.team.roleName).join('、') || '无'}。草稿已保留。`,
  texts: {
    readFailed: '成员读取失败',
    writeFailed: '成员保存失败',
    confirmed: '已核对：当前成员与发送内容一致。',
    unknown: '尚未确认成员变更，请核对当前成员。',
  },
})
const { etag, busy, unknown, error, notice } = draft

const saveReason = computed(() => {
  if (busy.value) return '正在处理，请稍候'
  if (unknown.value) return '上次变更的结果待核对，请先核对'
  return etag.value ? '' : '手里的版本已失效，请先读取当前成员'
})
const closeReason = computed(() => {
  if (busy.value) return '正在处理，完成后才能关闭'
  return unknown.value ? '成员变更的结果待核对，核对后才能关闭' : ''
})
function close() {
  if (!closeReason.value) emit('close')
}
watch(
  unknown,
  (value) => emit('locked', value ? '成员变更的结果待核对，请先在成员编辑里核对' : ''),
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
    self ? () => props.team.selfChanged(teamId, '成员已保存。') : undefined
  )
  if (!saved || self) return
  status.value = saved.data.status
  roleIds.value = [...saved.data.roleIds]
  props.team.replaceMember(saved.data)
  notice.value = '成员已保存。'
}
onMounted(async () => {
  await draft.load(true)
  await nextTick()
  heading.value?.focus()
})
onBeforeUnmount(() => emit('locked', ''))
</script>
