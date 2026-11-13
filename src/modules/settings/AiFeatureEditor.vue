<template>
  <section
    class="ai-provider-editor"
    :class="{ 'embedded-editor': embedded }"
    aria-labelledby="feature-editor-title"
    :aria-busy="busy"
    @keydown.esc.stop="close"
  >
    <div class="editor-topline">
      <div>
        <h2 id="feature-editor-title" ref="heading" tabindex="-1">
          {{ current?.name ?? '读取功能绑定' }}
        </h2>
      </div>
      <ElButton native-type="submit" :disabled="busy || unknown || modelBusy" @click="close"
        >关闭功能编辑</ElButton
      >
    </div>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="notice" class="design-notice" role="status">{{ notice }}</p>
    <template v-if="current">
      <p class="muted">{{ current.description }}</p>
      <div class="feature-status-line">
        <span class="feature-version-badge">已保存 v{{ current.revision }}</span>
        <span>{{ current.managementOnly ? '仅配置与测试' : '个人或团队业务功能' }}</span>
        <span>{{ current.bindings.length }} 个候选模型</span>
      </div>
      <form class="feature-budget" @submit.prevent="saveBudget">
        <h3 class="sr-only">调用上限</h3>
        <p class="muted">
          分别保存上限和候选顺序。新文本调用固定上限，重试和未知请求计入总数；在途调用不会增加预算。
        </p>
        <fieldset :disabled="busy || unknown || !canManage">
          <label
            >最多尝试不同可用候选<input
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
          <ElButton
            type="primary"
            native-type="submit"
            v-if="canManage"
            class="primary"
            :disabled="busy || unknown || !etag"
          >
            保存调用上限
          </ElButton>
        </div>
      </form>
      <section class="request-preview" aria-label="调用请求预算预览">
        <h3>请求预算预览</h3>
        <div class="request-cards">
          <span
            v-for="(request, index) in requestPreview"
            :key="index"
            :class="`request-candidate-${request.candidate}`"
            >请求 {{ index + 1 }}<strong>{{ request.name }}</strong
            ><small>{{
              request.attempt === 0 ? '首次调用' : `额外重试 ${request.attempt}`
            }}</small></span
          >
        </div>
        <p class="muted">
          {{
            requestPreview.length
              ? `最多展示 ${requestPreview.length} 次请求；实际还受可用性、期限及预算限制。`
              : '尚未添加可用候选模型。'
          }}本预览不会发起请求。
        </p>
      </section>

      <form class="feature-bindings" @submit.prevent="saveBindings">
        <h3>候选模型顺序</h3>
        <p class="muted">优先级从上到下。最多10个候选，可移除全部绑定；完整顺序一次保存。</p>
        <fieldset :disabled="busy || unknown || !canManage">
          <ol class="binding-draft">
            <li v-for="(binding, index) in draftBindings" :key="binding.modelId">
              <span class="binding-priority">{{ String(index + 1).padStart(2, '0') }}</span>
              <div class="binding-description">
                <strong>{{ binding.modelName }}</strong
                ><small
                  >{{ binding.providerName }} ·
                  {{ binding.source === 'platform' ? '平台共享' : '当前空间' }}</small
                >
                <small>首次 1 次 + 额外重试 {{ binding.extraRetries }} 次</small>
              </div>
              <span
                class="binding-state"
                :class="{
                  available: binding.availability === 'available',
                  unavailable: binding.availability !== 'available',
                }"
              >
                {{ availabilityLabels[binding.availability] }}
              </span>
              <div class="binding-controls">
                <ElButton
                  native-type="button"
                  :disabled="index === 0"
                  :aria-label="`上移 ${binding.modelName}`"
                  @click="move(index, -1)"
                >
                  上移</ElButton
                ><ElButton
                  native-type="button"
                  :disabled="index === draftBindings.length - 1"
                  :aria-label="`下移 ${binding.modelName}`"
                  @click="move(index, 1)"
                >
                  下移</ElButton
                ><ElButton
                  native-type="button"
                  :aria-label="`移除 ${binding.modelName}`"
                  @click="draftBindings.splice(index, 1)"
                >
                  移除
                </ElButton>
              </div>
            </li>
          </ol>
          <p v-if="!draftBindings.length" class="muted">当前草稿没有候选模型。</p>
          <template v-if="canManage">
            <div class="feature-model-row">
              <label
                >查询候选模型<input
                  v-model="query"
                  maxlength="200"
                  :disabled="modelBusy"
                  placeholder="模型名称或标识"
              /></label>
              <div class="editor-actions">
                <ElButton native-type="button" :disabled="modelBusy" @click="searchModels"
                  >查询模型</ElButton
                ><ElButton
                  v-if="modelCursor"
                  native-type="button"
                  :disabled="modelBusy"
                  @click="loadModels"
                >
                  读取更多模型
                </ElButton>
              </div>
            </div>
            <p v-if="modelError" class="error" role="alert">{{ modelError }}</p>
            <div class="feature-model-row">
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
              ><ElButton
                native-type="button"
                :disabled="!selected || draftBindings.length >= 10 || modelBusy"
                @click="add"
              >
                添加到候选末尾
              </ElButton>
            </div>
            <p v-if="!eligibleModels.length && !modelBusy && !modelError" class="muted">
              当前已加载集合中没有匹配候选。可调整查询或读取下一页；请先配置供应商和模型。
            </p></template
          >
        </fieldset>
        <details open class="feature-comparison">
          <summary>比较当前保存配置</summary>
          <ol>
            <li v-for="binding in current.bindings" :key="binding.modelId">
              {{ binding.priority }} · {{ binding.modelName }} ·
              {{ availabilityLabels[binding.availability] }}
            </li>
          </ol>
          <p>
            上限对照：候选 {{ current.failoverLimit }} → {{ budget.failoverLimit }} · 总请求
            {{ current.maxTotalRequests }} → {{ budget.maxTotalRequests }}
          </p>
          <p>
            当前草稿：{{
              draftBindings.map((binding) => binding.modelName).join(' → ') || '无候选'
            }}
          </p>
          <p v-if="unavailableBindings.length" class="binding-warning">
            保存后会保留不可用项：{{
              unavailableBindings.map((binding) => binding.modelName).join('、')
            }}。运行时会跳过，仍可移动或移除。
          </p>
        </details>
        <div class="editor-actions">
          <ElButton
            type="primary"
            native-type="submit"
            v-if="canManage"
            class="primary"
            :disabled="busy || unknown || !etag"
          >
            保存完整绑定顺序</ElButton
          ><span v-else class="muted">当前仅可查看绑定。</span>
        </div>
      </form>

      <p class="design-notice">
        保存绑定不会调用模型或自动收费测试。文本模型只能用于文字检查，实际画面检查还需图片输入能力。未验证同空间的向量模型不能互为候选。
      </p>
    </template>
    <div class="editor-actions">
      <!-- 读取中保留核对入口的焦点；load内部以busy去重，避免禁用按钮让键盘焦点丢失。 -->
      <button ref="readButton" :aria-disabled="busy" @click="load(false)">
        {{ unknown ? '核对变更结果' : '读取当前功能并保留草稿' }}
      </button>
    </div>
  </section>
