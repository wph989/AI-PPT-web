<template>
  <AiResourceDrawer
    class="ai-model-editor"
    title-id="model-editor-title"
    :title="current?.displayName ?? (modelId ? '读取模型' : '新增模型')"
    close-label="关闭模型编辑"
    :busy="busy || testPending"
    :closable="!guarded"
    :error="error"
    :notice="notice"
    @close="close"
  >
    <p v-if="current" class="muted">
      修订 {{ current.revision }} · {{ availabilityLabels[current.availability] }} ·
      {{ current.workspaceId ? '团队共享' : '个人空间' }}
    </p>
    <details v-if="current && notice">
      <summary>比较当前保存配置</summary>
      <dl class="ai-readonly-grid">
        <div>
          <dt>展示名称</dt>
          <dd>{{ current.displayName }}</dd>
        </div>
        <div>
          <dt>种类 / 模式</dt>
          <dd>{{ kindLabels[current.kind] }} · {{ current.apiMode }}</dd>
        </div>
        <div>
          <dt>超时 / 额外重试</dt>
          <dd>{{ current.timeoutSeconds }} 秒 / {{ current.extraRetries }} 次</dd>
        </div>
        <div>
          <dt>可用状态</dt>
          <dd>{{ availabilityLabels[current.availability] }}</dd>
        </div>
        <div class="editor-wide">
          <dt>允许能力</dt>
          <dd>{{ current.capabilities.map((key) => capabilityLabels[key]).join('、') }}</dd>
        </div>
        <div class="editor-wide">
          <dt>扩展参数</dt>
          <dd class="model-snapshot">{{ JSON.stringify(current.parameters) }}</dd>
        </div>
      </dl>
    </details>
    <template v-if="!modelId || current">
      <form v-if="mode === 'config'" @submit.prevent="save">
        <fieldset class="editor-grid" :disabled="locked || !!current?.deletedAt || !canManage">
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
          <template v-if="!current">
            <LoadMoreButton
              v-if="providerCursor || providerError"
              :disabled="providerBusy"
              @click="providerCursor ? moreProviders() : reloadProviders()"
            >
              {{ providerCursor ? '读取更多供应商' : '重试读取供应商' }}
            </LoadMoreButton>
            <p v-if="providerError" class="error editor-wide" role="alert">
              {{ providerError }}
            </p>
            <p v-else-if="!providers.length" class="muted editor-wide">
              {{ providerBusy ? '正在读取供应商…' : '暂无可管理供应商，请先在供应商页配置连接。' }}
            </p>
          </template>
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
              <option v-for="(label, key) in selectableKinds" :key="key" :value="key">
                {{ label }}
              </option>
            </select></label
          >
          <label
            >API 模式<select v-model="draft.apiMode">
              <option v-for="item in modes" :key="item" :value="item">{{ item }}</option>
            </select></label
          >
          <p class="muted editor-wide">
            模式和参数须符合供应商协议。保存只登记配置，不代表远端已经通过能力测试。
          </p>
          <fieldset class="model-capabilities editor-wide">
            <legend>管理员确认的允许能力</legend>
            <div role="group" aria-label="允许能力">
              <label v-for="(label, key) in capabilityLabels" :key="key"
                ><input v-model="draft.capabilities" type="checkbox" :value="key" />{{
                  label
                }}</label
              >
            </div>
            <small>声明能力与测试结果分别记录。保存配置不会发起能力测试。</small>
          </fieldset>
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
          <p class="muted editor-wide">当前使用有安全余量的保守 Token 估计，未登记精确计数器。</p>
          <label class="editor-wide"
            >扩展参数（JSON）<textarea
              v-model="draft.parameters"
              rows="4"
              spellcheck="false"
              aria-describedby="model-parameter-help"
            />
          </label>
          <p id="model-parameter-help" class="muted editor-wide">
            语言模型可设置 topP；文本向量可设置 dimensions；生图可设置
            imageSize、quality、outputFormat。不适用的参数请删除，服务器会拒绝不支持的组合。
          </p>
          <p v-if="current?.embeddingSpaceId" class="muted editor-wide">
            向量空间：{{
              current.embeddingSpaceId
            }}。未验证兼容时保持独立空间，修改维度会创建新空间；有索引引用时须先解除。
          </p>
          <label class="checkbox editor-wide"
            ><input v-model="draft.enabled" type="checkbox" />启用模型</label
          >
        </fieldset>
        <div class="editor-actions">
          <ElButton native-type="button" :disabled="guarded" @click="close">取消</ElButton>
          <ElButton
            v-if="canManage"
            :disabled="
              locked ||
              !!current?.deletedAt ||
              (!!modelId && !etag) ||
              (!modelId && (!draft.providerId || providerBusy))
            "
            :title="modelId && !etag && !locked ? '请先读取当前模型，再保存' : undefined"
            native-type="submit"
            type="primary"
          >
            {{ current ? '保存模型' : '创建模型' }}
          </ElButton>
          <span v-else class="muted">当前仅可查看配置。</span>
        </div>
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
          noun="模型"
          :name="current.displayName"
          title-id="model-delete-title"
          :impact="current.deletionImpact"
          :ready="!!etag"
          :disabled="locked"
          @confirm="remove"
          @cancel="close"
        >
          保留历史调用；功能绑定及索引引用会阻止删除。
        </AiDeleteConfirm>
      </template>
    </template>
    <div v-if="modelId || unknown" class="editor-actions">
      <ElButton :disabled="busy || testPending" native-type="button" @click="editor.recover">
        {{ recoverLabel }}
      </ElButton>
    </div>
  </AiResourceDrawer>
