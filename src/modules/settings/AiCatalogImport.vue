<template>
  <section class="mt-5 space-y-4 border-t border-border pt-5" aria-labelledby="catalog-title">
    <div class="space-y-1">
      <h3 id="catalog-title" class="text-sm font-semibold text-foreground">
        {{ translate('拉取模型') }}
      </h3>
      <p class="text-[13px] leading-relaxed text-muted-foreground">
        {{
          translate(
            '供应商列表只提供模型标识。先勾选，再明确种类、API 模式和允许能力；新模型默认停用，不自动绑定。列表不可用时可到模型分区手动登记。'
          )
        }}
      </p>
    </div>

    <Alert v-if="error || pullError" tone="error" class="my-0">{{ error || pullError }}</Alert>
    <Alert v-if="notice" tone="info" live-role="status" class="my-0">{{ notice }}</Alert>
    <p v-if="!provider.enabled" class="text-[13px] text-muted-foreground">
      {{ translate('供应商已停用，启用并保存后才能拉取模型。') }}
    </p>

    <div>
      <Button
        variant="outline"
        size="sm"
        :disabled="halted || !provider.enabled"
        :title="blocked ? translate('供应商配置正在保存或等待核对，完成后才能拉取') : undefined"
        type="button"
        @click="pull"
      >
        {{
          pulling ? translate('正在拉取…') : loaded ? translate('重新拉取') : translate('拉取模型')
        }}
      </Button>
    </div>

    <div v-if="loaded" class="space-y-4">
      <p class="text-xs text-muted-foreground">
        {{ translate('catalog.loaded', { count: candidates.length }) }}
      </p>

      <FormField class="grid max-w-md gap-1.5" :id="filterId" :label="translate('筛选已拉取列表')">
        <Input
          :id="filterId"
          v-model="query"
          size="sm"
          clearable
          :disabled="halted"
          :placeholder="translate('模型标识或名称')"
        />
      </FormField>

      <fieldset
        class="catalog-candidates max-h-[min(42vh,400px)] divide-y divide-border overflow-y-auto rounded-xl border border-border bg-card p-0 m-0"
        :disabled="candidatesDisabled"
      >
        <div
          v-for="candidate in filtered"
          :key="candidate.modelKey"
          class="catalog-choice px-3.5 py-2.5 transition-colors hover:bg-secondary focus-within:bg-secondary"
        >
          <Checkbox
            class="w-full items-start"
            :model-value="drafts.has(candidate.modelKey)"
            :disabled="candidatesDisabled"
            @update:model-value="toggle(candidate)"
          >
            <span class="choice-title block min-w-0 break-words leading-snug">
              <span class="block text-sm font-medium text-foreground">
                {{ candidate.displayName ?? candidate.modelKey }}
              </span>
              <span
                v-if="candidate.displayName && candidate.displayName !== candidate.modelKey"
                class="mt-0.5 block font-mono text-xs text-muted-foreground break-all"
              >
                {{ candidate.modelKey }}
              </span>
            </span>
          </Checkbox>
        </div>
      </fieldset>

      <p v-if="!filtered.length" class="text-xs text-muted-foreground" role="status">
        {{ candidates.length ? translate('没有匹配的模型。') : translate('供应商尚未返回模型。') }}
      </p>

      <LoadMoreButton v-if="cursor" :disabled="halted" @click="more">{{
        translate('拉取更多')
      }}</LoadMoreButton>

      <form v-if="canManage && selected.length" class="space-y-4" @submit.prevent="submit">
        <fieldset class="space-y-4 border-0 p-0 m-0" :disabled="halted">
          <Accordion v-model="expandedDrafts" type="multiple">
            <AccordionItem
              v-for="(draft, draftIndex) in selected"
              :key="draft.modelKey"
              :value="draft.modelKey"
              :title="draft.modelKey"
              class="catalog-config"
            >
              <div class="space-y-4 pt-1">
                <div class="grid gap-3 sm:grid-cols-3">
                  <FormField
                    class="grid gap-1.5"
                    :id="draftFieldId(draftIndex, 'name')"
                    :label="translate('展示名称')"
                  >
                    <Input
                      :id="draftFieldId(draftIndex, 'name')"
                      v-model="draft.displayName"
                      size="sm"
                      required
                      maxlength="100"
                      :disabled="halted"
                    />
                  </FormField>
                  <FormField
                    class="grid gap-1.5"
                    :id="draftFieldId(draftIndex, 'kind')"
                    :label="translate('模型种类')"
                  >
                    <Select
                      :id="draftFieldId(draftIndex, 'kind')"
                      v-model="draft.kind"
                      size="sm"
                      class="w-full"
                      :options="kindOptions"
                      :placeholder="translate('请选择，不按名称推断')"
                      :disabled="halted"
                      @change="resetKind(draft)"
                    />
                  </FormField>
                  <FormField
                    class="grid gap-1.5"
                    :id="draftFieldId(draftIndex, 'mode')"
                    :label="translate('API 模式')"
                  >
                    <Select
                      :id="draftFieldId(draftIndex, 'mode')"
                      v-model="draft.apiMode"
                      size="sm"
                      class="w-full"
                      :options="modeOptions(draft.kind)"
                      :placeholder="translate('请选择模式')"
                      :disabled="halted"
                    />
                  </FormField>
                </div>
                <CheckboxGroup
                  :model-value="draft.capabilities"
                  :options="capabilityOptions(draft.kind)"
                  :aria-label="translate('{value1} 允许能力', { value1: draft.modelKey })"
                  :disabled="halted"
                  class="flex-row flex-wrap gap-x-4 gap-y-2"
                  @update:model-value="draft.capabilities = $event as Draft['capabilities']"
                />
                <p class="text-xs text-muted-foreground">
                  {{
                    translate(
                      '所选能力只登记允许声明，保存不会发起收费测试；参数可在模型分区继续设置。'
                    )
                  }}
                </p>
              </div>
            </AccordionItem>
          </Accordion>

          <Checkbox v-model="confirmed" :disabled="halted">
            {{ translate('已核对所选模型的种类、API 模式和允许能力') }}
          </Checkbox>
        </fieldset>

        <div>
          <Button :disabled="halted || !confirmed || !activeEtag" type="submit" size="sm">
            {{ translate('导入所选模型（默认停用）') }}
          </Button>
        </div>
      </form>

      <p v-if="!canManage" class="text-xs text-muted-foreground">
        {{ translate('当前可拉取模型列表，没有导入权限。') }}
      </p>
    </div>

    <div v-if="unknown || conflict" class="flex flex-wrap items-center gap-2 pt-1">
      <Button
        variant="outline"
        size="sm"
        :disabled="busy || blocked"
        type="button"
        @click="unknown ? replay() : refreshProvider()"
      >
        {{ unknown ? translate('核对原导入结果') : translate('读取供应商并保留勾选') }}
      </Button>
    </div>
  </section>
