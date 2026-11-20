<template>
  <section class="design-page ai-management" aria-labelledby="ai-management-title">
    <PageHeader
      id="ai-management-title"
      title="模型与连接"
      description="连接模型服务，为创作与知识检索配置合适的能力。"
      ><template #actions
        ><span v-if="tab === 'policies' || tab === 'budgets'" class="scope-field">
          {{ tab === 'budgets' || platform ? '平台策略' : '公共策略' }}
        </span>
        <label v-else class="scope-field"
          >管理范围<select
            v-model="scope"
            :disabled="editing || pending || scopeBusy || listBusy"
            @change="changeScope"
          >
            <option value="personal">个人空间</option>
            <option v-for="team in session.workspaces" :key="team.id" :value="team.id">
              团队 · {{ team.name }}
            </option>
          </select></label
        >
        <div class="management-context">
          <span class="sr-only">{{
            tab === 'budgets'
              ? '平台策略'
              : tab === 'policies'
                ? platform
                  ? '平台策略'
                  : '公共策略'
                : scopeName
          }}</span
          ><ElTag size="small" :type="canManage ? 'success' : 'info'" effect="plain">{{
            checkingAuthorization
              ? '核对中'
              : authorizationFailed
                ? '待核对'
                : canManage
                  ? '可管理'
                  : '只读'
          }}</ElTag>
        </div></template
      ></PageHeader
    >
    <nav aria-label="AI 管理模块" :aria-disabled="editing || pending || scopeBusy || listBusy">
      <ElTabs :model-value="tab" @tab-change="changeTab"
        ><ElTabPane
          v-for="item in tabs"
          :key="item.key"
          :label="item.label"
          :name="item.key"
          :disabled="editing || pending || scopeBusy || listBusy"
      /></ElTabs>
    </nav>

    <p v-if="scopeError" role="alert">{{ scopeError }}</p>
    <p v-if="checkingAuthorization" role="status">正在核对当前团队权限…</p>
    <ElButton v-if="authorizationFailed || !canReadScope" @click="checkTeamAuthorization"
      >重新核对权限</ElButton
    >
    <p v-if="!checkingAuthorization && !authorizationFailed && !canReadScope" role="status">
      当前团队没有 AI 配置读取权限。
    </p>
    <LoadMoreButton
      v-if="session.workspaceCursor"
      :disabled="editing || pending || session.busy"
      @click="session.moreWorkspaces"
      native-type="button"
    >
      读取更多团队
    </LoadMoreButton>
    <!-- 隔离旧操作区而不卸载，避免权限核对失败丢失草稿和原请求身份。 -->
    <div class="ai-resource-workspace" v-show="!authorizationBlocked" :inert="authorizationBlocked">
      <KeepAlive><AiPolicySettings v-if="tab === 'policies'" /></KeepAlive>
      <KeepAlive><AgentBudgetSettings v-if="tab === 'budgets'" /></KeepAlive>
      <KeepAlive
        ><AiProviders
          v-if="tab === 'providers' && !scopeBusy"
          :workspace-id="scope === 'personal' ? null : scope"
          :actions="scopeActions"
          @editing="editing = $event"
          @pending="pending = $event"
          @loading="listBusy = $event"
      /></KeepAlive>
      <KeepAlive
        ><AiModels
          v-if="tab === 'models' && !scopeBusy"
          :workspace-id="scope === 'personal' ? null : scope"
          :actions="scopeActions"
          @editing="editing = $event"
          @pending="pending = $event"
          @loading="listBusy = $event"
      /></KeepAlive>
      <KeepAlive
        ><AiFeatures
          v-if="tab === 'features' && !scopeBusy"
          :workspace-id="scope === 'personal' ? null : scope"
          :actions="scopeActions"
          @editing="editing = $event"
          @pending="pending = $event"
          @loading="listBusy = $event"
      /></KeepAlive>
      <KeepAlive
        ><AiCallLogs
          v-if="tab === 'logs' && !scopeBusy"
          :workspace-id="scope === 'personal' ? null : scope"
          :actions="scopeActions"
          @editing="editing = $event"
          @loading="listBusy = $event"
      /></KeepAlive>
    </div>
  </section>
</template>
<script setup lang="ts">
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import { ElButton, ElTabPane, ElTabs, ElTag } from 'element-plus'

