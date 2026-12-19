<template>
  <div class="flex min-h-full flex-col">
    <WorkspaceTopbar :title="topbarTitle" :breadcrumb="topbarBreadcrumb">
      <template #actions>
        <div
          v-if="!scoped && canManageBudgets"
          class="inline-flex items-center rounded-lg border border-border bg-secondary/70 p-0.5"
          role="group"
          :aria-label="translate('策略与预算切换')"
        >
          <button
            type="button"
            :aria-pressed="tab === 'policies'"
            :disabled="navigationLocked"
            :class="[
              'h-7 cursor-pointer rounded-md px-2.5 text-[12px] font-medium transition-colors disabled:opacity-50',
              tab === 'policies'
                ? 'bg-card text-foreground shadow-2xs'
                : 'text-muted-foreground hover:text-foreground',
            ]"
            @click="changeTab('policies')"
          >
            {{ translate('运行策略') }}
          </button>
          <button
            type="button"
            :aria-pressed="tab === 'budgets'"
            :disabled="navigationLocked"
            :class="[
              'h-7 cursor-pointer rounded-md px-2.5 text-[12px] font-medium transition-colors disabled:opacity-50',
              tab === 'budgets'
                ? 'bg-card text-foreground shadow-2xs'
                : 'text-muted-foreground hover:text-foreground',
            ]"
            @click="changeTab('budgets')"
          >
            {{ translate('Agent 预算') }}
          </button>
        </div>
        <Badge :tone="canManage ? 'success' : 'neutral'">{{ accessLabel }}</Badge>
      </template>
    </WorkspaceTopbar>

    <div class="flex-1 px-6 py-5 space-y-4">
      <template v-if="scoped">
        <Alert v-if="scopeError" tone="error" class="my-0">{{ scopeError }}</Alert>
        <p v-if="checkingAuthorization" class="text-[13px] text-muted-foreground" role="status">
          {{ translate('正在核对当前团队权限…') }}
        </p>
        <div v-if="authorizationFailed || !canReadScope" class="flex flex-wrap items-center gap-3">
          <Button variant="outline" size="sm" @click="checkTeamAuthorization">
            {{ translate('重新核对权限') }}
          </Button>
          <p
            v-if="!checkingAuthorization && !authorizationFailed && !canReadScope"
            class="text-[13px] text-muted-foreground"
            role="status"
          >
            {{ translate('当前团队没有 AI 配置读取权限。') }}
          </p>
        </div>
      </template>

      <Alert v-if="session.error" tone="error" class="my-0">{{ session.error }}</Alert>

      <div
        v-show="!authorizationBlocked"
        class="ai-resource-workspace space-y-4"
        :inert="authorizationBlocked"
      >
        <KeepAlive>
          <AiPolicySettings v-if="panel === 'policies'" />
          <AgentBudgetSettings v-else-if="panel === 'budgets'" />
          <AiProviders
            v-else-if="panel === 'providers' || panel === 'models'"
            :initial-selection="tab === 'models' ? 'all' : 'provider'"
            v-bind="scopeProps"
            @select-mode="changeTab"
          />
          <AiFeatures v-else-if="panel === 'features'" v-bind="scopeProps" />
          <AiCallLogs v-else-if="panel === 'logs'" v-bind="scopeProps" />
        </KeepAlive>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onActivated, onBeforeUnmount, onDeactivated, provide, ref, watch } from 'vue'
import type { Workspace } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import { useSession } from '../identity/session'
import { api } from '../shared/api'
import { useWorkspaceScope } from '../shell/workspace-scope'
import WorkspaceTopbar from '../ui/WorkspaceTopbar.vue'
import AgentBudgetSettings from './AgentBudgetSettings.vue'
import AiCallLogs from './AiCallLogs.vue'
import AiFeatures from './AiFeatures.vue'
import AiPolicySettings from './AiPolicySettings.vue'
import AiProviders from './AiProviders.vue'
import { aiWorkspaceBlockedKey } from './ai-workspace-context'
import { translate } from './messages'

type Tab = 'providers' | 'models' | 'features' | 'logs' | 'policies' | 'budgets'
const props = defineProps<{ view: Tab }>()
const emit = defineEmits<{ navigate: [tab: Tab] }>()

const session = useSession()
const { activeScope } = useWorkspaceScope()

const tab = ref<Tab>(props.view)
const listBusy = ref(false)
const editing = ref(false)
const scopeBusy = ref(false)
const scopeError = ref('')
const teamActions = ref<string[]>([])
const checkingAuthorization = ref(false)
const authorizationFailed = ref(false)

const scope = computed(() => activeScope.value || 'personal')
const scoped = computed(() => tab.value !== 'policies' && tab.value !== 'budgets')
const navigationLocked = computed(() => editing.value || scopeBusy.value || listBusy.value)
const platformActions = computed(() => session.me?.platformActions ?? [])
const canManageBudgets = computed(() => platformActions.value.includes('platform.manage'))
const scopeActions = computed(() =>
  scope.value === 'personal' ? (session.me?.personalActions ?? []) : teamActions.value
)
const scopeName = computed(() =>
  scope.value === 'personal'
    ? translate('个人空间')
    : (session.workspaces.find((team) => team.id === scope.value)?.name ?? translate('团队空间'))
)

const topbarTitle = computed(() => {
  if (tab.value === 'features') return translate('默认功能模型')
  if (tab.value === 'logs') return translate('调用记录')
  if (tab.value === 'policies' || tab.value === 'budgets') return translate('AI 策略与预算')
  return translate('模型服务商')
})

const topbarBreadcrumb = computed(() =>
  scoped.value
    ? `${translate('设置')} · ${scopeName.value}`
    : `${translate('设置')} · ${translate('平台全局')}`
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

const panel = computed(() => {
  if (scoped.value && scopeBusy.value) return null
  return tab.value
})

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

function changeTab(value: Tab) {
  if (navigationLocked.value || value === tab.value) return
  tab.value = value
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

let authorizationEpoch = 0
let active = true

async function checkTeamAuthorization() {
  const workspace = scope.value
  if (workspace === 'personal') {
    checkingAuthorization.value = false
    authorizationFailed.value = false
    scopeError.value = ''
    scopeBusy.value = false
    return
  }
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

watch(
  scope,
  (nextScope, prevScope) => {
    if (nextScope === prevScope) return
    authorizationEpoch++
    checkingAuthorization.value = false
    authorizationFailed.value = false
    scopeError.value = ''
    teamActions.value = []
    scopeBusy.value = nextScope !== 'personal'
    void checkTeamAuthorization()
  },
  { immediate: true }
)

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