</template>
<script setup lang="ts">
import FormField from '@/components/ui/FormField.vue'
import { translate } from './messages'

import { computed, onMounted, ref, useId, watch } from 'vue'
import { publicValidator } from '@aippt/protocol/validate'
import type {
  AiImportInput,
  AiImportModel,
  AiImportResult,
  AiProvider,
  AiRemoteModel,
  AiRemoteModelList,
} from '@aippt/protocol/types'
import Accordion from '@/components/ui/Accordion.vue'
import AccordionItem from '@/components/ui/AccordionItem.vue'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Checkbox from '@/components/ui/Checkbox.vue'
import CheckboxGroup from '@/components/ui/CheckboxGroup.vue'
import Input from '@/components/ui/Input.vue'
import Select from '@/components/ui/Select.vue'
import { api } from '../shared/api'
import { useAppendList } from '../shared/cursor-list'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import { activeKindLabels, capabilityLabels } from './ai-labels'
import { importCapabilities, importModesFor } from './ai-model-kinds'
import { useGuardedWrite } from './guarded-write'

const props = defineProps<{
  provider: AiProvider
  etag: string | null
  workspaceId: string | null
  canManage: boolean
  /** 宿主的配置正在保存或待核对：期间不拉取也不导入。 */
  blocked: boolean
}>()
const emit = defineEmits<{
  /** 导入请求在途或结果待核对：宿主据此锁住关闭。拉取目录、重读供应商是只读请求，不算。 */
  pending: [boolean]
  imported: []
  refreshed: [AiProvider, string | null]
}>()
interface Draft {
  modelKey: string
  displayName: string
  kind: AiImportModel['kind'] | ''
  apiMode: AiImportModel['apiMode'] | ''
  capabilities: AiImportModel['capabilities']
}
interface ImportCommand {
  body: AiImportInput
  key: string
  etag: string
}

