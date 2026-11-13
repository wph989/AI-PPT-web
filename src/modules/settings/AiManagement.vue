<template>
  <section class="design-page ai-management" aria-labelledby="ai-management-title">
    <PageHeader
      id="ai-management-title"
      title="模型与连接"
      description="连接模型服务，为创作与知识检索配置合适的能力。"
      ><template #actions
        ><label class="scope-field"
          >管理范围<select v-if="tab === 'policies' || tab === 'budgets'" disabled>
            <option>{{ tab === 'budgets' || platform ? '平台策略' : '公共策略' }}</option></select
          ><select
            v-else
            v-model="scope"
            :disabled="editing || pending || scopeBusy || listBusy"
            @change="changeScope"
          >
            <option value="personal">个人空间</option>
            <option v-for="team in session.workspaces" :key="team.id" :value="team.id">
              团队 · {{ team.name }}
            </option>
          </select></label
        ></template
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
    <div class="management-context">
      <span>{{
        tab === 'budgets'
          ? '平台策略'
          : tab === 'policies'
            ? platform
              ? '平台策略'
              : '公共策略'
            : scopeName
      }}</span
      ><ElTag size="small" :type="canManage ? 'success' : 'info'" effect="plain">{{
        canManage ? '可管理' : '只读'
      }}</ElTag>
    </div>
    <p v-if="scopeError" role="alert">{{ scopeError }}</p>
    <ElButton
      v-if="session.workspaceCursor"
      :disabled="editing || pending || session.busy"
      @click="session.moreWorkspaces"
      native-type="button"
    >
      读取更多团队
    </ElButton>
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
  </section>
</template>
<script setup lang="ts">
import { ElButton, ElTabPane, ElTabs, ElTag } from 'element-plus'

import { computed, ref, watch } from 'vue'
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
const scopeActions = computed(() =>
  scope.value === 'personal' ? (session.me?.personalActions ?? []) : teamActions.value
)
const scopeName = computed(() =>
  scope.value === 'personal'
    ? '个人空间'
    : (session.workspaces.find((team) => team.id === scope.value)?.name ?? '团队空间')
)
async function changeScope() {
  scopeError.value = ''
  teamActions.value = []
  if (scope.value === 'personal') return
  scopeBusy.value = true
  try {
    teamActions.value = (
      await api.request<Workspace>(`/workspaces/${scope.value}`, {
        workspaceId: scope.value,
        schema: 'Workspace',
      })
    ).data.actions
  } catch (value) {
    scopeError.value = value instanceof Error ? value.message : '团队授权读取失败'
  } finally {
    scopeBusy.value = false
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
  margin: 4px 0 24px;
  color: var(--ui-muted);
  font-size: 13px;
}
.ai-management :deep(.provider-toolbar) {
  padding: 18px;
  background: #fff;
  border: 1px solid var(--ui-border);
  border-radius: 8px;
}
</style>
