<template>
  <section class="space-y-4" aria-labelledby="ai-management-title">
    <PageHeader class="mb-3" id="ai-management-title" tag="h2" :title="translate('AI 引擎配置')">
      <template #actions>
        <div class="flex flex-wrap items-center gap-3">
          <FormField
            v-if="scoped"
            class="flex items-center gap-2"
            :id="scopeId"
            :label="translate('管理范围')"
          >
            <Select
              :id="scopeId"
              v-model="scope"
              size="sm"
              class="min-w-[180px]"
              :options="scopeOptions"
              :disabled="navigationLocked"
              @change="changeScope"
            />
          </FormField>
          <span v-else class="text-[13px] font-medium text-muted-foreground">
            {{ policyScopeName }}
          </span>
          <div class="flex items-center gap-2">
            <span v-if="scoped" class="sr-only">{{ scopeName }}</span>
            <Badge :tone="canManage ? 'success' : 'neutral'">{{ accessLabel }}</Badge>
          </div>
        </div>
      </template>
    </PageHeader>

    <nav :aria-label="translate('AI 管理模块')">
      <Tabs
        :model-value="tab"
        :items="managementTabs"
        variant="pill"
        :aria-label="translate('AI 管理模块')"
        @tab-change="changeTab"
      />
    </nav>

    <template v-if="scoped">
      <Alert v-if="scopeError" tone="error" class="my-0">{{ scopeError }}</Alert>
      <p v-if="checkingAuthorization" class="text-sm text-muted-foreground" role="status">
        {{ translate('正在核对当前团队权限…') }}
      </p>
      <div v-if="authorizationFailed || !canReadScope" class="flex flex-wrap items-center gap-3">
        <Button variant="outline" size="sm" @click="checkTeamAuthorization">{{
          translate('重新核对权限')
        }}</Button>
        <p
          v-if="!checkingAuthorization && !authorizationFailed && !canReadScope"
          class="text-sm text-muted-foreground"
          role="status"
        >
          {{ translate('当前团队没有 AI 配置读取权限。') }}
        </p>
      </div>
    </template>

    <LoadMoreButton
      v-if="session.workspaceCursor"
      :disabled="editing || session.busy"
      @click="session.moreWorkspaces"
    >
      {{ translate('读取更多团队') }}
    </LoadMoreButton>
    <Alert v-if="session.error" tone="error" class="my-0">{{ session.error }}</Alert>

    <div
      v-show="!authorizationBlocked"
      class="ai-resource-workspace space-y-4"
      :inert="authorizationBlocked"
    >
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
import FormField from '@/components/ui/FormField.vue'
import { translate } from './messages'

import {
  computed,
  onActivated,
  onBeforeUnmount,
  onDeactivated,
  provide,
  ref,
  useId,
  watch,
} from 'vue'
import type { Workspace } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Select from '@/components/ui/Select.vue'
import Tabs from '@/components/ui/Tabs.vue'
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
import { aiWorkspaceBlockedKey } from './ai-workspace-context'

type Tab = 'providers' | 'models' | 'features' | 'logs' | 'policies' | 'budgets'
const props = defineProps<{ view: Tab }>()
const emit = defineEmits<{ navigate: [tab: Tab] }>()

const session = useSession(),
  scopeId = useId()
const tab = ref<Tab>(props.view),
  scope = ref('personal'),
  listBusy = ref(false),
  editing = ref(false),
  scopeBusy = ref(false),
  scopeError = ref('')
const teamActions = ref<string[]>([])
const scopeOptions = computed(() => [
  {
    get label() {
      return translate('个人空间')
    },
    value: 'personal',
  },
  ...session.workspaces.map((team) => ({
    get label() {
      return translate('团队 · {value1}', { value1: team.name })
    },
    value: team.id,
  })),
])
const checkingAuthorization = ref(false),
  authorizationFailed = ref(false)

const scoped = computed(() => tab.value !== 'policies' && tab.value !== 'budgets')
const navigationLocked = computed(() => editing.value || scopeBusy.value || listBusy.value)
const platformActions = computed(() => session.me?.platformActions ?? [])
const scopeActions = computed(() =>
  scope.value === 'personal' ? (session.me?.personalActions ?? []) : teamActions.value
)
const scopeName = computed(() =>
  scope.value === 'personal'
    ? translate('个人空间')
    : (session.workspaces.find((team) => team.id === scope.value)?.name ?? translate('团队空间'))
)
const policyScopeName = computed(() =>
  tab.value === 'budgets' || platformActions.value.includes('platform.ai.read')
    ? translate('平台策略')
    : translate('公共策略')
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
provide(aiWorkspaceBlockedKey, authorizationBlocked)
const canManage = computed(() =>
  tab.value === 'budgets'
    ? platformActions.value.includes('platform.manage')
    : tab.value === 'policies'
      ? platformActions.value.includes('platform.ai.manage')
      : scopeActions.value.includes('ai.manage')
)
const accessLabel = computed(() =>
  scoped.value && checkingAuthorization.value
    ? translate('核对中')
    : scoped.value && authorizationFailed.value
      ? translate('待核对')
      : canManage.value
        ? translate('可管理')
        : translate('只读')
)

const managementTabs = computed(() => [
  { value: 'providers', label: translate('供应商'), disabled: navigationLocked.value },
  { value: 'models', label: translate('模型'), disabled: navigationLocked.value },
  { value: 'features', label: translate('功能绑定'), disabled: navigationLocked.value },
  { value: 'logs', label: translate('调用记录'), disabled: navigationLocked.value },
  { value: 'policies', label: translate('运行策略'), disabled: navigationLocked.value },
  ...(platformActions.value.includes('platform.manage')
    ? [{ value: 'budgets', label: translate('Agent 预算'), disabled: navigationLocked.value }]
    : []),
])

const panel = computed(() => (scoped.value && scopeBusy.value ? null : tab.value))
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
    if (current()) teamActions.value = result.data.actions
  } catch (failure) {
    if (!current()) return
    authorizationFailed.value = true
    scopeError.value =
      failure instanceof Error ? failure.message : translate('团队权限核对失败，请重试。')
  } finally {
    if (current()) {
      checkingAuthorization.value = false
      scopeBusy.value = false
    }
  }
}
async function changeScope() {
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
  void checkTeamAuthorization()
})
onDeactivated(suspend)
onBeforeUnmount(suspend)
</script>
