<template>
  <section
    class="member-edit management-editor"
    aria-labelledby="member-edit-title"
    @keydown.esc.stop="close"
  >
    <header>
      <h3 id="member-edit-title" ref="heading" tabindex="-1">编辑成员</h3>
      <ElButton
        aria-label="关闭成员编辑"
        :disabled="!!closeReason"
        :title="closeReason || undefined"
        native-type="button"
        @click="close"
      >
        <AppIcon name="close" />
      </ElButton>
    </header>
    <p class="editor-resource">
      用户 ID <span>{{ member.userId }}</span>
    </p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="notice" class="design-notice" role="status">{{ notice }}</p>
    <form @submit.prevent="save">
      <fieldset :disabled="busy || unknown">
        <legend>成员状态与角色</legend>
        <label
          >成员状态<select v-model="status">
            <option value="active">已启用</option>
            <option value="disabled">已停用</option>
          </select></label
        >
        <label v-for="role in team.assignableRoles" :key="role.id" class="checkbox"
          ><input
            v-model="roleIds"
            type="checkbox"
            :value="role.id"
            :disabled="status === 'disabled'"
          />{{ role.name }}</label
        >
      </fieldset>
      <p class="muted">停用会清除该团队角色；重新启用时请明确选择角色。</p>
      <div class="editor-actions">
        <ElButton
          :disabled="!!saveReason"
          :title="saveReason || undefined"
          native-type="submit"
          type="primary"
        >
          保存成员
        </ElButton>
        <ElButton :disabled="busy" native-type="button" @click="draft.load()">
          {{ unknown ? '核对成员结果' : '读取当前成员并保留草稿' }}
        </ElButton>
      </div>
    </form>
  </section>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ElButton } from 'element-plus'
import type { Membership, MembershipPatch } from '@aippt/protocol/types'
import { api } from '../shared/api'
import AppIcon from '../ui/AppIcon.vue'
import { useSession } from './session'
import type { IdentityPage } from './use-identity-page'
import type { TeamMembers } from './use-team-members'
import { sameIds, useVersionedDraft } from '../shared/versioned-draft'

/**
 * 在成员表下方原位编辑一位成员的状态和团队角色。与页面共用一把操作锁。
 * 每次打开都是新的实例：草稿取自打开时读到的当前成员，关闭即丢弃。
 */
const props = defineProps<{ page: IdentityPage; team: TeamMembers; member: Membership }>()
const emit = defineEmits<{
  close: []
  /** 不能换团队的原因；空串表示可以换。 */
  locked: [reason: string]
}>()
const session = useSession()
const heading = ref<HTMLElement>()
const status = ref(props.member.status),
  roleIds = ref([...props.member.roleIds])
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