import { computed, onActivated, onDeactivated, onBeforeUnmount, ref, watch } from 'vue'
import PageHeader from '../ui/PageHeader.vue'
import { useSession } from '../identity/session'
import { api } from '../shared/api'
import type { Workspace } from '@aippt/protocol/types'
import AiPolicySettings from './AiPolicySettings.vue'
import AiProviders from './AiProviders.vue'
import AiModels from './AiModels.vue'
import AiFeatures from './AiFeatures.vue'
import AiCallLogs from './AiCallLogs.vue'
import AgentBudgetSettings from './AgentBudgetSettings.vue'
const props = defineProps<{ view: Tab }>()
const emit = defineEmits<{ navigate: [tab: Tab] }>()
function changeTab(value: string | number) {
  if (editing.value || pending.value || scopeBusy.value || listBusy.value) return
  tab.value = value as Tab
  emit('navigate', tab.value)
}
type Tab = 'providers' | 'models' | 'features' | 'logs' | 'policies' | 'budgets'
const tab = ref<Tab>(props.view)
watch(
  () => props.view,
  (value) => {
    // 浏览器历史不经过 changeTab；保留编辑中的页签，避免隐藏抽屉后留下无法解除的锁。
    if (
      value !== tab.value &&
      (editing.value || pending.value || scopeBusy.value || listBusy.value)
    ) {
      emit('navigate', tab.value)
      return
    }
    tab.value = value
  }
)
const session = useSession()
const scope = ref('personal'),
  listBusy = ref(false),
  editing = ref(false),
  pending = ref(false),
  scopeBusy = ref(false),
  scopeError = ref('')
const teamActions = ref<string[]>([])
const checkingAuthorization = ref(false),
  authorizationFailed = ref(false)
const canReadScope = computed(
  () =>
    tab.value === 'policies' ||
    tab.value === 'budgets' ||
    scope.value === 'personal' ||
    teamActions.value.some((action) => action === 'ai.use' || action === 'ai.manage')
)
const authorizationBlocked = computed(
  () => checkingAuthorization.value || authorizationFailed.value || !canReadScope.value
)
let authorizationEpoch = 0,
  active = true,
  firstActivation = true

async function checkTeamAuthorization() {
  const workspace = scope.value
  if (workspace === 'personal') return
  const epoch = ++authorizationEpoch
  const current = () => active && epoch === authorizationEpoch && scope.value === workspace
  checkingAuthorization.value = true
  authorizationFailed.value = false
  scopeError.value = ''
  try {
    const result = await api.request<Workspace>(`/workspaces/${workspace}`, {
      workspaceId: workspace,
      schema: 'Workspace',
    })
    if (current()) teamActions.value = result.data.actions
  } catch (failure) {
    if (!current()) return
    authorizationFailed.value = true
    scopeError.value = failure instanceof Error ? failure.message : '团队权限核对失败，请重试。'
  } finally {
    if (current()) {
      checkingAuthorization.value = false
      scopeBusy.value = false
    }
  }
}
onActivated(() => {
  active = true
  if (firstActivation) firstActivation = false
  else void checkTeamAuthorization()
})
onDeactivated(() => {
  active = false
  authorizationEpoch++
})
onBeforeUnmount(() => {
  active = false
  authorizationEpoch++
})
const scopeActions = computed(() =>
  scope.value === 'personal' ? (session.me?.personalActions ?? []) : teamActions.value
)
const scopeName = computed(() =>
  scope.value === 'personal'
    ? '个人空间'
    : (session.workspaces.find((team) => team.id === scope.value)?.name ?? '团队空间')
)
async function changeScope() {
  const epoch = ++authorizationEpoch,
    workspace = scope.value
  const current = () => active && epoch === authorizationEpoch && scope.value === workspace
  checkingAuthorization.value = false
  authorizationFailed.value = false
  scopeError.value = ''
  teamActions.value = []
  if (workspace === 'personal') {
    scopeBusy.value = false
    return
  }
  scopeBusy.value = true
  try {
    const result = (
      await api.request<Workspace>(`/workspaces/${workspace}`, {
        workspaceId: workspace,
        schema: 'Workspace',
      })
    ).data
    // 初次切范围也可能被浏览器历史中断，旧响应不能覆盖返回后核对的新权限。
    if (current()) teamActions.value = result.actions
  } catch (value) {
    if (current()) scopeError.value = value instanceof Error ? value.message : '团队授权读取失败'
  } finally {
    if (current()) scopeBusy.value = false
  }
}
const platform = computed(() => session.me?.platformActions.includes('platform.ai.read'))
const canManage = computed(() =>
  tab.value === 'budgets'
    ? session.me?.platformActions.includes('platform.manage')
    : tab.value === 'policies'
      ? session.me?.platformActions.includes('platform.ai.manage')
      : scopeActions.value.includes('ai.manage')
)
const tabs = computed<{ key: Tab; label: string }[]>(() => [
  { key: 'providers', label: '供应商' },
  { key: 'models', label: '模型' },
  { key: 'features', label: '功能绑定' },
  { key: 'logs', label: '调用记录' },
  { key: 'policies', label: '模型运行策略' },
  ...(session.me?.platformActions.includes('platform.manage')
    ? [{ key: 'budgets' as const, label: 'Agent 预算' }]
    : []),
])
</script>
<style scoped>
.scope-field {
  display: grid;
  gap: 6px;
  width: 220px;
}
.management-context {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0;
  color: var(--ui-muted);
  font-size: 13px;
}
.ai-management :deep(.provider-toolbar) {
  padding: 0;
  border: 0;
}
</style>
