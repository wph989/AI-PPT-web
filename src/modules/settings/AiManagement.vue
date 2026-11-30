<template>
  <section class="design-page ai-management" aria-labelledby="ai-management-title">
    <PageHeader
      id="ai-management-title"
      title="模型与连接"
      description="连接模型服务，为创作与知识检索配置合适的能力。"
      ><template #actions
        ><label v-if="scoped" class="scope-field"
          >管理范围<select v-model="scope" :disabled="navigationLocked" @change="changeScope">
            <option value="personal">个人空间</option>
            <option v-for="team in session.workspaces" :key="team.id" :value="team.id">
              团队 · {{ team.name }}
            </option>
          </select></label
        >
        <span v-else class="scope-field">{{ policyScopeName }}</span>
        <div class="management-context">
          <span v-if="scoped" class="sr-only">{{ scopeName }}</span><ElTag
            size="small"
            :type="canManage ? 'success' : 'info'"
            effect="plain"
            >{{ accessLabel }}</ElTag
          >
        </div></template
      ></PageHeader
    >
    <nav aria-label="AI 管理模块" :aria-disabled="navigationLocked">
      <ElTabs :model-value="tab" @tab-change="changeTab"
        ><ElTabPane
          v-for="item in tabs"
          :key="item.key"
          :label="item.label"
          :name="item.key"
          :disabled="navigationLocked"
      /></ElTabs>
    </nav>

    <!-- 团队权限的核对只关系到按范围管理的四个页签；平台策略和预算不受它影响。 -->
    <template v-if="scoped">
      <p v-if="scopeError" class="error" role="alert">{{ scopeError }}</p>
      <p v-if="checkingAuthorization" role="status">正在核对当前团队权限…</p>
      <ElButton v-if="authorizationFailed || !canReadScope" @click="checkTeamAuthorization">
        重新核对权限
      </ElButton>
      <p v-if="!checkingAuthorization && !authorizationFailed && !canReadScope" role="status">
        当前团队没有 AI 配置读取权限。
      </p>
    </template>
    <LoadMoreButton
      v-if="session.workspaceCursor"
      :disabled="editing || session.busy"
      @click="session.moreWorkspaces"
    >
      读取更多团队
    </LoadMoreButton>
    <p v-if="session.error" class="error" role="alert">{{ session.error }}</p>
    <!-- 权限核对期间只隔离操作区，不卸载：草稿和待核对请求的身份都还在。 -->
    <div v-show="!authorizationBlocked" class="ai-resource-workspace" :inert="authorizationBlocked">
      <KeepAlive>
        <AiPolicySettings v-if="panel === 'policies'" />
        <AgentBudgetSettings v-else-if="panel === 'budgets'" />
        <AiProviders v-else-if="panel === 'providers'" v-bind="scopeProps" />
        <AiModels v-else-if="panel === 'models'" v-bind="scopeProps" />
        <AiFeatures v-else-if="panel === 'features'" v-bind="scopeProps" />
        <AiCallLogs v-else-if="panel === 'logs'" v-bind="scopeProps" />
      </KeepAlive>
    </div>
  </section>
