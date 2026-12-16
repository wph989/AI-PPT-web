<template>
  <section
    class="space-y-4"
    aria-labelledby="feature-editor-title"
    :aria-busy="busy"
    @keydown.esc.stop="closeByEscape"
  >
    <div class="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
      <h2
        id="feature-editor-title"
        ref="heading"
        tabindex="-1"
        class="flex min-h-8 items-center text-base font-semibold tracking-tight text-foreground focus:outline-none"
      >
        {{ current?.name ?? translate('读取功能绑定') }}
      </h2>
      <Button
        v-if="dirty"
        variant="outline"
        size="sm"
        type="button"
        :disabled="guarded"
        :title="guarded ? translate('保存结果确认后才能放弃更改') : undefined"
        @click="discard"
      >
        {{ translate('放弃未保存更改') }}
      </Button>
    </div>

    <Alert v-if="error" tone="error" class="my-0">{{ error }}</Alert>
    <Alert v-if="notice" tone="info" live-role="status" class="my-0">{{ notice }}</Alert>

    <template v-if="current">
      <div
        class="flex flex-wrap items-center gap-3 rounded-xl bg-accent p-4 text-sm text-foreground"
      >
        <strong class="text-base">{{
          primaryModel
            ? translate('feature.primary', { name: primaryModel.modelName })
            : translate('feature.noPrimary')
        }}</strong>
        <Badge tone="brand">{{ translate('已保存 v') }}{{ current.revision }}</Badge>
        <span>{{ current.bindings.length }} {{ translate('个候选模型') }}</span>
      </div>

      <form class="feature-bindings space-y-4 pt-2" @submit.prevent="saveBindings">
        <div class="space-y-1">
          <h3 class="text-sm font-semibold text-foreground">{{ translate('候选模型顺序') }}</h3>
          <p class="text-[13px] text-muted-foreground">
            {{ translate('bindings.limit', { count: maxBindings }) }}
          </p>
        </div>

        <fieldset
          class="rounded-xl border border-border bg-card px-4 pb-4 pt-1 m-0"
          :disabled="locked || !canManage"
        >
          <FeatureBindingList v-model="draftBindings" />
          <FeatureModelPicker
            v-if="canManage"
            :require-tools="isAuthoring"
            :kind="modelKind"
            :workspace-id="workspaceId"
            :taken="takenIds"
            :full="draftBindings.length >= maxBindings"
            :disabled="locked || !canManage"
            @add="addBinding"
          />
        </fieldset>

        <!-- 草稿和未知写入需要与已保存值对照；干净配置使用上方候选列表即可。 -->
        <Accordion
          v-if="dirty || unknown"
          v-model="comparisonOpen"
          type="multiple"
          class="feature-comparison"
        >
          <AccordionItem value="compare" :title="translate('比较当前保存配置')">
            <div class="space-y-2 text-xs text-muted-foreground">
              <ol class="list-decimal pl-5 space-y-1">
                <li v-for="binding in current.bindings" :key="binding.modelId">
                  {{ binding.priority }} · {{ binding.modelName }} ·
                  {{ availabilityLabels[binding.availability] }}
                </li>
              </ol>
              <p>
                {{ translate('上限对照：候选') }} {{ current.failoverLimit }} →
                {{ budget.failoverLimit }}
                <template v-if="!isAuthoring">
                  {{ translate('· 总请求') }} {{ current.maxTotalRequests }} →
                  {{ budget.maxTotalRequests }}
                </template>
              </p>
              <p>
                {{ translate('当前草稿：')
                }}{{
                  draftBindings.map((binding) => binding.modelName).join(' → ') ||
                  translate('无候选')
                }}
              </p>
              <Alert v-if="unavailable.length" tone="warning" class="my-0">
                {{ translate('保存后会保留不可用项：')
                }}{{ unavailable.map((binding) => binding.modelName).join('、')
                }}{{ translate('。运行时会跳过，仍可移动或移除。') }}
              </Alert>
            </div>
          </AccordionItem>
        </Accordion>

        <div class="flex flex-wrap items-center gap-3">
          <Button
            v-if="canManage"
            size="sm"
            type="submit"
            :disabled="locked || !etag"
            :title="saveTitle"
          >
            {{ translate('保存完整绑定顺序') }}
          </Button>
          <span v-else class="text-xs text-muted-foreground">{{
            translate('当前仅可查看绑定。')
          }}</span>
        </div>
      </form>

      <form
        class="feature-budget grid items-end gap-x-4 gap-y-3 rounded-xl border border-border bg-background/70 p-4 sm:grid-cols-[minmax(0,1fr)_auto]"
        @submit.prevent="saveBudget"
      >
        <h3 class="sr-only">{{ translate('调用上限') }}</h3>
        <fieldset
          class="grid gap-4 border-0 p-0 m-0 sm:grid-cols-2"
          :disabled="locked || !canManage"
        >
          <FormField
            class="grid gap-1.5"
            :id="failoverId"
            :label="translate('最多尝试不同可用候选')"
          >
            <Input
              :id="failoverId"
              :model-value="budget.failoverLimit ?? ''"
              size="sm"
              class="max-w-[160px]"
              type="number"
              min="1"
              :max="maxBindings"
              required
              :disabled="locked || !canManage"
              @update:model-value="updateBudgetNumber('failoverLimit', $event)"
            />
          </FormField>
          <FormField
            v-if="!isAuthoring"
            class="grid gap-1.5"
            :id="totalReqId"
            :label="translate('逻辑调用请求总上限')"
          >
            <Input
              :id="totalReqId"
              :model-value="budget.maxTotalRequests ?? ''"
              size="sm"
              class="max-w-[160px]"
              type="number"
              min="1"
              max="20"
              required
              :disabled="locked || !canManage"
              @update:model-value="updateBudgetNumber('maxTotalRequests', $event)"
            />
          </FormField>
        </fieldset>
        <div v-if="canManage" class="flex justify-end">
          <Button size="sm" type="submit" :disabled="locked || !etag" :title="saveTitle">
            {{ translate('保存调用上限') }}
          </Button>
        </div>
        <p class="text-supporting text-muted-foreground sm:col-span-2">
          {{ translate('更改用于新任务。') }}
        </p>
      </form>

      <p
        v-if="featureKey === 'content_review' || featureKey === 'embedding'"
        class="rounded-xl border border-border bg-secondary px-4 py-2.5 text-xs leading-relaxed text-muted-foreground"
      >
        <template v-if="featureKey === 'content_review'">{{
          translate('实际画面检查还需图片输入能力。')
        }}</template>
        <template v-else-if="featureKey === 'embedding'">{{
          translate('向量候选必须通过同空间兼容验证。')
        }}</template>
      </p>
    </template>

    <div class="flex flex-wrap items-center gap-2 border-t border-border pt-4">
      <!-- 读取途中不置灰：置灰会让键盘焦点从这个核对入口上掉下去，重复点击由读取自己去重。 -->
      <Button
        ref="readButton"
        variant="outline"
        size="sm"
        type="button"
        :aria-disabled="busy"
        @click="editor.recover"
      >
        {{ recoverLabel }}
      </Button>
    </div>
  </section>
