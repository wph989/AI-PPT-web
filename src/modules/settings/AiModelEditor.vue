<template>
  <section
    class="ai-provider-editor"
    aria-labelledby="model-editor-title"
    :aria-busy="busy || testPending"
    @keydown.esc.stop="close"
  >
    <div class="editor-topline">
      <p class="eyebrow">AI 管理 / 模型配置</p>
      <button :disabled="busy || unknown || testPending" @click="close">关闭模型编辑</button>
    </div>
    <h2 id="model-editor-title" ref="heading" tabindex="-1">
      {{ current?.displayName ?? (modelId ? '读取模型' : '新增模型') }}
    </h2>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="notice" class="design-notice" role="status">{{ notice }}</p>
    <p v-if="current" class="muted">
      修订 {{ current.revision }} · {{ availabilityLabels[current.availability] }} ·
      {{ current.workspaceId ? '团队共享' : '个人空间' }}
    </p>
    <details v-if="current && notice">
      <summary>比较当前保存配置</summary>
      <pre class="model-snapshot">{{ JSON.stringify(current, null, 2) }}</pre>
    </details>
    <template v-if="!modelId || current">
      <form @submit.prevent="save">
        <fieldset :disabled="busy || unknown || testPending || !!current?.deletedAt || !canManage">
          <label
            >供应商<select v-model="draft.providerId" required :disabled="!!current">
              <option value="" disabled>选择当前范围可管理的供应商</option>
              <option v-if="current" :value="current.providerId">
                {{ current.providerName }} · {{ current.protocol }}
              </option>
              <option v-for="provider in providers" :key="provider.id" :value="provider.id">
                {{ provider.name }} · {{ provider.protocol
                }}{{ provider.enabled ? '' : '（已停用）' }}
              </option>
            </select></label
          >
          <button
            v-if="!current && (providerCursor || providerError)"
            type="button"
            :disabled="providerBusy"
            @click="loadProviders"
          >
            {{ providerCursor ? '读取更多供应商' : '重试读取供应商' }}
          </button>
          <p v-if="providerError" class="error" role="alert">{{ providerError }}</p>
          <p v-else-if="!current && !providers.length" class="muted">
            {{ providerBusy ? '正在读取供应商…' : '暂无可管理供应商，请先在供应商页配置连接。' }}
          </p>
          <label
            >模型标识<input
              v-model="draft.modelKey"
              required
              maxlength="200"
              :disabled="!!current"
              placeholder="供应商实际模型 ID"
          /></label>
          <label>展示名称<input v-model="draft.displayName" required maxlength="100" /></label>
          <label
            >模型种类<select v-model="draft.kind" @change="changeKind">
              <option v-for="(label, key) in kindLabels" :key="key" :value="key">
                {{ label }}
              </option>
            </select></label
          >
          <label
            >API 模式<select v-model="draft.apiMode">
              <option v-for="mode in modes" :key="mode" :value="mode">{{ mode }}</option>
            </select></label
          >
          <p class="muted">
            模式和参数须符合供应商协议。保存只登记配置，不代表远端已经通过能力测试。
          </p>
          <div class="model-capabilities" role="group" aria-label="允许能力">
            <label v-for="(label, key) in capabilityLabels" :key="key"
              ><input v-model="draft.capabilities" type="checkbox" :value="key" />{{ label }}</label
            >
          </div>
          <label
            >单次超时（秒）<input
              v-model.number="draft.timeoutSeconds"
              type="number"
              min="1"
              max="600"
              required
          /></label>
          <label
            >额外重试次数<input
              v-model.number="draft.extraRetries"
              type="number"
              min="0"
              max="10"
              required
          /></label>
          <label
            >温度（留空使用供应商默认）<input
              v-model="draft.temperature"
              type="number"
              step="0.1"
              min="0"
              max="2"
          /></label>
          <label
            >输出 Token 上限（留空不指定）<input
              v-model="draft.maxTokens"
              type="number"
              min="1"
              max="1048576"
          /></label>
          <label
            >上下文容量（未知请留空）<input
              v-model="draft.contextWindowTokens"
              type="number"
              min="1"
              max="9007199254740991"
          /></label>
          <p class="muted">当前使用有安全余量的保守 Token 估计，未登记精确计数器。</p>
          <label
            >扩展参数（JSON）<textarea
              v-model="draft.parameters"
              rows="4"
              spellcheck="false"
              aria-describedby="model-parameter-help"
            />
          </label>
          <p id="model-parameter-help" class="muted">
            语言模型可设置 topP；文本向量可设置 dimensions；生图可设置
            imageSize、quality、outputFormat。不适用的参数请删除，服务器会拒绝不支持的组合。
          </p>
          <p v-if="current?.embeddingSpaceId" class="muted">
            向量空间：{{
              current.embeddingSpaceId
            }}。未验证兼容时保持独立空间，修改维度会创建新空间；有索引引用时须先解除。
          </p>
          <label class="checkbox"><input v-model="draft.enabled" type="checkbox" />启用模型</label>
        </fieldset>
        <div class="editor-actions">
          <button
            v-if="canManage"
            class="primary"
            :disabled="
              busy ||
              unknown ||
              testPending ||
              !!current?.deletedAt ||
              (!!modelId && !etag) ||
              (!modelId && (!draft.providerId || providerBusy))
            "
          >
            {{ current ? '保存模型' : '创建模型' }}</button
          ><span v-else class="muted">当前仅可查看配置。</span>
        </div>
      </form>
      <AiResourceTest
        v-if="current && !current.deletedAt"
        :resource="current"
        :model="current"
        :workspace-id="workspaceId"
        :actions="actions"
        :blocked="busy || unknown"
        @pending="testPending = $event"
        @finished="emit('changed')"
      />
      <div v-if="current && canManage && !current.deletedAt" class="delete-section">
        <h3>删除模型</h3>
        <p class="muted">保留历史调用；功能绑定及索引引用会阻止删除。</p>
        <p v-if="current.deletionImpact">
          可见引用：{{ current.deletionImpact.bindingCount }} 个功能绑定、{{
            current.deletionImpact.indexCount
          }}
          个索引。
        </p>
        <ul v-if="current.deletionImpact?.references.length">
          <li v-for="(reference, index) in current.deletionImpact.references" :key="index">
            {{ reference.label }}
          </li>
        </ul>
        <button :disabled="busy || unknown || testPending || !etag" @click="confirmDelete = true">
          删除模型
        </button>
        <div v-if="confirmDelete" class="delete-confirm" role="group" aria-label="确认删除模型">
          <h3>确认删除 {{ current.displayName }}？</h3>
          <p>未展示的其他范围引用也可能阻止删除。</p>
          <button :disabled="busy || unknown || testPending" @click="remove">确认删除模型</button
          ><button :disabled="busy || unknown || testPending" @click="confirmDelete = false">
            返回编辑
          </button>
        </div>
      </div>
    </template>
    <div class="editor-actions">
      <button v-if="modelId || unknown" :disabled="busy || testPending" @click="recover">
        {{
          unknown
            ? sent?.kind === 'create'
              ? '核对创建结果'
              : '核对变更结果'
            : '读取当前模型并保留草稿'
        }}
      </button>
    </div>
  </section>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import AiResourceTest from './AiResourceTest.vue'
