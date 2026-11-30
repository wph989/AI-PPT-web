<template>
  <section
    class="ai-editor feature-editor"
    aria-labelledby="feature-editor-title"
    :aria-busy="busy"
    @keydown.esc.stop="closeByEscape"
  >
    <div class="editor-topline">
      <h2 id="feature-editor-title" ref="heading" tabindex="-1">
        {{ current?.name ?? '读取功能绑定' }}
      </h2>
      <ElButton
        v-if="dirty"
        native-type="button"
        :disabled="guarded"
        :title="guarded ? '保存结果确认后才能放弃更改' : undefined"
        @click="discard"
      >
        放弃未保存更改
      </ElButton>
    </div>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="notice" class="design-notice" role="status">{{ notice }}</p>
    <template v-if="current">
      <p class="muted">{{ current.description }}</p>
      <div class="feature-status-line">
        <span class="design-pill">已保存 v{{ current.revision }}</span>
        <span>{{ current.bindings.length }} 个候选模型</span>
      </div>
      <SurfaceCard as="form" variant="inline" class="feature-budget" @submit.prevent="saveBudget">
        <h3 class="sr-only">调用上限</h3>
        <p class="muted">
          {{
            isAuthoring
              ? '整稿创作的请求总量和执行期限由“Agent 预算”统一设置。这里设置候选范围与顺序，保存后用于新任务。'
              : '分别保存上限和候选顺序。新调用固定预算，重试和未知请求计入总数。'
          }}
        </p>
        <fieldset :disabled="locked || !canManage">
          <label
            >最多尝试不同可用候选<input
              v-model.number="budget.failoverLimit"
              type="number"
              min="1"
              :max="maxBindings"
              required /></label
          ><label v-if="!isAuthoring"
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
            v-if="canManage"
            type="primary"
            native-type="submit"
            :disabled="locked || !etag"
            :title="saveTitle"
          >
            保存调用上限
          </ElButton>
        </div>
      </SurfaceCard>
      <form class="feature-bindings" @submit.prevent="saveBindings">
        <h3>候选模型顺序</h3>
        <p class="muted">
          优先级从上到下。最多{{ maxBindings }}个候选，可移除全部绑定；完整顺序一次保存。
        </p>
        <fieldset :disabled="locked || !canManage">
          <FeatureBindingList v-model="draftBindings" />
          <FeatureModelPicker
            v-if="canManage"
            :kind="modelKind"
            :workspace-id="workspaceId"
            :taken="takenIds"
            :full="draftBindings.length >= maxBindings"
            @add="addBinding"
          />
        </fieldset>
        <!-- 草稿和未知写入需要与已保存值对照；干净配置使用上方候选列表即可。 -->
        <details v-if="dirty || unknown" open class="feature-comparison">
          <summary>比较当前保存配置</summary>
          <ol>
            <li v-for="binding in current.bindings" :key="binding.modelId">
              {{ binding.priority }} · {{ binding.modelName }} ·
              {{ availabilityLabels[binding.availability] }}
            </li>
          </ol>
          <p>
            上限对照：候选 {{ current.failoverLimit }} → {{ budget.failoverLimit }}
            <template v-if="!isAuthoring">
              · 总请求 {{ current.maxTotalRequests }} → {{ budget.maxTotalRequests }}</template
            >
          </p>
          <p>
            当前草稿：{{
              draftBindings.map((binding) => binding.modelName).join(' → ') || '无候选'
            }}
          </p>
          <p v-if="unavailable.length" class="binding-warning">
            保存后会保留不可用项：{{
              unavailable.map((binding) => binding.modelName).join('、')
            }}。运行时会跳过，仍可移动或移除。
          </p>
        </details>
        <div class="editor-actions">
          <ElButton
            v-if="canManage"
            type="primary"
            native-type="submit"
            :disabled="locked || !etag"
            :title="saveTitle"
          >
            保存完整绑定顺序</ElButton
          ><span v-else class="muted">当前仅可查看绑定。</span>
        </div>
      </form>
      <p class="design-notice">
        保存绑定不会调用模型或自动收费测试。
        <template v-if="featureKey === 'content_review'">实际画面检查还需图片输入能力。</template>
        <template v-else-if="featureKey === 'embedding'">向量候选必须通过同空间兼容验证。</template>
      </p>
    </template>
    <div class="editor-actions">
      <!-- 读取途中不置灰：置灰会让键盘焦点从这个核对入口上掉下去，重复点击由读取自己去重。 -->
      <button ref="readButton" type="button" :aria-disabled="busy" @click="editor.recover">
        {{ recoverLabel }}
      </button>
    </div>
  </section>
