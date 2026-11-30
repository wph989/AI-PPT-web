<template>
  <SurfaceCard as="form" variant="inline" class="form-surface member-add" @submit.prevent="submit">
    <h3>添加已有账号</h3>
    <p class="muted">按姓名查找已有账号，再选择该团队允许分配的角色。</p>
    <label for="member-query">查找账号</label>
    <div class="form-row">
      <input
        id="member-query"
        v-model="query"
        placeholder="至少输入 2 个字符"
        maxlength="120"
        :disabled="frozen"
        @keydown.enter.prevent="!$event.isComposing && search()"
      /><ElButton
        native-type="button"
        :disabled="!!searchReason"
        :title="searchReason || undefined"
        @click="search"
      >
        查找
      </ElButton>
    </div>
    <p v-if="candidates.error" class="error" role="alert">{{ candidates.error }}</p>
    <p v-if="searched && !candidates.items.length && !candidates.busy" role="status">
      没有符合条件的可添加账号。
    </p>
    <label for="member-id">选择已有账号</label>
    <select id="member-id" v-model="selected" required :disabled="frozen">
      <option value="" disabled>请选择账号</option>
      <option
        v-for="candidate in candidates.items"
        :key="candidate.userId"
        :value="candidate.userId"
      >
        {{ candidate.displayName }} · {{ candidate.userId }}
      </option>
    </select>
    <LoadMoreButton
      v-if="candidates.nextCursor"
      :disabled="candidates.busy"
      @click="candidates.more"
    >
      加载更多候选
    </LoadMoreButton>
    <fieldset>
      <legend>允许分配的角色</legend>
      <label v-for="role in team.assignableRoles" :key="role.id" class="checkbox"
        ><input v-model="roleIds" type="checkbox" :value="role.id" />{{ role.name }}</label
      >
    </fieldset>
    <ElButton
      :disabled="!!submitReason"
      :title="submitReason || undefined"
      native-type="submit"
      type="primary"
    >
      添加成员
    </ElButton>
  </SurfaceCard>
</template>
<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ElButton } from 'element-plus'
import type { MemberCandidate, MemberCandidateList } from '@aippt/protocol/types'
import { api, isAccessDenied } from '../shared/api'
import { useAppendList } from '../shared/cursor-list'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import SurfaceCard from '../ui/SurfaceCard.vue'
import type { IdentityPage } from './use-identity-page'
import type { TeamMembers } from './use-team-members'

/**
 * 把已有账号加入团队：按姓名查找候选账号，选中一个并勾选角色。
 * 候选只在当前团队、当前管理权限下有效；权限变化即清空。
 */
const props = defineProps<{ page: IdentityPage; team: TeamMembers; teamId: string }>()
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
    failureText: '候选账号读取失败，请重试。',
    // 已经无权查找：不留着此前读到的候选。
    dropOnFailure: isAccessDenied,
  })
)
/** 有创建结果待确认时冻结表单：重试用的是原请求，这里再改不会生效。 */
const frozen = computed(() => !!props.page.pendingCreate)
const pendingReason = computed(() =>
  props.page.pendingCreate ? '有一次创建的结果待确认，请先重试原创建请求' : ''
)
const searchReason = computed(() => {
  if (pendingReason.value) return pendingReason.value
  if (candidates.busy) return '正在查找，请稍候'
  return query.value.trim().length < 2 ? '至少输入 2 个字符' : ''
})
const submitReason = computed(() => {
  if (props.page.busy) return '正在处理，请稍候'
  if (pendingReason.value) return pendingReason.value
  return props.team.ready ? '' : '团队成员尚未读取完成'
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