const unknownText = () =>
  translate('导入结果尚未确认。请用原请求核对；权限拒绝不能证明原导入没有提交。')
// 代理超时或限流时导入仍可能已经提交：核对沿用原来的键、版本和正文。
const writes = useGuardedWrite<ImportCommand>({
  get unknown() {
    return unknownText()
  },
  get conflict() {
    return translate('供应商已修改，勾选和配置保留。读取当前供应商后再确认。')
  },
  get denied() {
    return unknownText()
  },
})
const { saving: importing, unknown, error } = writes
const refreshing = ref(false),
  conflict = ref(false),
  loaded = ref(false),
  notice = ref(''),
  query = ref(''),
  confirmed = ref(false)
const drafts = ref(new Map<string, Draft>()),
  activeEtag = ref(props.etag)
const scope = () => (props.workspaceId ? { workspaceId: props.workspaceId } : {})
const {
  items: candidates,
  busy: pulling,
  error: pullError,
  nextCursor: cursor,
  reload,
  more: readMore,
} = useAppendList<AiRemoteModel>({
  canRead: () => true,
  key: (candidate) => candidate.modelKey,
  get failureText() {
    return translate('拉取模型失败')
  },
  async read(after) {
    const params = new URLSearchParams({ limit: '20' })
    if (after) params.set('cursor', after)
    return (
      await api.request<AiRemoteModelList>(
        `/ai/providers/${props.provider.id}/remote-models?${params}`,
        { schema: 'AiRemoteModelList', ...scope() }
      )
    ).data
  },
})
const filterId = useId(),
  fieldIdPrefix = useId(),
  draftFieldId = (index: number, field: string) => `${fieldIdPrefix}-${index}-${field}`,
  expandedDrafts = ref<string[]>([])
const busy = computed(() => pulling.value || refreshing.value || importing.value)
/** 此刻不能操作目录和勾选：有请求在途、导入结果待核对，或宿主占用。 */
const halted = computed(() => busy.value || unknown.value || props.blocked)
const candidatesDisabled = computed(() => halted.value || !props.canManage)
const selected = computed(() => [...drafts.value.values()])
const kindOptions = computed(() =>
  Object.entries(activeKindLabels).map(([value, label]) => ({
    label,
    value: value as AiImportModel['kind'],
  }))
)
const modeOptions = (kind: Draft['kind']) =>
  importModesFor(props.provider.protocol, kind).map((mode) => ({
    label: mode,
    value: mode as AiImportModel['apiMode'],
  }))
const capabilityOptions = (kind: Draft['kind']) =>
  importCapabilities(kind).map((capability) => ({
    label: capabilityLabels[capability],
    value: capability,
  }))
