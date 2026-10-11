<template>
  <section
    class="ai-provider-editor"
    aria-labelledby="feature-editor-title"
    :aria-busy="busy"
    @keydown.esc.stop="close"
  >
    <div class="editor-topline">
      <p class="eyebrow">AI 管理 / 功能绑定</p>
      <button :disabled="busy || unknown || modelBusy" @click="close">关闭功能编辑</button>
    </div>
    <h2 id="feature-editor-title" ref="heading" tabindex="-1">
      {{ current?.name ?? '读取功能绑定' }}
    </h2>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="notice" class="design-notice" role="status">{{ notice }}</p>
    <template v-if="current">
      <p class="muted">{{ current.description }}</p>
      <p class="muted">
        当前修订 {{ current.revision }} ·
        {{ current.managementOnly ? '仅配置与测试' : '个人或团队业务功能' }}
      </p>
      <details v-if="notice">
        <summary>比较当前保存配置</summary>
        <ol>
          <li v-for="binding in current.bindings" :key="binding.modelId">
            {{ binding.priority }} · {{ binding.modelName }} ·
            {{ availabilityLabels[binding.availability] }}
          </li>
        </ol>
        <p>候选上限 {{ current.failoverLimit }} · 总请求上限 {{ current.maxTotalRequests }}</p>
      </details>
      <form @submit.prevent="saveBindings">
        <h3>候选模型顺序</h3>
        <p class="muted">优先级从上到下。最多10个候选，可移除全部绑定；完整顺序一次保存。</p>
        <fieldset :disabled="busy || unknown || !canManage">
          <ol class="binding-draft">
            <li v-for="(binding, index) in draftBindings" :key="binding.modelId">
              <div>
                <strong>{{ binding.modelName }}</strong
                ><small
                  >{{ binding.providerName }} ·
                  {{ availabilityLabels[binding.availability] }}</small
                >
              </div>
              <div class="binding-controls">
                <button
                  type="button"
                  :disabled="index === 0"
                  :aria-label="`上移 ${binding.modelName}`"
                  @click="move(index, -1)"
                >
                  上移</button
                ><button
                  type="button"
                  :disabled="index === draftBindings.length - 1"
                  :aria-label="`下移 ${binding.modelName}`"
                  @click="move(index, 1)"
                >
                  下移</button
                ><button
                  type="button"
                  :aria-label="`移除 ${binding.modelName}`"
                  @click="draftBindings.splice(index, 1)"
                >
                  移除
                </button>
              </div>
            </li>
          </ol>
          <p v-if="!draftBindings.length" class="muted">当前草稿没有候选模型。</p>
          <template v-if="canManage"
            ><label
              >查询候选模型<input
                v-model="query"
                maxlength="200"
                :disabled="modelBusy"
                placeholder="模型名称或标识"
            /></label>
            <div class="editor-actions">
              <button type="button" :disabled="modelBusy" @click="searchModels">查询模型</button
              ><button v-if="modelCursor" type="button" :disabled="modelBusy" @click="loadModels">
                读取更多模型
              </button>
            </div>
            <p v-if="modelError" class="error" role="alert">{{ modelError }}</p>
            <label
              >添加候选模型<select
                v-model="selected"
                :disabled="modelBusy || draftBindings.length >= 10"
              >
                <option value="" disabled>选择当前范围可用模型</option>
                <option v-for="model in eligibleModels" :key="model.id" :value="model.id">
                  {{ model.displayName }} · {{ model.providerName }}
                </option>
              </select></label
            ><button
              type="button"
              :disabled="!selected || draftBindings.length >= 10 || modelBusy"
              @click="add"
            >
              添加到候选末尾
            </button>
            <p v-if="!eligibleModels.length && !modelBusy && !modelError" class="muted">
              当前已加载集合中没有匹配候选。可调整查询或读取下一页；请先配置供应商和模型。
            </p></template
          >
        </fieldset>
        <div class="editor-actions">
          <button v-if="canManage" class="primary" :disabled="busy || unknown || !etag">
            保存完整绑定顺序</button
          ><span v-else class="muted">当前仅可查看绑定。</span>
        </div>
      </form>
      <form @submit.prevent="saveBudget">
        <h3>调用上限</h3>
        <p class="muted">
          分别保存上限和候选顺序。新文本调用固定上限，重试和未知请求计入总数；在途调用不会增加预算。
        </p>
        <fieldset :disabled="busy || unknown || !canManage">
          <label
            >候选切换次数上限<input
              v-model.number="budget.failoverLimit"
              type="number"
              min="1"
              max="10"
              required /></label
          ><label
            >逻辑调用请求总上限<input
              v-model.number="budget.maxTotalRequests"
              type="number"
              min="1"
              max="20"
              required
          /></label>
        </fieldset>
        <div class="editor-actions">
          <button v-if="canManage" class="primary" :disabled="busy || unknown || !etag">
            保存调用上限
          </button>
        </div>
      </form>
      <p class="design-notice">
        保存绑定不会调用模型或自动收费测试。文本模型只能用于文字检查，实际画面检查还需图片输入能力。未验证同空间的向量模型不能互为候选。
      </p>
    </template>
    <div class="editor-actions">
      <button :disabled="busy" @click="load(false)">
        {{ unknown ? '核对变更结果' : '读取当前功能并保留草稿' }}
      </button>
    </div>
  </section>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import type {
  AiBinding,
  AiBindingsInput,
  AiFeature,
  AiFeaturePatch,
  AiModel,
  AiModelList,
} from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
import { useSession } from '../identity/session'
import { availabilityLabels } from './ai-model-view'
const props = defineProps<{
  featureKey: AiFeature['key']
  workspaceId: string | null
  actions: string[]
}>()
const emit = defineEmits<{ close: []; changed: []; pending: [boolean] }>()
const session = useSession(),
  current = ref<AiFeature | null>(null),
  etag = ref<string | null>(null),
  heading = ref<HTMLElement>()
