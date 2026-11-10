<template>
  <section class="design-page ai-management" aria-labelledby="ai-management-title">
    <header class="design-heading">
      <div>
        <h1 id="ai-management-title">让每个功能，用对模型。</h1>
        <p class="muted">连接供应商，安排模型顺序，追踪每次请求。</p>
      </div>
      <label class="scope-field"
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
      >
    </header>
    <div class="design-notice access-bar">
      <span
        >{{
          tab === 'budgets'
            ? '平台策略'
            : tab === 'policies'
              ? platform
                ? '平台策略'
                : '公共策略'
              : scopeName
        }}
        · {{ canManage ? '可管理已开放配置' : '当前为只读权限' }}</span
      ><span>资源仍按当前授权隔离</span>
    </div>
    <nav class="line-tabs" aria-label="AI 管理模块">
      <button
        v-for="item in tabs"
        :key="item.key"
        :disabled="editing || pending || scopeBusy || listBusy"
        @click="tab = item.key"
        :aria-current="tab === item.key ? 'page' : undefined"
      >
        {{ item.label }}
      </button>
    </nav>
    <p v-if="scopeError" role="alert">{{ scopeError }}</p>
    <button
      v-if="session.workspaceCursor"
      :disabled="editing || pending || session.busy"
      @click="session.moreWorkspaces"
    >
      读取更多团队
    </button>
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
import { computed, ref, watch } from 'vue'
import { useSession } from '../identity/session'
import { api } from '../shared/api'
import type { Workspace } from '@aippt/protocol/types'
import AiPolicySettings from './AiPolicySettings.vue'
import AiProviders from './AiProviders.vue'
import AiModels from './AiModels.vue'
import AiFeatures from './AiFeatures.vue'
import AiCallLogs from './AiCallLogs.vue'
import AgentBudgetSettings from './AgentBudgetSettings.vue'
const props = defineProps<{ view: 'providers' | 'policies' }>()
type Tab = 'providers' | 'models' | 'features' | 'logs' | 'policies' | 'budgets'
const tab = ref<Tab>(props.view)
watch(
  () => props.view,
  (value) => {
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
  gap: 7px;
  width: 220px;
}
.access-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  margin: 0 0 16px;
  padding: 10px 0;
  border: 0;
  background: transparent;
  font-size: 14px;
}
.ai-management > .line-tabs {
  gap: 26px;
  margin: 0 0 24px;
  flex-wrap: wrap;
}
.ai-management > .line-tabs button {
  display: inline-flex;
  align-items: center;
  min-height: 46px;
  padding: 12px 2px 14px;
  color: var(--ui-muted);
  font-size: 15px;
  white-space: nowrap;
}
.ai-management > .line-tabs button[aria-current='page'] {
  color: #3157d5;
  border-bottom-color: #3157d5;
  font-weight: 600;
}
.ai-management > .line-tabs button:focus-visible {
  outline: 2px solid #3157d5;
  outline-offset: 3px;
}
.ai-management > .design-heading h1 {
  letter-spacing: -0.02em;
}
.ai-search {
  display: grid;
  gap: 7px;
  width: min(420px, 100%);
  margin-bottom: 16px;
}
.ai-table-panel {
  border: 1px solid #dbe3f1;
  background: white;
  border-radius: 10px;
  overflow: hidden;
}
.ai-search input {
  margin-bottom: 0;
  height: 41px;
}
.ai-table-panel .design-empty {
  padding: 60px 24px;
}
</style>