</template>
<script setup lang="ts">
import FormField from '@/components/ui/FormField.vue'
import { translate } from './messages'

import { computed, nextTick, onMounted, reactive, ref, useId, watch } from 'vue'
import type {
  AiBinding,
  AiBindingsInput,
  AiFeature,
  AiFeaturePatch,
  AiModel,
} from '@aippt/protocol/types'
import Accordion from '@/components/ui/Accordion.vue'
import AccordionItem from '@/components/ui/AccordionItem.vue'
import Alert from '@/components/ui/Alert.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Input from '@/components/ui/Input.vue'
import { api } from '../shared/api'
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
const primaryModel = computed(() =>
  current.value?.bindings.find((binding) => binding.availability === 'available')
)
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
  readButton = ref<InstanceType<typeof Button>>(),
  failoverId = useId(),
  totalReqId = useId(),
  comparisonOpen = ref<string[]>(['compare'])
const draftBindings = ref<AiBinding[]>([])
const budget = reactive({ failoverLimit: 3, maxTotalRequests: 6 })
function updateBudgetNumber(field: 'failoverLimit' | 'maxTotalRequests', raw: string) {
  const parsed = Number(raw)
  budget[field] = (raw === '' || Number.isNaN(parsed) ? '' : parsed) as unknown as number
}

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
  get noun() {
    return translate('功能')
  },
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
      ? translate('当前保存配置与本次请求一致。草稿已保留。')
      : translate('已读取当前保存配置，草稿已保留。请比较顺序和上限后再保存。')
  },
  // 打开功能时的读取不改变任何内容，列表不必跟着重读；核对未知结果或冲突之后的重读才通知。
  loaded(_, first) {
    if (!first) emit('changed')
  },
  texts: {
    get unknown() {
      return translate('结果尚未确认，请先读取当前功能核对。')
    },
    get conflict() {
      return translate('功能已被另一窗口修改。读取当前功能后比较，草稿会保留。')
    },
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
  !etag.value && !locked.value ? translate('请先读取当前功能，再保存') : undefined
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
  else if (!guarded.value)
    notice.value = translate('有未保存的更改：请先保存，或点击“放弃未保存更改”。')
}
// 放弃草稿：就地恢复成当前保存的配置，编辑器不关闭，也不必重新读取。
async function discard() {
  if (guarded.value || !current.value) return
  adopt(current.value)
  notice.value = translate('已放弃未保存的更改，恢复为当前保存的配置。')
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
        ? translate('完整绑定顺序已保存。调用上限草稿保留。')
        : translate('调用上限已保存。候选顺序草稿保留。')
      emit('changed')
    }
  )
  // 结果未知时表单整体置灰，刚才聚焦的保存按钮丢了焦点：交给核对入口。
  await nextTick()
  if (unknown.value && document.activeElement === document.body) readButton.value?.el?.focus()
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