import type {
  AiModel,
  AiModelInput,
  AiModelPatch,
  AiModelParameters,
  AiProvider,
  AiProviderList,
  AiResourceDeleted,
} from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
import { useSession } from '../identity/session'
import { kindLabels, capabilityLabels, availabilityLabels } from './ai-model-view'
const props = defineProps<{
  modelId: string | null
  workspaceId: string | null
  actions: string[]
}>()
const emit = defineEmits<{ close: []; changed: []; pending: [boolean] }>()
const session = useSession()
const current = ref<AiModel | null>(null),
  etag = ref<string | null>(null),
  heading = ref<HTMLElement>()
const busy = ref(false),
  unknown = ref(false),
  error = ref(''),
  notice = ref(''),
  confirmDelete = ref(false)
const testPending = ref(false)
const providers = ref<AiProvider[]>([]),
  providerCursor = ref<string | null>(null),
  providerBusy = ref(false),
  providerError = ref('')
const workspace = () => (props.workspaceId ? { workspaceId: props.workspaceId } : {})
const draft = reactive({
  providerId: '',
  modelKey: '',
  displayName: '',
  kind: 'language' as AiModel['kind'],
  apiMode: 'chat_completions' as AiModel['apiMode'],
  capabilities: ['text_input', 'text_output'] as AiModel['capabilities'],
  timeoutSeconds: 90,
  extraRetries: 1,
  temperature: '',
  maxTokens: '',
  contextWindowTokens: '',
  parameters: '{}',
  enabled: true,
})
const modes: AiModel['apiMode'][] = [
  'responses',
  'chat_completions',
  'messages',
  'generate_content',
  'embeddings',
  'rerank',
  'image_generation',
]
const manages = (value: Pick<AiModel, 'ownerId' | 'visibility'>) =>
  props.actions.includes('ai.manage') &&
  (value.ownerId === session.me?.user.id ||
    (value.visibility === 'workspace' &&
      [
        'workspace.read',
        'workspace.manage',
        'workspace.members.manage',
        'workspace.roles.assign',
      ].every((action) => props.actions.includes(action))))
