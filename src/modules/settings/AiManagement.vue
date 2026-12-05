<template>
  <section class="space-y-5" aria-labelledby="ai-management-title">
    <PageHeader id="ai-management-title" tag="h2" :title="translate('AI 引擎配置')">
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

    <nav
      class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3"
      :aria-label="translate('AI 管理模块')"
      :aria-disabled="navigationLocked"
    >
      <div
        class="grid flex-1 min-w-[480px] gap-2 sm:grid-cols-3"
        role="tablist"
        :aria-label="translate('AI 接入向导')"
      >
        <button
          v-for="step in wizardSteps"
          :key="step.key"
          type="button"
          role="tab"
          :aria-selected="tab === step.key"
          :title="step.hint"
          :class="[
            'flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors duration-[180ms] ease-[var(--ease-apple)] cursor-pointer disabled:cursor-not-allowed',
            tab === step.key
              ? 'border-[var(--status-brand-border)] bg-[var(--status-brand-bg)] text-[var(--status-brand-fg)] disabled:text-muted-foreground'
              : 'border-transparent bg-secondary text-foreground hover:bg-accent disabled:text-muted-foreground',
          ]"
          :disabled="navigationLocked"
          @click="changeTab(step.key)"
        >
          <span
            :class="[
              'flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums',
              tab === step.key
                ? 'bg-primary text-primary-foreground'
                : 'bg-card border border-border text-muted-foreground',
            ]"
            aria-hidden="true"
          >
            {{ step.order }}
          </span>
          <span class="min-w-0">
            <strong class="block text-[13px] font-semibold leading-tight">{{ step.label }}</strong>
            <small class="block truncate text-xs text-muted-foreground" aria-hidden="true">
              {{ step.hint }}
            </small>
          </span>
        </button>
      </div>

      <div
        class="flex flex-wrap items-center gap-0.5 rounded-[10px] bg-black/[0.05] p-[3px]"
        role="tablist"
        :aria-label="translate('高阶调控与审计')"
      >
        <button
          v-for="item in advancedTabs"
          :key="item.key"
          type="button"
          role="tab"
          :aria-selected="tab === item.key"
          :disabled="navigationLocked"
          :class="[
            'inline-flex h-[28px] items-center justify-center rounded-[8px] px-2.5 text-xs font-medium whitespace-nowrap transition-all duration-[180ms] ease-[var(--ease-apple)] cursor-pointer disabled:cursor-not-allowed disabled:text-muted-foreground',
            tab === item.key
              ? 'bg-card text-foreground shadow-[0_1px_3px_rgba(0,0,0,0.08)]'
              : 'text-muted-foreground hover:text-foreground',
          ]"
          @click="changeTab(item.key)"
        >
          {{ item.label }}
        </button>
      </div>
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

      <div
        v-if="nextWizardStep && !authorizationBlocked"
        class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-secondary px-4 py-3"
      >
        <span class="text-[13px] text-muted-foreground">{{ nextWizardStep.prompt }}</span>
        <Button size="sm" :disabled="navigationLocked" @click="changeTab(nextWizardStep.key)">
          {{ nextWizardStep.cta }}
        </Button>
      </div>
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

const wizardSteps: { key: Tab; order: string; label: string; hint: string }[] = [
  {
    key: 'providers',
    order: '1',
    get label() {
      return translate('供应商')
    },
    get hint() {
      return translate('连接接口与密钥')
    },
  },
  {
    key: 'models',
    order: '2',
    get label() {
      return translate('模型')
    },
    get hint() {
      return translate('筛选并启用可用模型')
    },
  },
  {
    key: 'features',
    order: '3',
    get label() {
      return translate('功能绑定')
    },
    get hint() {
      return translate('指定对话与生成默认能力')
    },
  },
]

const advancedTabs = computed<{ key: Tab; label: string }[]>(() => [
  {
    key: 'logs',
    get label() {
      return translate('调用记录')
    },
  },
  {
    key: 'policies',
    get label() {
      return translate('运行策略')
    },
  },
  ...(platformActions.value.includes('platform.manage')
    ? [
        {
          key: 'budgets' as const,
          get label() {
            return translate('Agent 预算')
          },
        },
      ]
    : []),
])

const nextWizardStep = computed(() => {
  if (tab.value === 'providers')
    return {
      key: 'models' as Tab,
      get prompt() {
        return translate('服务商连接就绪后，启用需要的模型：')
      },
      get cta() {
        return translate('下一步：启用模型 →')
      },
    }
  if (tab.value === 'models')
    return {
      key: 'features' as Tab,
      get prompt() {
        return translate('模型启用完毕后，为策划与生成绑定默认角色：')
      },
      get cta() {
        return translate('下一步：指定创作分工 →')
      },
    }
  return null
})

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