const busy = ref(false),
  unknown = ref(false),
  error = ref(''),
  notice = ref(''),
  draftBindings = ref<AiBinding[]>([])
const budget = reactive({ failoverLimit: 3, maxTotalRequests: 6 }),
  models = ref<AiModel[]>([]),
  modelCursor = ref<string | null>(null),
  modelBusy = ref(false),
  modelError = ref(''),
  query = ref(''),
  activeQuery = ref(''),
  selected = ref('')
const workspace = () => (props.workspaceId ? { workspaceId: props.workspaceId } : {})
const canManage = computed(
  () =>
    props.actions.includes('ai.manage') &&
    (current.value?.ownerId === session.me?.user.id ||
      (!!props.workspaceId &&
        [
          'workspace.read',
          'workspace.manage',
          'workspace.members.manage',
          'workspace.roles.assign',
        ].every((action) => props.actions.includes(action))))
)
const modelKind =
  props.featureKey === 'embedding'
    ? 'embedding'
    : props.featureKey === 'rerank'
      ? 'rerank'
      : props.featureKey === 'image_generation'
        ? 'image_generation'
        : 'language'
const eligibleModels = computed(() =>
  models.value.filter(
    (model) =>
      model.kind === modelKind &&
      model.availability === 'available' &&
      !draftBindings.value.some((binding) => binding.modelId === model.id)
  )
)
let sent:
  { kind: 'bindings'; body: AiBindingsInput } | { kind: 'budget'; body: AiFeaturePatch } | null =
  null
