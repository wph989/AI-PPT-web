<template>
  <AiResourceDrawer
    class="ai-model-editor"
    title-id="model-editor-title"
    :title="current?.displayName ?? (modelId ? translate('读取模型') : translate('新增模型'))"
    :close-label="translate('关闭模型编辑')"
    :busy="busy || testPending"
    :closable="!guarded"
    :error="error"
    :notice="notice"
    @close="close"
  >
    <div class="space-y-4">
      <div v-if="current" class="flex flex-wrap items-center gap-2">
        <Badge :tone="availabilityTones[current.availability]">
          {{ availabilityLabels[current.availability] }}
        </Badge>
        <Badge tone="neutral">
          {{ current.workspaceId ? translate('团队共享') : translate('个人空间') }}
        </Badge>
      </div>

      <Accordion v-if="current && notice" type="multiple">
        <AccordionItem value="compare" :title="translate('比较当前保存配置')">
          <dl class="grid gap-3 text-xs sm:grid-cols-2">
            <div class="space-y-0.5">
              <dt class="text-muted-foreground">{{ translate('展示名称') }}</dt>
              <dd class="text-foreground m-0">{{ current.displayName }}</dd>
            </div>
            <div class="space-y-0.5">
              <dt class="text-muted-foreground">{{ translate('种类 / 模式') }}</dt>
              <dd class="text-foreground m-0">
                {{ kindLabels[current.kind] }} · {{ current.apiMode }}
              </dd>
            </div>
            <div class="space-y-0.5">
              <dt class="text-muted-foreground">{{ translate('超时 / 额外重试') }}</dt>
              <dd class="text-foreground m-0 tabular-nums">
                {{ current.timeoutSeconds }} {{ translate('秒 /') }} {{ current.extraRetries }}
                {{ translate('次') }}
              </dd>
            </div>
            <div class="space-y-0.5">
              <dt class="text-muted-foreground">{{ translate('可用状态') }}</dt>
              <dd class="text-foreground m-0">{{ availabilityLabels[current.availability] }}</dd>
            </div>
            <div class="space-y-0.5 sm:col-span-2">
              <dt class="text-muted-foreground">{{ translate('允许能力') }}</dt>
              <dd class="text-foreground m-0">
                {{ current.capabilities.map((key) => capabilityLabels[key]).join('、') }}
              </dd>
            </div>
            <div class="space-y-0.5 sm:col-span-2">
              <dt class="text-muted-foreground">{{ translate('扩展参数') }}</dt>
              <dd class="font-mono text-xs break-all whitespace-pre-wrap text-foreground m-0">
                {{ JSON.stringify(current.parameters) }}
              </dd>
            </div>
          </dl>
        </AccordionItem>
      </Accordion>

      <template v-if="!modelId || current">
        <form
          v-if="mode === 'config'"
          id="model-editor-form"
          class="space-y-5"
          @submit.prevent="save"
        >
          <fieldset class="grid gap-4 border-0 p-0 m-0 sm:grid-cols-2" :disabled="formDisabled">
            <FormField
              class="grid gap-1.5 sm:col-span-2"
              :id="providerFieldId"
              :label="translate('供应商')"
            >
              <Select
                :id="providerFieldId"
                v-model="draft.providerId"
                size="sm"
                class="w-full"
                :options="providerOptions"
                :placeholder="translate('选择当前范围可管理的供应商')"
                :disabled="formDisabled || !!current"
              />
            </FormField>

            <template v-if="!current">
              <div
                v-if="providerError || !providers.length"
                class="sm:col-span-2 flex flex-wrap items-center gap-2"
              >
                <Alert v-if="providerError" tone="error" class="my-0 flex-1">
                  {{ providerError }}
                </Alert>
                <Button
                  v-if="providerError"
                  variant="outline"
                  size="sm"
                  type="button"
                  :disabled="providerBusy"
                  @click="reloadProviders()"
                >
                  {{ translate('重试读取') }}
                </Button>
                <p v-else-if="!providers.length" class="text-xs text-muted-foreground">
                  {{
                    providerBusy
                      ? translate('正在读取服务商…')
                      : translate('暂无可管理服务商，请先新增服务商连接。')
                  }}
                </p>
              </div>
            </template>

            <FormField class="grid gap-1.5" :id="modelKeyId" :label="translate('模型标识')">
              <Input
                :id="modelKeyId"
                v-model="draft.modelKey"
                size="sm"
                required
                maxlength="200"
                :disabled="formDisabled || !!current"
                :placeholder="translate('供应商实际模型 ID')"
              />
            </FormField>

            <FormField class="grid gap-1.5" :id="displayNameId" :label="translate('展示名称')">
              <Input
                :id="displayNameId"
                v-model="draft.displayName"
                size="sm"
                required
                maxlength="100"
                :disabled="formDisabled"
              />
            </FormField>

            <FormField class="grid gap-1.5" :id="kindId" :label="translate('模型种类')">
              <Select
                :id="kindId"
                v-model="draft.kind"
                size="sm"
                class="w-full"
                :options="kindOptions"
                :disabled="formDisabled"
                @change="changeKind"
              />
            </FormField>

            <FormField class="grid gap-1.5" :id="apiModeId" :label="translate('API 模式')">
              <Select
                :id="apiModeId"
                v-model="draft.apiMode"
                size="sm"
                class="w-full"
                :options="modeOptions"
                :disabled="formDisabled"
              />
            </FormField>

            <fieldset
              class="space-y-2.5 rounded-xl border border-border bg-background/70 p-3.5 sm:col-span-2 m-0"
            >
              <legend class="px-1 text-xs font-medium text-foreground">
                {{ translate('管理员确认的允许能力') }}
              </legend>
              <CheckboxGroup
                :model-value="draft.capabilities"
                :options="capabilityOptions"
                :aria-label="translate('允许能力')"
                :disabled="formDisabled"
                class="flex-row flex-wrap gap-x-4 gap-y-2"
                @update:model-value="draft.capabilities = $event as AiModel['capabilities']"
              />
            </fieldset>

            <FormField class="grid gap-1.5" :id="timeoutId" :label="translate('单次超时（秒）')">
              <Input
                :id="timeoutId"
                :model-value="draft.timeoutSeconds ?? ''"
                size="sm"
                type="number"
                min="1"
                max="600"
                required
                :disabled="formDisabled"
                @update:model-value="updateRequiredNumber('timeoutSeconds', $event)"
              />
            </FormField>

            <FormField class="grid gap-1.5" :id="retriesId" :label="translate('额外重试次数')">
              <Input
                :id="retriesId"
                :model-value="draft.extraRetries ?? ''"
                size="sm"
                type="number"
                min="0"
                max="10"
                required
                :disabled="formDisabled"
                @update:model-value="updateRequiredNumber('extraRetries', $event)"
              />
            </FormField>

            <FormField
              class="grid gap-1.5"
              :id="temperatureId"
              :label="translate('温度（留空使用供应商默认）')"
            >
              <Input
                :id="temperatureId"
                :model-value="draft.temperature ?? ''"
                size="sm"
                type="number"
                step="0.1"
                min="0"
                max="2"
                :disabled="formDisabled"
                @update:model-value="updateOptionalNumber('temperature', $event)"
              />
            </FormField>

            <FormField
              class="grid gap-1.5"
              :id="maxTokensId"
              :label="translate('输出 Token 上限（留空不指定）')"
            >
              <Input
                :id="maxTokensId"
                :model-value="draft.maxTokens ?? ''"
                size="sm"
                type="number"
                min="1"
                max="1048576"
                :disabled="formDisabled"
                @update:model-value="updateOptionalNumber('maxTokens', $event)"
              />
            </FormField>

            <FormField
              class="grid gap-1.5 sm:col-span-2"
              :id="contextWindowId"
              :label="translate('上下文容量（未知请留空）')"
            >
              <Input
                :id="contextWindowId"
                :model-value="draft.contextWindowTokens ?? ''"
                size="sm"
                type="number"
                min="1"
                max="9007199254740991"
                :disabled="formDisabled"
                @update:model-value="updateOptionalNumber('contextWindowTokens', $event)"
              />
            </FormField>

            <FormField
              class="grid gap-1.5 sm:col-span-2"
              :id="parametersId"
              :label="translate('扩展参数（JSON）')"
            >
              <Textarea
                :id="parametersId"
                v-model="draft.parameters"
                :rows="3"
                class="font-mono text-xs"
                spellcheck="false"
                aria-describedby="model-parameter-help"
                :disabled="formDisabled"
              />
            </FormField>

            <p id="model-parameter-help" class="text-xs text-muted-foreground sm:col-span-2">
              {{
                translate('支持 topP、dimensions、imageSize、quality、outputFormat 等协议允许项。')
              }}
            </p>

            <p v-if="current?.embeddingSpaceId" class="text-xs text-muted-foreground sm:col-span-2">
              {{ translate('向量空间：') }}{{ current.embeddingSpaceId }}
            </p>

            <div class="sm:col-span-2">
              <Checkbox v-model="draft.enabled" :disabled="formDisabled">{{
                translate('启用模型')
              }}</Checkbox>
            </div>
          </fieldset>
        </form>

        <template v-if="current && !current.deletedAt">
          <AiResourceTest
            v-if="mode === 'test' || mode === 'config'"
            :resource="current"
            :model="current"
            :workspace-id="workspaceId"
            :actions="actions"
            :blocked="busy || unknown"
            @pending="testPending = $event"
            @finished="emit('changed')"
          />
          <AiDeleteConfirm
            v-if="mode === 'delete' && canManage"
            :noun="translate('模型')"
            :name="current.displayName"
            title-id="model-delete-title"
            :impact="current.deletionImpact"
            :ready="!!etag"
            :disabled="locked"
            @confirm="remove"
            @cancel="close"
          >
            {{ translate('保留历史调用；功能绑定及索引引用会阻止删除。') }}
          </AiDeleteConfirm>
        </template>
      </template>
    </div>

    <template v-if="((!modelId || current) && mode === 'config') || modelId || unknown" #footer>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div
          v-if="(!modelId || current) && mode === 'config'"
          class="flex flex-wrap items-center gap-2"
        >
          <Button variant="outline" size="sm" type="button" :disabled="guarded" @click="close">
            {{ translate('取消') }}
          </Button>
          <Button
            v-if="canManage"
            form="model-editor-form"
            size="sm"
            :disabled="
              locked ||
              !!current?.deletedAt ||
              (!!modelId && !etag) ||
              (!modelId && (!draft.providerId || providerBusy))
            "
            :title="modelId && !etag && !locked ? translate('请先读取当前模型，再保存') : undefined"
            type="submit"
          >
            {{ current ? translate('保存模型') : translate('创建模型') }}
          </Button>
          <span v-else class="text-xs text-muted-foreground">{{
            translate('当前仅可查看配置。')
          }}</span>
        </div>
        <Button
          v-if="modelId || unknown"
          variant="outline"
          size="sm"
          :disabled="busy || testPending"
          type="button"
          @click="editor.recover"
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

