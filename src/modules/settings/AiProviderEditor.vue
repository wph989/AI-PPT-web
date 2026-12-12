<template>
  <AiResourceDrawer
    class="ai-provider-editor"
    title-id="provider-editor-title"
    :title="current ? current.name : providerId ? translate('读取供应商') : translate('新增供应商')"
    :close-label="translate('关闭供应商编辑')"
    :busy="busy || panelPending"
    :closable="!guarded"
    :error="error"
    :notice="notice"
    @close="close"
  >
    <div class="space-y-5">
      <Accordion v-if="current && notice" type="multiple">
        <AccordionItem value="compare" :title="translate('比较当前保存配置')">
          <p class="text-xs leading-relaxed text-muted-foreground">
            {{ translate('名称：') }}{{ current.name }}<br />
            {{ translate('地址：') }}{{ current.baseUrl }}<br />
            {{ translate('认证：')
            }}{{ current.authMode === 'api_key' ? translate('API 密钥') : translate('匿名') }}<br />
            {{ translate('范围：') }}{{ current.workspaceId ?? translate('个人空间') }}<br />
            {{ translate('凭证修订：') }}{{ current.credentialRevision }} ·
            {{ current.enabled ? translate('已启用') : translate('已停用') }}
          </p>
        </AccordionItem>
      </Accordion>

      <template v-if="!providerId || current">
        <form
          v-if="mode === 'config'"
          id="provider-editor-form"
          class="space-y-5"
          @submit.prevent="save"
        >
          <fieldset class="grid gap-4 border-0 p-0 m-0 sm:grid-cols-2" :disabled="formDisabled">
            <FormField class="grid gap-1.5" :id="nameId" :label="translate('供应商名称')">
              <Input
                :id="nameId"
                v-model="draft.name"
                size="sm"
                required
                maxlength="100"
                autocomplete="off"
                :disabled="formDisabled"
              />
            </FormField>

            <FormField class="grid gap-1.5" :id="protocolId" :label="translate('协议')">
              <Select
                :id="protocolId"
                v-model="draft.protocol"
                size="sm"
                class="w-full"
                :options="protocolOptions"
                :disabled="formDisabled || !!current"
              />
              <small class="text-xs text-muted-foreground">
                {{ translate('创建后不可修改；原生与兼容协议分别登记。') }}
              </small>
            </FormField>

            <div class="grid gap-1.5 sm:col-span-2">
              <label :for="baseUrlId" class="text-xs font-medium text-muted-foreground">
                {{ translate('API 根地址') }}
              </label>
              <Input
                :id="baseUrlId"
                v-model="draft.baseUrl"
                size="sm"
                type="url"
                required
                maxlength="2048"
                placeholder="https://api.example.com/v1"
                :disabled="formDisabled"
              />
              <small class="text-xs text-muted-foreground">
                {{ translate('适配器追加固定路径；本地 / 内网目标由部署管理员批准。') }}
              </small>
            </div>

            <FormField class="grid gap-1.5" :id="authModeId" :label="translate('认证方式')">
              <Select
                :id="authModeId"
                v-model="draft.authMode"
                size="sm"
                class="w-full"
                :options="authModeOptions"
                :disabled="formDisabled"
              />
            </FormField>

            <div class="grid content-start gap-1.5">
              <span class="text-xs font-medium text-muted-foreground">{{
                translate('可用配置')
              }}</span>
              <Checkbox v-model="draft.enabled" :disabled="formDisabled">{{
                translate('启用供应商')
              }}</Checkbox>
              <small class="text-xs text-muted-foreground">
                {{ translate('启用不代表密钥或所有模型已通过测试。') }}
              </small>
            </div>

            <div
              class="rounded-xl border border-border bg-background/70 p-3.5 text-[13px] sm:col-span-2 space-y-1"
            >
              <p class="font-medium text-foreground">
                {{ translate('当前凭证：')
                }}{{
                  current ? credentialLabels[current.credentialState] : translate('未配置密钥')
                }}
                <span v-if="current?.apiKeyHint" class="font-mono text-xs text-muted-foreground">
                  · {{ current.apiKeyHint }}
                </span>
              </p>
              <small class="block text-xs text-muted-foreground">
                {{ translate('更新时间：') }}{{ formatDateTime(current?.apiKeyUpdatedAt) }}
              </small>
            </div>

            <template v-if="draft.authMode === 'api_key'">
              <div class="grid gap-1.5 sm:col-span-2">
                <label :for="apiKeyId" class="text-xs font-medium text-muted-foreground">
                  {{ keyLabel }}
                </label>
                <Input
                  :id="apiKeyId"
                  v-model="draft.apiKey"
                  size="sm"
                  type="password"
                  show-password
                  maxlength="8192"
                  autocomplete="new-password"
                  :spellcheck="false"
                  :disabled="formDisabled || draft.clearApiKey"
                />
              </div>
              <div v-if="current" class="sm:col-span-2">
                <Checkbox v-model="draft.clearApiKey" :disabled="formDisabled || !!draft.apiKey">
                  {{ translate('清除当前密钥') }}
                </Checkbox>
              </div>
              <Alert v-if="draft.clearApiKey" tone="warning" class="my-0 sm:col-span-2">
                {{ translate('保存后新请求无法使用密钥，配置仍会保留。') }}
              </Alert>
            </template>

            <FormField
              v-if="current && current.ownerId === session.me?.user.id"
              class="grid gap-1.5 sm:col-span-2"
              :id="scopeId"
              :label="translate('共享范围')"
            >
              <Select
                :id="scopeId"
                v-model="draft.scope"
                size="sm"
                class="w-full"
                :options="scopeOptions"
                :disabled="formDisabled"
              />
            </FormField>
            <p v-else-if="current" class="text-xs text-muted-foreground sm:col-span-2">
              {{ translate('团队管理员可以维护配置；只有归属用户可以收回共享。') }}
            </p>
            <Alert
              v-if="current && draft.scope !== (current.workspaceId ?? 'personal')"
              tone="warning"
              class="my-0 sm:col-span-2"
            >
              {{ translate('保存后将改变供应商及其模型的使用范围。旧范围的使用资格会立即失效。') }}
            </Alert>
          </fieldset>
        </form>

        <template v-if="current && !current.deletedAt">
          <AiResourceTest
            v-if="mode === 'test'"
            :resource="current"
            :workspace-id="workspaceId"
            :actions="actions"
            :blocked="busy || unknown"
            @pending="panelPending = $event"
            @finished="emit('changed')"
          />
          <AiCatalogImport
            v-if="mode === 'catalog'"
            :provider="current"
            :etag="etag"
            :workspace-id="workspaceId"
            :can-manage="canManage"
            :blocked="busy || unknown"
            @pending="panelPending = $event"
            @imported="emit('changed')"
            @refreshed="replace"
          />
          <AiDeleteConfirm
            v-if="mode === 'delete' && canManage"
            :noun="translate('供应商')"
            :name="current.name"
            title-id="provider-delete-title"
            :impact="current.deletionImpact"
            :ready="!!etag"
            :disabled="locked"
            @confirm="remove"
            @cancel="close"
          >
            {{ translate('将同时停用子模型，保留历史调用。服务器会再次检查引用。') }}
          </AiDeleteConfirm>
        </template>
      </template>
    </div>

    <template
      v-if="
        ((!providerId || current) && mode === 'config') ||
        unknown ||
        (providerId && (mode === 'config' || !current || error))
      "
      #footer
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div
          v-if="(!providerId || current) && mode === 'config'"
          class="flex flex-wrap items-center gap-2"
        >
          <Button variant="outline" size="sm" type="button" :disabled="guarded" @click="close">
            {{ translate('取消') }}
          </Button>
          <Button
            v-if="canManage"
            form="provider-editor-form"
            size="sm"
            :disabled="locked || !!current?.deletedAt || (!!providerId && !etag)"
            :title="
              providerId && !etag && !locked ? translate('请先读取当前供应商，再保存') : undefined
            "
            type="submit"
          >
            {{ current ? translate('保存供应商') : translate('创建供应商') }}
          </Button>
          <span v-else class="text-xs text-muted-foreground">{{
            translate('当前仅可查看配置。')
          }}</span>
        </div>
        <Button
          v-if="unknown || (providerId && (mode === 'config' || !current || error))"
          variant="outline"
          size="sm"
          :disabled="busy || panelPending"
          type="button"
          @click="recover()"
        >
          {{ recoverLabel }}
        </Button>
      </div>
    </template>
  </AiResourceDrawer>