const filtered = computed(() => {
  const keyword = query.value.trim().toLowerCase()
  return candidates.value.filter((candidate) =>
    ((candidate.displayName ?? '') + candidate.modelKey).toLowerCase().includes(keyword)
  )
})
watch([importing, unknown], () => emit('pending', importing.value || unknown.value))
watch(
  () => props.etag,
  (value) => {
    if (!unknown.value) activeEtag.value = value
  }
)
// 勾选或配置一有改动，上一次的“已核对”就不再成立。
watch(
  drafts,
  () => {
    confirmed.value = false
  },
  { deep: true }
)
function resetKind(draft: Draft) {
  draft.apiMode = ''
  draft.capabilities = []
}
function toggle(candidate: AiRemoteModel) {
  if (drafts.value.has(candidate.modelKey)) {
    drafts.value.delete(candidate.modelKey)
    expandedDrafts.value = expandedDrafts.value.filter((key) => key !== candidate.modelKey)
  } else if (selected.value.length < 100) {
    drafts.value.set(candidate.modelKey, {
      modelKey: candidate.modelKey,
      displayName: (candidate.displayName ?? candidate.modelKey).slice(0, 100),
      kind: '',
      apiMode: '',
      capabilities: [],
    })
    if (!expandedDrafts.value.includes(candidate.modelKey)) {
      expandedDrafts.value.push(candidate.modelKey)
    }
  } else error.value = translate('一次最多勾选100个模型。')
}
async function pull() {
  if (halted.value) return
  error.value = ''
  notice.value = ''
  await reload()
  if (pullError.value) return
  loaded.value = true
  query.value = ''
  // 手填的配置保留，但新目录不能沿用上一次确认。
  confirmed.value = false
}
async function more() {
  if (halted.value) return
  error.value = ''
  notice.value = ''
  await readMore()
}
async function refreshProvider() {
  if (busy.value || props.blocked) return
  refreshing.value = true
  error.value = ''
  pullError.value = ''
  try {
    const saved = await api.request<AiProvider>(`/ai/providers/${props.provider.id}`, {
      schema: 'AiProvider',
      ...scope(),
    })
    activeEtag.value = saved.etag
    conflict.value = false
    emit('refreshed', saved.data, saved.etag)
    notice.value = translate('已读取供应商，勾选和配置保留。请重新核对后再导入。')
    confirmed.value = false
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : translate('供应商读取失败')
  } finally {
    refreshing.value = false
  }
}
async function send(command: ImportCommand) {
  if (busy.value || props.blocked || !props.canManage) return
  notice.value = ''
  pullError.value = ''
  const outcome = await writes.send(
    command,
    () =>
      api.request<AiImportResult>(`/ai/providers/${props.provider.id}/imports`, {
        method: 'POST',
        schema: 'AiImportResult',
        body: command.body,
        idempotencyKey: command.key,
        etag: command.etag,
        ...scope(),
      }),
    true
  )
  if (outcome.state === 'done') {
    const { created, skippedModelKeys } = outcome.result.data
    notice.value = translate(
      '已确认导入：新建 {value1} 个停用模型，跳过 {value2} 个已有标识。未自动绑定。',
      { value1: created.length, value2: skippedModelKeys.length }
    )
    conflict.value = false
    confirmed.value = false
    drafts.value = new Map()
    expandedDrafts.value = []
    emit('imported')
  } else if (outcome.state === 'rejected') {
    conflict.value = outcome.status === 412
    if (conflict.value) {
      activeEtag.value = null
      confirmed.value = false
    }
  }
}
async function submit() {
  if (halted.value || !props.canManage || !confirmed.value || !activeEtag.value) return
  const body = {
    models: selected.value.map((draft) => ({ ...draft, capabilities: [...draft.capabilities] })),
  }
  if (publicValidator.check('AiImportInput', body).length) {
    error.value = translate('请为每个模型明确种类、模式和完整的必需能力。')
    return
  }
  await send({ body: body as AiImportInput, key: crypto.randomUUID(), etag: activeEtag.value })
}
async function replay() {
  const held = writes.pending.value
  if (held) await send(held)
}
// 列表里的入口就是拉取动作：打开后直接读取，失败时在同一面板重试。停用的供应商服务端不允许拉取，不发请求。
onMounted(() => {
  if (props.provider.enabled) void pull()
})
</script>