</template>
<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { ElButton } from 'element-plus'
import type {
  AiBinding,
  AiBindingsInput,
  AiFeature,
  AiFeaturePatch,
  AiModel,
} from '@aippt/protocol/types'
import { api } from '../shared/api'
import SurfaceCard from '../ui/SurfaceCard.vue'
import { useAiAccess } from './ai-access'
import { availabilityLabels } from './ai-labels'
import FeatureBindingList from './FeatureBindingList.vue'
import FeatureModelPicker from './FeatureModelPicker.vue'
import { useResourceEditor } from './resource-editor'

/**
 * 一项功能的候选模型顺序和调用上限。两张表单各存各的：保存其中一张，另一张的草稿原样保留。
 * 父级按功能和范围给它不同的 key，所以一个实例只对应一项功能。
 */
const props = defineProps<{
  featureKey: AiFeature['key']
  workspaceId: string | null
  actions: string[]
}>()
const emit = defineEmits<{
  close: []
  /** 保存值有变化，或核对之后重新读到了保存值：功能列表需要重读。 */
  changed: []
  /** 有未保存的更改、保存在途或结果待核对：期间不能切换功能、页签和范围。 */
  locked: [boolean]
}>()
type Command =
  { kind: 'bindings'; body: AiBindingsInput } | { kind: 'budget'; body: AiFeaturePatch }

const maxBindings = 10
// 整稿创作的请求总量由“Agent 预算”管，这里不设。
const isAuthoring = props.featureKey === 'conversation'
const modelKind: AiModel['kind'] =
  props.featureKey === 'embedding'
    ? 'embedding'
    : props.featureKey === 'rerank'
      ? 'rerank'
      : 'language'
const path = `/ai/features/${props.featureKey}`
const scope = () => (props.workspaceId ? { workspaceId: props.workspaceId } : {})

const access = useAiAccess(() => props.actions)
const heading = ref<HTMLElement>(),
  readButton = ref<HTMLButtonElement>()
const draftBindings = ref<AiBinding[]>([])
const budget = reactive({ failoverLimit: 3, maxTotalRequests: 6 })

const copy = (bindings: AiBinding[]) => bindings.map((binding) => ({ ...binding }))
const limitsOf = (feature: AiFeature) => ({
  failoverLimit: feature.failoverLimit,
  maxTotalRequests: feature.maxTotalRequests,
})
function adopt(feature: AiFeature) {
  draftBindings.value = copy(feature.bindings)
  Object.assign(budget, limitsOf(feature))
}
/** 读到的保存值是不是就是这次发出的内容。 */
function matches(feature: AiFeature, held: Command | null) {
  if (held?.kind === 'bindings')
    return (
      JSON.stringify(feature.bindings.map(({ modelId, priority }) => ({ modelId, priority }))) ===
      JSON.stringify(held.body.bindings)
    )
  if (held?.kind === 'budget')
    return (
      feature.failoverLimit === held.body.failoverLimit &&
      (held.body.maxTotalRequests === undefined ||
        feature.maxTotalRequests === held.body.maxTotalRequests)
    )
  return false
}
const editor = useResourceEditor<AiFeature, Command>({
  noun: '功能',
  read: () => api.request<AiFeature>(path, { schema: 'AiFeature', ...scope() }),
  adopt,
  reread(feature, held) {
    // 顺序和增删是用户的草稿，原样保留；名称、可用性和重试次数由服务器决定，跟着保存值刷新，
    // 否则候选列表会和“当前保存配置”的对照互相矛盾。
    const latest = new Map(feature.bindings.map((binding) => [binding.modelId, binding]))
    draftBindings.value = draftBindings.value.map((binding) => {
      const saved = latest.get(binding.modelId)
      return saved ? { ...saved, priority: binding.priority } : binding
    })
    return matches(feature, held)
      ? '当前保存配置与本次请求一致。草稿已保留。'
      : '已读取当前保存配置，草稿已保留。请比较顺序和上限后再保存。'
  },
  // 打开功能时的读取不改变任何内容，列表不必跟着重读；核对未知结果或冲突之后的重读才通知。
  loaded(_, first) {
    if (!first) emit('changed')
  },
  texts: {
    unknown: '结果尚未确认，请先读取当前功能核对。',
    conflict: '功能已被另一窗口修改。读取当前功能后比较，草稿会保留。',
  },
  close: () => emit('close'),
})
const { current, etag, busy, unknown, error, notice, locked, guarded, recoverLabel } = editor