import { computed, onMounted, reactive, ref, useId } from 'vue'
import type {
  AiModel,
  AiModelInput,
  AiModelParameters,
  AiModelPatch,
  AiProvider,
  AiProviderList,
  AiResourceDeleted,
} from '@aippt/protocol/types'
import Accordion from '@/components/ui/Accordion.vue'
import AccordionItem from '@/components/ui/AccordionItem.vue'
import Alert from '@/components/ui/Alert.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Checkbox from '@/components/ui/Checkbox.vue'
import CheckboxGroup from '@/components/ui/CheckboxGroup.vue'
import Input from '@/components/ui/Input.vue'
import Select from '@/components/ui/Select.vue'
import Textarea from '@/components/ui/Textarea.vue'
import { api } from '../shared/api'
import { useAppendList } from '../shared/cursor-list'
import { useAiAccess } from './ai-access'
import {
  activeKindLabels,
  availabilityLabels,
  availabilityTones,
  capabilityLabels,
  kindLabels,
} from './ai-labels'
import { kindDefaults, manualModes } from './ai-model-kinds'
import AiDeleteConfirm from './AiDeleteConfirm.vue'
import AiResourceDrawer from './AiResourceDrawer.vue'
import AiResourceTest from './AiResourceTest.vue'
import { useResourceEditor } from './resource-editor'