const canManage = computed(() =>
  current.value ? manages(current.value) : props.actions.includes('ai.manage')
)
let sent:
  | { kind: 'create'; body: AiModelInput; key: string }
  | { kind: 'patch' }
  | { kind: 'delete' }
  | null = null
watch([busy, unknown, providerBusy, testPending], () =>
  emit('pending', busy.value || unknown.value || providerBusy.value || testPending.value)
)
function close() {
  if (!busy.value && !unknown.value && !providerBusy.value && !testPending.value) emit('close')
}
function assign(value: AiModel) {
  Object.assign(draft, {
    providerId: value.providerId,
    modelKey: value.modelKey,
    displayName: value.displayName,
    kind: value.kind,
    apiMode: value.apiMode,
    capabilities: [...value.capabilities],
    timeoutSeconds: value.timeoutSeconds,
    extraRetries: value.extraRetries,
    temperature:
      value.temperature === null || value.temperature === undefined
        ? ''
        : String(value.temperature),
    maxTokens:
      value.maxTokens === null || value.maxTokens === undefined ? '' : String(value.maxTokens),
    contextWindowTokens:
      value.contextWindowTokens === null || value.contextWindowTokens === undefined
        ? ''
        : String(value.contextWindowTokens),
    parameters: JSON.stringify(value.parameters, null, 2),
    enabled: value.enabled,
  })
}
function changeKind() {
  const kind = draft.kind
  draft.apiMode =
    kind === 'embedding'
      ? 'embeddings'
      : kind === 'rerank'
        ? 'rerank'
        : kind === 'image_generation'
          ? 'image_generation'
          : 'chat_completions'
  draft.capabilities =
    kind === 'embedding'
      ? ['text_input', 'embedding']
      : kind === 'rerank'
        ? ['text_input', 'rerank']
        : kind === 'image_generation'
          ? ['text_input', 'image_output']
          : ['text_input', 'text_output']
  draft.temperature = ''
  draft.maxTokens = ''
  draft.parameters = '{}'
}
async function loadProviders() {
  if (providerBusy.value) return
  providerBusy.value = true
  providerError.value = ''
  try {
    const params = new URLSearchParams({ limit: '100' })
    if (providerCursor.value) params.set('cursor', providerCursor.value)
    const result = await api.request<AiProviderList>(`/ai/providers?${params}`, {
      schema: 'AiProviderList',
      ...workspace(),
    })
    providers.value.push(...result.data.items.filter(manages))
    providerCursor.value = result.data.nextCursor
  } catch (value) {
    providerError.value = value instanceof Error ? value.message : '供应商读取失败'
  } finally {
    providerBusy.value = false
  }
}
function failure(value: unknown) {
  if (!(value instanceof ApiError) || value.status >= 500) {
    unknown.value = true
    error.value = '结果尚未确认。请先核对，保留本次请求内容。'
    return
  }
  // 原创建可能已提交，当前撤权拒绝重放不能成为丢弃原键的依据。
  if (unknown.value && sent?.kind === 'create' && [401, 403, 404].includes(value.status)) {
    error.value = '当前权限不允许核对，原创建结果仍未知。恢复权限后继续核对原请求。'
    return
  }
  unknown.value = false
  sent = null
  error.value = value.status === 412 ? '配置已被修改。请读取当前模型，草稿会保留。' : value.message
  if ([403, 412].includes(value.status)) etag.value = null
}
async function load(initial: boolean) {
  if (busy.value || !props.modelId) return
  busy.value = true
  error.value = ''
  try {
    const result = await api.request<AiModel>(`/ai/models/${props.modelId}`, {
      schema: 'AiModel',
      ...workspace(),
    })
    // 首次读取失败后尚无用户草稿；第一次成功重试必须从保存配置初始化。
    const initializeDraft = initial || current.value === null
    current.value = result.data
    etag.value = result.etag
    if (initializeDraft) assign(result.data)
    else
      notice.value = result.data.deletedAt
        ? '模型已删除，历史调用仍保留。'
        : '已读取当前配置，草稿已保留。请比较当前保存配置后再保存。'
    unknown.value = false
    sent = null
    confirmDelete.value = false
    if (result.data.deletedAt) emit('changed')
  } catch (value) {
    error.value = value instanceof Error ? value.message : '模型读取失败'
  } finally {
    busy.value = false
  }
}
async function sendCreate(command: Extract<NonNullable<typeof sent>, { kind: 'create' }>) {
  busy.value = true
  error.value = ''
  try {
    await api.request<AiModel>('/ai/models', {
      method: 'POST',
      body: command.body,
      idempotencyKey: command.key,
      schema: 'AiModel',
      ...workspace(),
    })
    unknown.value = false
    sent = null
    emit('changed')
    emit('close')
  } catch (value) {
    failure(value)
  } finally {
    busy.value = false
  }
}
async function recover() {
  if (busy.value) return
  if (unknown.value && sent?.kind === 'create') await sendCreate(sent)
  else await load(false)
}
async function save() {
  if (busy.value || unknown.value || testPending.value || !canManage.value) return
  let parameters: AiModelParameters
  try {
    parameters = JSON.parse(draft.parameters) as AiModelParameters
  } catch {
    error.value = '扩展参数须为有效JSON对象。'
    return
  }
  const body: AiModelPatch = {
    displayName: draft.displayName.trim(),
    kind: draft.kind,
    apiMode: draft.apiMode,
    capabilities: [...draft.capabilities],
    timeoutSeconds: draft.timeoutSeconds,
    extraRetries: draft.extraRetries,
    temperature: draft.temperature === '' ? null : Number(draft.temperature),
    maxTokens: draft.maxTokens === '' ? null : Number(draft.maxTokens),
    contextWindowTokens:
      draft.contextWindowTokens === '' ? null : Number(draft.contextWindowTokens),
    tokenCountingMode: 'conservative_estimate',
    parameters,
    enabled: draft.enabled,
  }
  if (!current.value) {
    sent = {
      kind: 'create',
      key: crypto.randomUUID(),
      body: {
        ...body,
        providerId: draft.providerId,
        modelKey: draft.modelKey.trim(),
      } as AiModelInput,
    }
    await sendCreate(sent)
    return
  }
  if (!etag.value || current.value.deletedAt) return
  busy.value = true
  error.value = ''
  notice.value = ''
  sent = { kind: 'patch' }
  try {
    const result = await api.request<AiModel>(`/ai/models/${props.modelId}`, {
      method: 'PATCH',
      body,
      etag: etag.value,
      schema: 'AiModel',
      ...workspace(),
    })
    current.value = result.data
    etag.value = result.etag
    assign(result.data)
    unknown.value = false
    sent = null
    notice.value = '模型已保存。真实能力测试须单独执行。'
    emit('changed')
  } catch (value) {
    failure(value)
  } finally {
    busy.value = false
  }
}
async function remove() {
  if (busy.value || unknown.value || testPending.value || !etag.value || !canManage.value) return
  busy.value = true
  error.value = ''
  sent = { kind: 'delete' }
  try {
    await api.request<AiResourceDeleted>(`/ai/models/${props.modelId}`, {
      method: 'DELETE',
      etag: etag.value,
      schema: 'AiResourceDeleted',
      ...workspace(),
    })
    sent = null
    emit('changed')
    emit('close')
  } catch (value) {
    failure(value)
  } finally {
    busy.value = false
  }
}
function beforeUnload(event: BeforeUnloadEvent) {
  if (busy.value || unknown.value || testPending.value) {
    event.preventDefault()
    event.returnValue = ''
  }
}
onMounted(async () => {
  window.addEventListener('beforeunload', beforeUnload)
  await nextTick()
  heading.value?.focus()
  if (props.modelId) await load(true)
  else await loadProviders()
})
onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', beforeUnload)
  sent = null
})
</script>
<style scoped>
.model-capabilities {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
  margin-bottom: 20px;
}
.model-capabilities label {
  display: flex;
  align-items: center;
  gap: 8px;
}
.model-snapshot {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-size: 13px;
}
textarea {
  width: 100%;
  padding: 12px;
  border: 1px solid #dbe3f1;
  border-radius: 8px;
  font-size: 15px;
}
</style>