</template>
<script setup lang="ts">
import FormField from '@/components/ui/FormField.vue'
import { translate } from './messages'

import { computed, onBeforeUnmount, onMounted, reactive, ref, useId } from 'vue'
import type {
  AiProvider,
  AiProviderInput,
  AiProviderPatch,
  AiResourceDeleted,
} from '@aippt/protocol/types'
import Accordion from '@/components/ui/Accordion.vue'
import AccordionItem from '@/components/ui/AccordionItem.vue'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Checkbox from '@/components/ui/Checkbox.vue'
import Input from '@/components/ui/Input.vue'
import Select from '@/components/ui/Select.vue'
import { useSession } from '../identity/session'
import { api, ApiError } from '../shared/api'
import { formatDateTime } from '../shared/format'
import { useAiAccess } from './ai-access'
import { credentialLabels, protocols } from './ai-labels'
import AiCatalogImport from './AiCatalogImport.vue'
import AiDeleteConfirm from './AiDeleteConfirm.vue'
import AiResourceDrawer from './AiResourceDrawer.vue'
import AiResourceTest from './AiResourceTest.vue'
import { useResourceEditor } from './resource-editor'

const props = defineProps<{
  mode: 'config' | 'test' | 'catalog' | 'delete'
  providerId: string | null
  workspaceId: string | null
  actions: string[]
}>()
const emit = defineEmits<{ close: []; changed: [] }>()
type Command = { kind: 'create' } | { kind: 'patch'; body: AiProviderPatch } | { kind: 'delete' }

