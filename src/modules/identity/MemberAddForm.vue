<template>
  <form class="space-y-4 rounded-xl bg-secondary/45 p-5" @submit.prevent="submit">
    <div>
      <h3 class="text-sm font-semibold text-foreground">添加已有账号</h3>
      <p class="mt-0.5 text-xs text-muted-foreground">
        按姓名查找已有账号，再选择该团队允许分配的角色。
      </p>
    </div>
    <div class="space-y-1.5">
      <label for="member-query" class="block text-xs font-medium text-muted-foreground"
        >查找账号</label
      >
      <div class="flex flex-wrap items-center gap-2.5">
        <div class="min-w-[200px] max-w-xs flex-1">
          <Input
            id="member-query"
            v-model="query"
            placeholder="至少输入 2 个字符"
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
          查找
        </Button>
      </div>
    </div>
    <Alert v-if="candidates.error" tone="error">{{ candidates.error }}</Alert>
    <p
      v-if="searched && !candidates.items.length && !candidates.busy"
      class="text-xs text-muted-foreground"
      role="status"
    >
      没有符合条件的可添加账号。
    </p>
    <div class="max-w-sm space-y-1.5">
      <label for="member-id" class="block text-xs font-medium text-muted-foreground"
        >选择已有账号</label
      >
      <Select
        id="member-id"
        v-model="selected"
        :options="candidateOptions"
        placeholder="请选择账号"
        :disabled="frozen"
        class="w-full"
      />
    </div>
    <LoadMoreButton
      v-if="candidates.nextCursor"
      :disabled="candidates.busy"
      @click="candidates.more"
    >
      加载更多候选
    </LoadMoreButton>
    <fieldset class="space-y-2.5 rounded-xl border border-border bg-card p-4">
      <legend class="px-1 text-xs font-semibold text-foreground">允许分配的角色</legend>
      <CheckboxGroup
        v-model="roleIds"
        :options="assignableRoleOptions"
        :disabled="frozen"
        class="flex-row flex-wrap gap-x-5 gap-y-2"
      />
    </fieldset>
    <Button size="sm" :disabled="!!submitReason" :title="submitReason || undefined" type="submit">
      添加成员
    </Button>
  </form>
</template>
<script setup lang="ts">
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
    failureText: '候选账号读取失败，请重试。',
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
  if (!('isComposing' in event) || !event.isComposing) void search()
}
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