</template>
<script setup lang="ts">
import { ElButton } from 'element-plus'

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
  embedded?: boolean
  featureKey: AiFeature['key']
  workspaceId: string | null
  actions: string[]
}>()
const emit = defineEmits<{ close: []; changed: []; pending: [boolean]; locked: [boolean] }>()
const session = useSession(),
  current = ref<AiFeature | null>(null),
  etag = ref<string | null>(null),
  heading = ref<HTMLElement>(),
  readButton = ref<HTMLButtonElement>()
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
const dirty = computed(
  () =>
    !!current.value &&
    (budget.failoverLimit !== current.value.failoverLimit ||
      budget.maxTotalRequests !== current.value.maxTotalRequests ||
      JSON.stringify(draftBindings.value.map((binding) => binding.modelId)) !==
        JSON.stringify(current.value.bindings.map((binding) => binding.modelId)))
)
watch(
  () => dirty.value || busy.value || unknown.value || modelBusy.value,
  (value) => emit('locked', value),
  { immediate: true }
)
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
// 仅按当前候选及上限投影预算，预览不触发模型，也不承诺故障时一定耗尽所有请求。
const requestPreview = computed(() =>
  draftBindings.value
    .filter((binding) => binding.availability === 'available')
    .slice(0, Math.max(0, Math.min(10, budget.failoverLimit || 0)))
    .flatMap((binding, index) =>
      Array.from({ length: 1 + binding.extraRetries }, (_, attempt) => ({
        name: binding.modelName,
        attempt,
        candidate: index + 1,
      }))
    )
    .slice(0, Math.max(0, Math.min(20, budget.maxTotalRequests || 0)))
)
const unavailableBindings = computed(() =>
  draftBindings.value.filter((binding) => binding.availability !== 'available')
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
      // 保留用户正在调整的顺序、增删草稿，同时刷新由服务端控制的名称、可用性和重试策略。
      // 否则最新配置对照与候选状态、预算预览会相互矛盾。
      const latestByModelId = new Map(
        result.data.bindings.map((binding) => [binding.modelId, binding])
      )
      draftBindings.value = draftBindings.value.map((binding) => {
        const latest = latestByModelId.get(binding.modelId)
        return latest ? { ...latest, priority: binding.priority } : binding
      })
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
  // 超时/限流可能发生在保存之后，必须先GET核对，不能解除原变更的待确认状态。
  if (!(value instanceof ApiError) || value.status >= 500 || [408, 429].includes(value.status)) {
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
    await nextTick()
    if (unknown.value && document.activeElement === document.body) readButton.value?.focus()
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
.embedded-editor {
  position: static;
  width: 100%;
  max-height: none;
  box-shadow: none;
  overflow: visible;
  min-width: 0;
  padding: 0;
  border: 0;
  background: transparent;
}
.embedded-editor .editor-topline {
  margin-bottom: 8px;
}
.embedded-editor .editor-topline h2 {
  margin: 0;
}
.feature-status-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 14px;
  margin: 14px 0 4px;
  color: #52647d;
  font-size: 13px;
}
.feature-version-badge,
.binding-state {
  display: inline-flex;
  align-items: center;
  padding: 3px 8px;
  border-radius: 5px;
  background: #eef3ff;
  color: #3157d5;
  font-size: 12px;
  white-space: nowrap;
}
.binding-state.available {
  background: #e8f5ee;
  color: #23776c;
}
.binding-state.unavailable {
  background: #fff0ed;
  color: #ad3f32;
}
.request-preview h3,
.feature-bindings > h3 {
  font-size: 21px;
}
.feature-model-row {
  display: flex;
  align-items: end;
  gap: 12px;
  margin-top: 18px;
}
.feature-model-row > label {
  flex: 1;
  min-width: 0;
  margin-bottom: 0;
}
.feature-model-row > .editor-actions {
  margin: 0;
}
.feature-budget {
  background: #fff;
  padding: 18px;
  border: 1px solid #dbe3f1;
  border-radius: 8px;
}
.ai-provider-editor .feature-budget {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: end;
  gap: 10px 18px;
  margin-top: 20px;
  padding: 18px;
}
.feature-budget > p {
  grid-column: 1 / -1;
  grid-row: 2;
  margin: 0;
  font-size: 13px;
}
.feature-budget fieldset {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 18px;
}
.feature-budget fieldset > label {
  margin-bottom: 0;
}
.feature-budget input {
  max-width: 150px;
}
.ai-provider-editor .feature-budget .editor-actions {
  margin: 0;
}
.ai-provider-editor .feature-bindings {
  padding: 0;
  border: 0;
  background: transparent;
}
.feature-bindings > fieldset {
  border: 1px solid #dbe3f1;
  border-radius: 8px;
  background: #fff;
  padding: 0 18px 18px;
}
.feature-comparison {
  margin-top: 18px;
  padding: 16px 18px;
  background: #fff;
  border: 1px dashed #c6d4ed;
  border-radius: 6px;
  font-size: 13px;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
.embedded-editor :deep(fieldset) {
  min-width: 0;
}
.request-preview {
  padding: 18px;
  margin: 20px 0;
  background: #eef3ff;
  border: 1px solid #dbe3f1;
  border-radius: 8px;
}
.request-cards {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}
.request-cards > span {
  display: grid;
  gap: 6px;
  padding: 12px;
  min-width: 110px;
  border: 1px solid #ccd8f5;
  border-top-color: #3157d5;
  border-radius: 6px;
  background: white;
  font-size: 13px;
  overflow-wrap: anywhere;
}
.request-cards > .request-candidate-2 {
  border-top-color: #23776c;
}
.request-cards > .request-candidate-3 {
  border-top-color: #957531;
}
.binding-warning {
  padding: 12px;
  border: 1px solid #edddbe;
  border-radius: 6px;
  color: #86612b;
  background: #fff9ee;
}
.request-cards strong,
.request-cards small {
  display: block;
}
.binding-draft {
  list-style: none;
  padding: 0;
  margin: 0 0 18px;
}
.binding-draft li {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 18px 0;
  border-bottom: 1px solid #e5eaf1;
}
.binding-priority {
  font-size: 19px;
  color: #94a3b8;
  font-variant-numeric: tabular-nums;
}
.binding-description {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.binding-state {
  flex-shrink: 0;
}
.binding-controls {
  flex-shrink: 0;
}
.binding-controls button {
  padding: 5px 8px;
  min-height: 32px;
  font-size: 13px;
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