watch([busy, unknown, modelBusy], () =>
  emit('pending', busy.value || unknown.value || modelBusy.value)
)
function close() {
  if (!busy.value && !unknown.value && !modelBusy.value) emit('close')
}
function move(index: number, direction: number) {
  const next = [...draftBindings.value]
  ;[next[index], next[index + direction]] = [next[index + direction], next[index]]
  draftBindings.value = next
}
function add() {
  const model = eligibleModels.value.find((item) => item.id === selected.value)
  if (!model || draftBindings.value.length >= 10) return
  draftBindings.value.push({
    modelId: model.id,
    modelName: model.displayName,
    providerName: model.providerName,
    priority: draftBindings.value.length + 1,
    extraRetries: model.extraRetries,
    source: 'workspace',
    availability: model.availability,
  })
  selected.value = ''
}
async function loadModels() {
  if (modelBusy.value || !canManage.value) return
  modelBusy.value = true
  modelError.value = ''
  try {
    const params = new URLSearchParams({
      kind: modelKind,
      availability: 'available',
      limit: '20',
      ...(activeQuery.value ? { query: activeQuery.value } : {}),
    })
    if (modelCursor.value) params.set('cursor', modelCursor.value)
    const result = await api.request<AiModelList>(`/ai/models?${params}`, {
      schema: 'AiModelList',
      ...workspace(),
    })
    const loaded = new Map(
      [...models.value, ...result.data.items].map((model) => [model.id, model])
    )
    models.value = [...loaded.values()]
    modelCursor.value = result.data.nextCursor
  } catch (value) {
    modelError.value = value instanceof Error ? value.message : '候选模型读取失败'
  } finally {
    modelBusy.value = false
  }
}
function searchModels() {
  if (modelBusy.value) return
  models.value = []
  selected.value = ''
  modelCursor.value = null
  activeQuery.value = query.value.trim()
  void loadModels()
}
async function load(initial: boolean) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const result = await api.request<AiFeature>(`/ai/features/${props.featureKey}`, {
      schema: 'AiFeature',
      ...workspace(),
    })
    // 首次读取失败后尚无用户草稿；第一次成功重试必须从保存配置初始化。
    const initializeDraft = initial || current.value === null
    current.value = result.data
    etag.value = result.etag
    if (initializeDraft) {
      draftBindings.value = result.data.bindings.map((binding) => ({ ...binding }))
      Object.assign(budget, {
        failoverLimit: result.data.failoverLimit,
        maxTotalRequests: result.data.maxTotalRequests,
      })
    } else {
      const matched =
        sent?.kind === 'bindings'
          ? JSON.stringify(
              result.data.bindings.map((binding) => ({
                modelId: binding.modelId,
                priority: binding.priority,
              }))
            ) === JSON.stringify(sent.body.bindings)
          : sent?.kind === 'budget'
            ? result.data.failoverLimit === sent.body.failoverLimit &&
              result.data.maxTotalRequests === sent.body.maxTotalRequests
            : false
      notice.value = matched
        ? '当前保存配置与本次请求一致。草稿已保留。'
        : '已读取当前保存配置，草稿已保留。请比较顺序和上限后再保存。'
    }
    unknown.value = false
    sent = null
    emit('changed')
  } catch (value) {
    error.value = value instanceof Error ? value.message : '功能读取失败'
  } finally {
    busy.value = false
  }
}
function failure(value: unknown) {
  if (!(value instanceof ApiError) || value.status >= 500) {
    unknown.value = true
    error.value = '结果尚未确认，请先读取当前功能核对。'
    return
  }
  error.value =
    value.status === 412 ? '功能已被另一窗口修改。读取当前功能后比较，草稿会保留。' : value.message
  if ([401, 403, 412].includes(value.status)) etag.value = null
  sent = null
}
async function send(command: NonNullable<typeof sent>) {
  if (busy.value || unknown.value || !etag.value || !canManage.value) return
  busy.value = true
  error.value = ''
  notice.value = ''
  sent = command
  try {
    const result = await api.request<AiFeature>(
      `/ai/features/${props.featureKey}${command.kind === 'bindings' ? '/bindings' : ''}`,
      {
        method: command.kind === 'bindings' ? 'PUT' : 'PATCH',
        body: command.body,
        etag: etag.value,
        schema: 'AiFeature',
        ...workspace(),
      }
    )
    current.value = result.data
    etag.value = result.etag
    if (command.kind === 'bindings')
      draftBindings.value = result.data.bindings.map((binding) => ({ ...binding }))
    else
      Object.assign(budget, {
        failoverLimit: result.data.failoverLimit,
        maxTotalRequests: result.data.maxTotalRequests,
      })
    sent = null
    notice.value =
      command.kind === 'bindings'
        ? '完整绑定顺序已保存。调用上限草稿保留。'
        : '调用上限已保存。候选顺序草稿保留。'
    emit('changed')
  } catch (value) {
    failure(value)
  } finally {
    busy.value = false
  }
}
async function saveBindings() {
  await send({
    kind: 'bindings',
    body: {
      bindings: draftBindings.value.map((binding, index) => ({
        modelId: binding.modelId,
        priority: index + 1,
      })),
    },
  })
}
async function saveBudget() {
  await send({ kind: 'budget', body: { ...budget } })
}
function beforeUnload(event: BeforeUnloadEvent) {
  if (busy.value || unknown.value) {
    event.preventDefault()
    event.returnValue = ''
  }
}
onMounted(async () => {
  window.addEventListener('beforeunload', beforeUnload)
  await nextTick()
  heading.value?.focus()
  await load(true)
  if (canManage.value) await loadModels()
})
onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', beforeUnload)
  sent = null
})
</script>
<style scoped>
.binding-draft {
  padding-left: 24px;
}
.binding-draft li {
  padding: 12px 0;
  border-bottom: 1px solid #e5eaf1;
}
.binding-draft small {
  display: block;
  margin: 6px 0;
  color: #52647d;
  font-size: 13px;
}
.binding-controls {
  display: flex;
  gap: 8px;
}
</style>