const canManage = computed(() => access.owns(current.value?.ownerId, !!props.workspaceId))
const dirty = computed(() => {
  const saved = current.value
  return (
    !!saved &&
    (budget.failoverLimit !== saved.failoverLimit ||
      (!isAuthoring && budget.maxTotalRequests !== saved.maxTotalRequests) ||
      draftBindings.value.length !== saved.bindings.length ||
      draftBindings.value.some(
        (binding, index) => binding.modelId !== saved.bindings[index].modelId
      ))
  )
})
const takenIds = computed(() => draftBindings.value.map((binding) => binding.modelId))
const unavailable = computed(() =>
  draftBindings.value.filter((binding) => binding.availability !== 'available')
)
const saveTitle = computed(() =>
  !etag.value && !locked.value ? '请先读取当前功能，再保存' : undefined
)
// 读取功能和候选模型是只读请求，不锁。
watch(
  () => dirty.value || guarded.value,
  (value) => emit('locked', value),
  { immediate: true }
)

function addBinding(model: AiModel) {
  if (draftBindings.value.length >= maxBindings) return
  draftBindings.value = [
    ...draftBindings.value,
    {
      modelId: model.id,
      modelName: model.displayName,
      providerName: model.providerName,
      priority: draftBindings.value.length + 1,
      extraRetries: model.extraRetries,
      source: 'workspace',
      availability: model.availability,
    },
  ]
}
// Esc 只关闭没有改动的编辑器；有未保存更改时须用“放弃未保存更改”明确放弃。
function closeByEscape(event: KeyboardEvent) {
  // 输入法选字时的 Esc 只是取消候选词。
  if (event.isComposing) return
  if (!dirty.value) editor.close()
  else if (!guarded.value) notice.value = '有未保存的更改：请先保存，或点击“放弃未保存更改”。'
}
// 放弃草稿：就地恢复成当前保存的配置，编辑器不关闭，也不必重新读取。
async function discard() {
  if (guarded.value || !current.value) return
  adopt(current.value)
  notice.value = '已放弃未保存的更改，恢复为当前保存的配置。'
  // 按钮随草稿一起消失，焦点交回标题。
  await nextTick()
  heading.value?.focus()
}
async function send(command: Command) {
  const version = etag.value
  if (!version || !canManage.value || unknown.value) return
  const bindings = command.kind === 'bindings'
  await editor.write(
    command,
    () =>
      api.request<AiFeature>(bindings ? `${path}/bindings` : path, {
        method: bindings ? 'PUT' : 'PATCH',
        body: command.body,
        etag: version,
        schema: 'AiFeature',
        ...scope(),
      }),
    (saved) => {
      editor.replace(saved.data, saved.etag)
      if (bindings) draftBindings.value = copy(saved.data.bindings)
      else Object.assign(budget, limitsOf(saved.data))
      notice.value = bindings
        ? '完整绑定顺序已保存。调用上限草稿保留。'
        : '调用上限已保存。候选顺序草稿保留。'
      emit('changed')
    }
  )
  // 结果未知时表单整体置灰，刚才聚焦的保存按钮丢了焦点：交给核对入口。
  await nextTick()
  if (unknown.value && document.activeElement === document.body) readButton.value?.focus()
}
const saveBindings = () =>
  send({
    kind: 'bindings',
    body: {
      bindings: draftBindings.value.map((binding, index) => ({
        modelId: binding.modelId,
        priority: index + 1,
      })),
    },
  })
const saveBudget = () =>
  send({
    kind: 'budget',
    body: isAuthoring ? { failoverLimit: budget.failoverLimit } : { ...budget },
  })
onMounted(() => void editor.load(true))
</script>
<style scoped>
.editor-topline {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 16px;
  margin-bottom: 8px;
  border-bottom: 1px solid #e1e7ef;
}
.editor-topline h2 {
  /* 标题行按控件高度留位：出现未保存更改时“放弃”按钮才显示，下面的内容不跟着跳动。 */
  display: flex;
  align-items: center;
  min-height: var(--el-component-size);
  margin: 0;
}
.feature-status-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 14px;
  margin: 14px 0 4px;
  color: var(--el-text-color-secondary);
  font-size: 13px;
}
.feature-budget {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: end;
  gap: 10px 18px;
  margin-top: 20px;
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
.feature-budget input {
  max-width: 150px;
}
.feature-budget .editor-actions {
  /* 卡片里的保存按钮和输入框同一行，不带表单底部操作行的分隔线和留白。 */
  margin: 0;
  padding: 0;
  border: 0;
}
.feature-bindings {
  margin-top: 24px;
}
.feature-bindings > h3 {
  font-size: 21px;
}
.feature-bindings > fieldset {
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
  background: #fff;
  padding: 0 18px 18px;
}
.feature-comparison {
  margin-top: 18px;
  padding: 16px 18px;
  background: #fff;
  border: 1px dashed var(--el-border-color);
  border-radius: 6px;
  font-size: 13px;
}
.binding-warning {
  padding: 12px;
  border: 1px solid #edddbe;
  border-radius: 6px;
  color: var(--el-color-warning);
  background: #fff9ee;
}
</style>