const session = useSession()
const access = useAiAccess(() => props.actions)
// 一次只打开一种模式，测试和目录导入两个子面板不会同时存在：它们的“写入中 / 待核对”共用这一个标记。
const panelPending = ref(false)
const draft = reactive({
  name: '',
  protocol: 'openai_compatible' as AiProviderInput['protocol'],
  baseUrl: '',
  authMode: 'api_key' as AiProviderInput['authMode'],
  apiKey: '',
  clearApiKey: false,
  enabled: true,
  scope: props.workspaceId ?? 'personal',
})
function assign(provider: AiProvider) {
  Object.assign(draft, {
    name: provider.name,
    protocol: provider.protocol,
    baseUrl: provider.baseUrl,
    authMode: provider.authMode,
    apiKey: '',
    clearApiKey: false,
    enabled: provider.enabled,
    scope: provider.workspaceId ?? 'personal',
  })
}
const path = () => `/ai/providers/${props.providerId}`
const within = (workspaceId: string | null | undefined) => (workspaceId ? { workspaceId } : {})
const fetchProvider = (workspaceId: string | null | undefined) =>
  api.request<AiProvider>(path(), { schema: 'AiProvider', ...within(workspaceId) })
async function readProvider(held: Command | null) {
  try {
    return await fetchProvider(props.workspaceId)
  } catch (failure) {
    // 共享范围的变更可能已经提交，旧范围读不到了：按这次发出的目标范围读同一项资源，不把 404 当成失败。
    if (
      failure instanceof ApiError &&
      failure.status === 404 &&
      held?.kind === 'patch' &&
      held.body.visibility
    )
      return fetchProvider(held.body.workspaceId)
    throw failure
  }
}
/** 资源创建完成，或已经不在打开编辑器时的范围里：清掉密钥输入，通知列表并关闭。 */
function leave() {
  draft.apiKey = ''
  emit('changed')
  emit('close')
}
const editor = useResourceEditor<AiProvider, Command>({
  get noun() {
    return translate('供应商')
  },
  read: (held) => (props.providerId ? readProvider(held) : null),
  adopt: assign,
  reread: (provider) =>
    provider.deletedAt
      ? translate('供应商已删除，历史调用仍保留。')
      : translate(
          '已读取当前配置，草稿已保留。请比较名称、地址、认证和共享范围后再保存。密钥写入结果无法从脱敏视图确认，核对后可显式重新配置。'
        ),
  loaded(provider) {
    if (provider.workspaceId !== props.workspaceId) leave()
    else if (provider.deletedAt) emit('changed')
  },
  occupied: () => panelPending.value,
  texts: {
    get unknown() {
      return translate('结果尚未确认。请先核对，保留本次请求内容。')
    },
    get conflict() {
      return translate('配置已被修改。请读取当前供应商，草稿会保留。')
    },
    get denied() {
      return translate('当前权限不允许核对，原创建结果仍未知。恢复权限后请继续核对原请求。')
    },
  },
  close: () => emit('close'),
})
const nameId = useId(),
  protocolId = useId(),
  baseUrlId = useId(),
  authModeId = useId(),
  apiKeyId = useId(),
  scopeId = useId()