const props = defineProps<{
  mode: 'config' | 'test' | 'delete'
  modelId: string | null
  defaultProviderId?: string | null
  workspaceId: string | null
  actions: string[]
}>()
const emit = defineEmits<{ close: []; changed: [] }>()
type Command = { kind: 'create' } | { kind: 'patch' } | { kind: 'delete' }
/** 数字输入框留空时是空串：表示不指定，提交为 null。 */
type Optional = number | ''

const access = useAiAccess(() => props.actions)
const testPending = ref(false)
const draft = reactive({
  providerId: props.defaultProviderId ?? '',
  modelKey: '',
  displayName: '',
  kind: 'language' as AiModel['kind'],
  ...kindDefaults('language'),
  timeoutSeconds: 90,
  extraRetries: 1,
  temperature: '' as Optional,
  maxTokens: '' as Optional,
  contextWindowTokens: '' as Optional,
  parameters: '{}',
  enabled: true,
})
function assign(model: AiModel) {
  Object.assign(draft, {
    providerId: model.providerId,
    modelKey: model.modelKey,
    displayName: model.displayName,
    kind: model.kind,
    apiMode: model.apiMode,
    capabilities: [...model.capabilities],
    timeoutSeconds: model.timeoutSeconds,
    extraRetries: model.extraRetries,
    temperature: model.temperature ?? '',
    maxTokens: model.maxTokens ?? '',
    contextWindowTokens: model.contextWindowTokens ?? '',
    parameters: JSON.stringify(model.parameters, null, 2),
    enabled: model.enabled,
  })
}
// 换种类后，上一个种类的模式、能力和参数都不再适用。
function changeKind() {
  Object.assign(draft, kindDefaults(draft.kind), {
    temperature: '',
    maxTokens: '',
    parameters: '{}',
  })
}
const path = () => `/ai/models/${props.modelId}`
const scope = () => (props.workspaceId ? { workspaceId: props.workspaceId } : {})