</template>
<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { ElButton } from 'element-plus'
import type {
  AiModel,
  AiModelInput,
  AiModelParameters,
  AiModelPatch,
  AiProvider,
  AiProviderList,
  AiResourceDeleted,
} from '@aippt/protocol/types'
import { api } from '../shared/api'
import { useAppendList } from '../shared/cursor-list'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import { useAiAccess } from './ai-access'
import { activeKindLabels, availabilityLabels, capabilityLabels, kindLabels } from './ai-labels'
import { kindDefaults, manualModes } from './ai-model-kinds'
import AiDeleteConfirm from './AiDeleteConfirm.vue'
import AiResourceDrawer from './AiResourceDrawer.vue'
import AiResourceTest from './AiResourceTest.vue'
import { useResourceEditor } from './resource-editor'

const props = defineProps<{
  mode: 'config' | 'test' | 'delete'
  modelId: string | null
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
  providerId: '',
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
  noun: '模型',
  read: () =>
    props.modelId ? api.request<AiModel>(path(), { schema: 'AiModel', ...scope() }) : null,
  adopt: assign,
  reread: (model) =>
    model.deletedAt
      ? '模型已删除，历史调用仍保留。'
      : '已读取当前配置，草稿已保留。请比较当前保存配置后再保存。',
  loaded(model) {
    if (model.deletedAt) emit('changed')
  },
  occupied: () => testPending.value,
  texts: {
    unknown: '结果尚未确认。请先核对，保留本次请求内容。',
    conflict: '配置已被修改。请读取当前模型，草稿会保留。',
    denied: '当前权限不允许核对，原创建结果仍未知。恢复权限后继续核对原请求。',
  },
  close: () => emit('close'),
})
const { current, etag, busy, unknown, error, notice, locked, guarded, recoverLabel, close } = editor
const canManage = computed(() =>
  current.value ? access.manages(current.value) : access.canManage.value
)
const legacyImage = computed(() => current.value?.kind === 'image_generation')
const selectableKinds = computed(() => (legacyImage.value ? kindLabels : activeKindLabels))
const modes = computed(() => manualModes(legacyImage.value))

// 新建时可选的供应商：只列当前范围里自己能管理的。读取是只读请求，不拦着关闭。
const {
  items: providers,
  busy: providerBusy,
  error: providerError,
  nextCursor: providerCursor,
  reload: reloadProviders,
  more: moreProviders,
} = useAppendList<AiProvider>({
  canRead: () => true,
  key: (provider) => provider.id,
  failureText: '供应商读取失败',
  async read(cursor) {
    const params = new URLSearchParams({ limit: '100' })
    if (cursor) params.set('cursor', cursor)
    const page = (
      await api.request<AiProviderList>(`/ai/providers?${params}`, {
        schema: 'AiProviderList',
        ...scope(),
      })
    ).data
    return { items: page.items.filter(access.manages), nextCursor: page.nextCursor }
  },
})

async function save() {
  if (!canManage.value || locked.value) return
  let parameters: AiModelParameters
  try {
    parameters = JSON.parse(draft.parameters) as AiModelParameters
  } catch {
    error.value = '扩展参数须为有效JSON对象。'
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
      notice.value = '模型已保存。真实能力测试须单独执行。'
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
<style scoped>
.model-capabilities > div {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin: 10px 0;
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
</style>