const {
  current,
  etag,
  busy,
  unknown,
  error,
  notice,
  locked,
  guarded,
  recoverLabel,
  close,
  recover,
  replace,
} = editor
const canManage = computed(() =>
  current.value ? access.manages(current.value) : access.canManage.value
)
const formDisabled = computed(() => locked.value || !!current.value?.deletedAt || !canManage.value)
const protocolOptions = computed(() =>
  Object.entries(protocols).map(([value, label]) => ({
    label,
    value: value as AiProviderInput['protocol'],
  }))
)
const authModeOptions = [
  {
    get label() {
      return translate('API 密钥')
    },
    value: 'api_key' as const,
  },
  {
    get label() {
      return translate('批准的匿名服务')
    },
    value: 'none' as const,
  },
]
const shareTeams = computed(() =>
  session.workspaces.filter(
    (team) =>
      team.actions.includes('ai.manage') &&
      (!current.value?.workspaceId || team.id === current.value.workspaceId)
  )
)
const scopeOptions = computed(() => [
  {
    get label() {
      return translate('个人空间')
    },
    value: 'personal',
  },
  ...shareTeams.value.map((team) => ({
    get label() {
      return translate('团队 · {value1}', { value1: team.name })
    },
    value: team.id,
  })),
])
const keyLabel = computed(() =>
  current.value ? translate('替换 API 密钥（留空保留）') : translate('API 密钥（可稍后配置）')
)

async function save() {
  if (!canManage.value || locked.value) return
  const provider = current.value
  const common = {
    name: draft.name.trim(),
    baseUrl: draft.baseUrl.trim(),
    authMode: draft.authMode,
    enabled: draft.enabled,
    ...(draft.authMode === 'api_key' && draft.apiKey ? { apiKey: draft.apiKey } : {}),
  }
  if (!provider) {
    const body: AiProviderInput = {
      ...common,
      protocol: draft.protocol,
      visibility: props.workspaceId ? 'workspace' : 'private',
      workspaceId: props.workspaceId,
    }
    const idempotencyKey = crypto.randomUUID()
    // 创建没有单独的回执可查：结果未知时带着这同一个键和同一份正文原样重发，不重新生成键，也不重新读取密钥输入。
    await editor.write(
      { kind: 'create' },
      () =>
        api.request<AiProvider>('/ai/providers', {
          method: 'POST',
          body,
          idempotencyKey,
          schema: 'AiProvider',
          ...within(props.workspaceId),
        }),
      leave,
      true
    )
    return
  }
  const version = etag.value
  if (!version || provider.deletedAt) return
  const body: AiProviderPatch = { ...common, ...(draft.clearApiKey ? { clearApiKey: true } : {}) }
  if (draft.scope !== (provider.workspaceId ?? 'personal')) {
    body.visibility = draft.scope === 'personal' ? 'private' : 'workspace'
    body.workspaceId = draft.scope === 'personal' ? null : draft.scope
  }
  await editor.write(
    { kind: 'patch', body },
    () =>
      api.request<AiProvider>(path(), {
        method: 'PATCH',
        body,
        etag: version,
        schema: 'AiProvider',
        ...within(props.workspaceId),
      }),
    (saved) => {
      if (saved.data.workspaceId !== props.workspaceId) {
        leave()
        return
      }
      editor.replace(saved.data, saved.etag)
      assign(saved.data)
      notice.value = translate('供应商已保存。模型能力测试须单独执行。')
      emit('changed')
    }
  )
}
async function remove() {
  const version = etag.value
  if (!version || !canManage.value || !current.value) return
  await editor.write(
    { kind: 'delete' },
    () =>
      api.request<AiResourceDeleted>(path(), {
        method: 'DELETE',
        etag: version,
        schema: 'AiResourceDeleted',
        ...within(props.workspaceId),
      }),
    () => {
      emit('changed')
      emit('close')
    }
  )
}
onMounted(() => void editor.load(true))
onBeforeUnmount(() => {
  draft.apiKey = ''
})
</script>