const editor = useResourceEditor<AiModel, Command>({
  get noun() {
    return translate('模型')
  },
  read: () =>
    props.modelId ? api.request<AiModel>(path(), { schema: 'AiModel', ...scope() }) : null,
  adopt: assign,
  reread: (model) =>
    model.deletedAt
      ? translate('模型已删除，历史调用仍保留。')
      : translate('已读取当前配置，草稿已保留。请比较当前保存配置后再保存。'),
  loaded(model) {
    if (model.deletedAt) emit('changed')
  },
  occupied: () => testPending.value,
  texts: {
    get unknown() {
      return translate('结果尚未确认。请先核对，保留本次请求内容。')
    },
    get conflict() {
      return translate('配置已被修改。请读取当前模型，草稿会保留。')
    },
    get denied() {
      return translate('当前权限不允许核对，原创建结果仍未知。恢复权限后继续核对原请求。')
    },
  },
  close: () => emit('close'),
})
const providerFieldId = useId(),
  modelKeyId = useId(),
  displayNameId = useId(),
  kindId = useId(),
  apiModeId = useId(),
  timeoutId = useId(),
  retriesId = useId(),
  temperatureId = useId(),
  maxTokensId = useId(),
  contextWindowId = useId(),
  parametersId = useId()
const { current, etag, busy, unknown, error, notice, locked, guarded, recoverLabel, close } = editor
const canManage = computed(() =>
  current.value ? access.manages(current.value) : access.canManage.value
)
const formDisabled = computed(() => locked.value || !!current.value?.deletedAt || !canManage.value)
const legacyImage = computed(() => current.value?.kind === 'image_generation')
const selectableKinds = computed(() => (legacyImage.value ? kindLabels : activeKindLabels))
const modes = computed(() => manualModes(legacyImage.value))
const kindOptions = computed(() =>
  Object.entries(selectableKinds.value).map(([value, label]) => ({
    label,
    value: value as AiModelInput['kind'],
  }))
)
const modeOptions = computed(() =>
  modes.value.map((item) => ({ label: item, value: item as AiModelInput['apiMode'] }))
)
const capabilityOptions = computed(() =>
  Object.entries(capabilityLabels).map(([value, label]) => ({
    label,
    value,
  }))
)
const providerOptions = computed(() => [
  ...(current.value
    ? [
        {
          label: `${current.value.providerName} · ${current.value.protocol}`,
          value: current.value.providerId,
        },
      ]
    : []),
  ...providers.value.map((provider) => ({
    label: `${provider.name} · ${provider.protocol}${provider.enabled ? '' : translate('（已停用）')}`,
    value: provider.id,
  })),
])
function updateRequiredNumber(field: 'timeoutSeconds' | 'extraRetries', raw: string) {
  const parsed = Number(raw)
  draft[field] = (raw === '' || Number.isNaN(parsed) ? '' : parsed) as unknown as number
}
function updateOptionalNumber(
  field: 'temperature' | 'maxTokens' | 'contextWindowTokens',
  raw: string
) {
  const parsed = Number(raw)
  draft[field] = raw === '' || Number.isNaN(parsed) ? '' : parsed
}