</template>
<script setup lang="ts">
import { computed, onActivated, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import { ElButton, ElTabPane, ElTabs, ElTag } from 'element-plus'
import type { Workspace } from '@aippt/protocol/types'
import { useSession } from '../identity/session'
import { api } from '../shared/api'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import PageHeader from '../ui/PageHeader.vue'
import AgentBudgetSettings from './AgentBudgetSettings.vue'
import AiCallLogs from './AiCallLogs.vue'
import AiFeatures from './AiFeatures.vue'
import AiModels from './AiModels.vue'
import AiPolicySettings from './AiPolicySettings.vue'
import AiProviders from './AiProviders.vue'
import './ai-resources.css'

type Tab = 'providers' | 'models' | 'features' | 'logs' | 'policies' | 'budgets'
const props = defineProps<{ view: Tab }>()
const emit = defineEmits<{ navigate: [tab: Tab] }>()

const session = useSession()
const tab = ref<Tab>(props.view),
  scope = ref('personal'),
  // 当前页签的列表正在读取。
  listBusy = ref(false),
  // 当前页签有打开的编辑器、未保存的更改或待核对的写入。
  editing = ref(false),
  // 刚换了范围，新范围的权限还没有核对出来：期间不显示按范围管理的页签内容。
  scopeBusy = ref(false),
  scopeError = ref('')
const teamActions = ref<string[]>([])
const checkingAuthorization = ref(false),
  authorizationFailed = ref(false)

/** 供应商、模型、功能绑定和调用记录按所选范围管理；运行策略和 Agent 预算是平台级的。 */
const scoped = computed(() => tab.value !== 'policies' && tab.value !== 'budgets')
/** 页签和范围此刻不能切换。 */
const navigationLocked = computed(() => editing.value || scopeBusy.value || listBusy.value)
const platformActions = computed(() => session.me?.platformActions ?? [])
const scopeActions = computed(() =>
  scope.value === 'personal' ? (session.me?.personalActions ?? []) : teamActions.value
)
const scopeName = computed(() =>
  scope.value === 'personal'
    ? '个人空间'
    : (session.workspaces.find((team) => team.id === scope.value)?.name ?? '团队空间')
)
const policyScopeName = computed(() =>
  tab.value === 'budgets' || platformActions.value.includes('platform.ai.read')
    ? '平台策略'
    : '公共策略'
)
const canReadScope = computed(
  () =>
    !scoped.value ||
    scope.value === 'personal' ||
    teamActions.value.some((action) => action === 'ai.use' || action === 'ai.manage')
)
const authorizationBlocked = computed(
  () =>
    scoped.value &&
    (checkingAuthorization.value || authorizationFailed.value || !canReadScope.value)
)
const canManage = computed(() =>
  tab.value === 'budgets'
    ? platformActions.value.includes('platform.manage')
    : tab.value === 'policies'
      ? platformActions.value.includes('platform.ai.manage')
      : scopeActions.value.includes('ai.manage')
)
const accessLabel = computed(() =>
  scoped.value && checkingAuthorization.value
    ? '核对中'
    : scoped.value && authorizationFailed.value
      ? '待核对'
      : canManage.value
        ? '可管理'
        : '只读'
)
const tabs = computed<{ key: Tab; label: string }[]>(() => [
  { key: 'providers', label: '供应商' },
  { key: 'models', label: '模型' },
  { key: 'features', label: '功能绑定' },
  { key: 'logs', label: '调用记录' },
  { key: 'policies', label: '模型运行策略' },
  ...(platformActions.value.includes('platform.manage')
    ? [{ key: 'budgets' as const, label: 'Agent 预算' }]
    : []),
])
/** 此刻显示哪个页签的内容；各页签停用后保留在缓存里，草稿和列表位置不丢。 */
const panel = computed(() => (scoped.value && scopeBusy.value ? null : tab.value))
// 四个按范围管理的页签入参相同：所选范围、这个范围里的权限，以及“正在编辑 / 正在读取”的回报。
const setEditing = (value: boolean) => {
  editing.value = value
}
const setListBusy = (value: boolean) => {
  listBusy.value = value
}
const scopeProps = computed(() => ({
  workspaceId: scope.value === 'personal' ? null : scope.value,
  actions: scopeActions.value,
  onEditing: setEditing,
  onLoading: setListBusy,
}))

function changeTab(value: string | number) {
  if (navigationLocked.value) return
  tab.value = value as Tab
  emit('navigate', tab.value)
}
watch(
  () => props.view,
  (value) => {
    // 浏览器历史不经过 changeTab；保留编辑中的页签，避免隐藏抽屉后留下无法解除的锁。
    if (value !== tab.value && navigationLocked.value) {
      emit('navigate', tab.value)
      return
    }
    tab.value = value
  }
)

let authorizationEpoch = 0,
  active = true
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
    // 核对可能被浏览器历史或再次切换范围中断，旧响应不能覆盖之后核对到的权限。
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
async function changeScope() {
  // 作废在途的核对并清掉上一个范围的权限；团队范围走同一套核对，核对中和核对失败各有状态，不会显示成没有权限。
  authorizationEpoch++
  checkingAuthorization.value = false
  authorizationFailed.value = false
  scopeError.value = ''
  teamActions.value = []
  scopeBusy.value = scope.value !== 'personal'
  await checkTeamAuthorization()
}
function suspend() {
  active = false
  authorizationEpoch++
}
onActivated(() => {
  active = true
  // 每次回到这个页面都重新核对团队权限；个人空间不需要核对，这一步直接返回。
  void checkTeamAuthorization()
})
onDeactivated(suspend)
onBeforeUnmount(suspend)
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
</style>