// 新建时可选的供应商：只列当前范围里自己能管理的。读取是只读请求，不拦着关闭。
const {
  items: providers,
  busy: providerBusy,
  error: providerError,
  reload: reloadProviders,
} = useAppendList<AiProvider>({
  canRead: () => true,
  key: (provider) => provider.id,
  get failureText() {
    return translate('供应商读取失败')
  },
  async read() {
    const items: AiProvider[] = []
    let cursor: string | null = null
    do {
      const params = new URLSearchParams({ limit: '100' })
      if (cursor) params.set('cursor', cursor)
      const page = (
        await api.request<AiProviderList>(`/ai/providers?${params}`, {
          schema: 'AiProviderList',
          ...scope(),
        })
      ).data
      items.push(...page.items.filter(access.manages))
      cursor = page.nextCursor
    } while (cursor && items.length < 500)
    if (
      !draft.providerId &&
      props.defaultProviderId &&
      items.some((p) => p.id === props.defaultProviderId)
    ) {
      draft.providerId = props.defaultProviderId
    }
    return { items, nextCursor: null }
  },
})

async function save() {
  if (!canManage.value || locked.value) return
  let parameters: AiModelParameters
  try {
    parameters = JSON.parse(draft.parameters) as AiModelParameters
  } catch {
    error.value = translate('扩展参数须为有效JSON对象。')
    return
  }
  const optional = (value: Optional) => (value === '' ? null : Number(value))
  const body: AiModelPatch = {
    displayName: draft.displayName.trim(),
    kind: draft.kind,
    apiMode: draft.apiMode,
    capabilities: [...draft.capabilities],
    timeoutSeconds: draft.timeoutSeconds,
    extraRetries: draft.extraRetries,
    temperature: optional(draft.temperature),
    maxTokens: optional(draft.maxTokens),
    contextWindowTokens: optional(draft.contextWindowTokens),
    tokenCountingMode: 'conservative_estimate',
    parameters,
    enabled: draft.enabled,
  }
  const model = current.value
  if (!model) {
    const input = {
      ...body,
      providerId: draft.providerId,
      modelKey: draft.modelKey.trim(),
    } as AiModelInput
    const idempotencyKey = crypto.randomUUID()
    // 创建没有单独的回执可查：结果未知时带着这同一个键和同一份正文原样重发，避免换键重复创建。
    await editor.write(
      { kind: 'create' },
      () =>
        api.request<AiModel>('/ai/models', {
          method: 'POST',
          body: input,
          idempotencyKey,
          schema: 'AiModel',
          ...scope(),
        }),
      () => {
        emit('changed')
        emit('close')
      },
      true
    )
    return
  }
  const version = etag.value
  if (!version || model.deletedAt) return
  await editor.write(
    { kind: 'patch' },
    () =>
      api.request<AiModel>(path(), {
        method: 'PATCH',
        body,
        etag: version,
        schema: 'AiModel',
        ...scope(),
      }),
    (saved) => {
      editor.replace(saved.data, saved.etag)
      assign(saved.data)
      notice.value = translate('模型已保存。真实能力测试须单独执行。')
      emit('changed')
    }
  )
}
async function remove() {
  const version = etag.value
  if (!version || !canManage.value) return
  await editor.write(
    { kind: 'delete' },
    () =>
      api.request<AiResourceDeleted>(path(), {
        method: 'DELETE',
        etag: version,
        schema: 'AiResourceDeleted',
        ...scope(),
      }),
    () => {
      emit('changed')
      emit('close')
    }
  )
}
onMounted(() => void (props.modelId ? editor.load(true) : reloadProviders()))
</script>
