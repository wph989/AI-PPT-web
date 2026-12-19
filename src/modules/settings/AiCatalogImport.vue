<template>
  <section class="space-y-3.5" aria-labelledby="catalog-title">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-2">
        <h3 id="catalog-title" class="text-[14px] font-semibold text-foreground">
          {{ translate('远程模型目录') }}
        </h3>
        <Badge v-if="loaded" tone="neutral" class="tabular-nums">
          {{ candidates.length }} {{ translate('项') }}
        </Badge>
        <Badge v-if="selected.length" tone="brand" class="tabular-nums">
          {{ translate('已选') }} {{ selected.length }}
        </Badge>
      </div>
      <div class="flex items-center gap-2">
        <Button
          v-if="canManage && pagedCandidates.length"
          variant="ghost"
          size="sm"
          type="button"
          :disabled="candidatesDisabled"
          @click="toggleCurrentPage"
        >
          {{ allPageSelected ? translate('取消本页') : translate('全选本页') }}
        </Button>
        <Button
          v-if="selected.length"
          variant="ghost"
          size="sm"
          type="button"
          :disabled="halted"
          @click="clearSelection"
        >
          {{ translate('清空已选') }}
        </Button>
        <Button
          variant="outline"
          size="sm"
          :disabled="halted || !provider.enabled"
          :title="blocked ? translate('服务商配置正在保存，完成后可拉取') : undefined"
          type="button"
          @click="pull"
        >
          <RefreshCw :class="['size-3.5', pulling ? 'animate-spin' : '']" aria-hidden="true" />
          {{ pulling ? translate('拉取中…') : translate('重新拉取') }}
        </Button>
      </div>
    </div>

    <Alert v-if="error || pullError" tone="error" class="my-0">{{ error || pullError }}</Alert>
    <Alert v-if="notice" tone="info" live-role="status" class="my-0">{{ notice }}</Alert>
    <Alert v-if="!provider.enabled" tone="warning" class="my-0">
      {{ translate('当前服务商已停用，启用后即可拉取远程模型。') }}
    </Alert>

    <div v-if="loaded || pulling" class="space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2.5">
        <div class="relative min-w-[220px] flex-1 max-w-[360px]">
          <Search
            class="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            :id="filterId"
            v-model="query"
            size="sm"
            clearable
            class="pl-8"
            :disabled="halted"
            :aria-label="translate('搜索远程模型')"
            :placeholder="translate('搜索模型 ID 或名称…')"
          />
        </div>
        <div
          class="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-secondary/60 p-0.5"
          role="group"
          :aria-label="translate('模型分类筛选')"
        >
          <button
            v-for="pill in categoryPills"
            :key="pill.value"
            type="button"
            :aria-pressed="category === pill.value"
            :class="[
              'inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2.5 text-[12px] font-medium transition-colors',
              category === pill.value
                ? 'bg-card text-foreground shadow-2xs'
                : 'text-muted-foreground hover:text-foreground',
            ]"
            @click="setCategory(pill.value)"
          >
            <span>{{ pill.label }}</span>
            <span class="font-mono text-[11px] text-muted-foreground tabular-nums">
              {{ pill.count }}
            </span>
          </button>
        </div>
      </div>

      <div class="overflow-hidden rounded-lg border border-border bg-card">
        <div
          v-if="pulling && !candidates.length"
          class="px-4 py-10 text-center text-[13px] text-muted-foreground"
          role="status"
        >
          {{ translate('正在拉取全量远程模型列表…') }}
        </div>
        <div
          v-else-if="!filtered.length"
          class="px-4 py-10 text-center text-[13px] text-muted-foreground"
          role="status"
        >
          {{
            candidates.length ? translate('没有匹配的模型。') : translate('服务商未返回可用模型。')
          }}
        </div>
        <div v-else class="divide-y divide-border">
          <div
            v-for="entry in pagedCandidates"
            :key="entry.candidate.modelKey"
            class="transition-colors hover:bg-secondary/50"
          >
            <div class="flex items-center justify-between gap-3 px-3.5 py-2.5">
              <div class="flex min-w-0 flex-1 items-center gap-3">
                <Checkbox
                  :model-value="drafts.has(entry.candidate.modelKey)"
                  :disabled="candidatesDisabled || entry.alreadyImported"
                  :aria-label="entry.candidate.modelKey"
                  @update:model-value="toggle(entry.candidate)"
                />
                <div
                  class="min-w-0 flex-1 cursor-pointer select-none"
                  @click="!candidatesDisabled && !entry.alreadyImported && toggle(entry.candidate)"
                >
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="font-mono text-[13px] font-medium break-all text-foreground">
                      {{ entry.candidate.modelKey }}
                    </span>
                    <span
                      v-if="
                        entry.candidate.displayName &&
                        entry.candidate.displayName !== entry.candidate.modelKey
                      "
                      class="truncate text-[12px] text-muted-foreground"
                    >
                      {{ entry.candidate.displayName }}
                    </span>
                  </div>
                </div>
              </div>

              <div class="flex shrink-0 items-center gap-1.5">
                <Badge v-if="entry.alreadyImported" tone="neutral">
                  {{ translate('已添加') }}
                </Badge>
                <template v-else>
                  <Badge tone="neutral">{{ kindLabels[activeDraftOf(entry).kind] }}</Badge>
                  <Badge
                    v-if="activeDraftOf(entry).capabilities.includes('image_input')"
                    tone="brand"
                  >
                    {{ translate('视觉') }}
                  </Badge>
                  <Badge
                    v-if="activeDraftOf(entry).capabilities.includes('tool_calling')"
                    tone="neutral"
                  >
                    {{ translate('工具') }}
                  </Badge>
                  <Button
                    v-if="canManage && drafts.has(entry.candidate.modelKey)"
                    variant="ghost"
                    size="icon-xs"
                    type="button"
                    :aria-expanded="expandedKey === entry.candidate.modelKey"
                    :aria-label="
                      translate('微调 {value1} 参数', { value1: entry.candidate.modelKey })
                    "
                    :title="translate('微调种类与能力')"
                    @click="toggleExpand(entry.candidate.modelKey)"
                  >
                    <SlidersHorizontal class="size-3.5" aria-hidden="true" />
                  </Button>
                </template>
              </div>
            </div>

            <div
              v-if="
                expandedKey === entry.candidate.modelKey && drafts.get(entry.candidate.modelKey)
              "
              class="border-t border-border/70 bg-secondary/40 px-4 py-3 space-y-3"
            >
              <div class="grid gap-3 sm:grid-cols-3">
                <FormField
                  class="grid gap-1"
                  :id="`${fieldIdPrefix}-name`"
                  :label="translate('展示名称')"
                >
                  <Input
                    :id="`${fieldIdPrefix}-name`"
                    v-model="drafts.get(entry.candidate.modelKey)!.displayName"
                    size="sm"
                    maxlength="100"
                    :disabled="halted"
                  />
                </FormField>
                <FormField
                  class="grid gap-1"
                  :id="`${fieldIdPrefix}-kind`"
                  :label="translate('模型种类')"
                >
                  <Select
                    :id="`${fieldIdPrefix}-kind`"
                    v-model="drafts.get(entry.candidate.modelKey)!.kind"
                    size="sm"
                    class="w-full"
                    :options="kindOptions"
                    :disabled="halted"
                    @change="onDraftKindChange(drafts.get(entry.candidate.modelKey)!)"
                  />
                </FormField>
                <FormField
                  class="grid gap-1"
                  :id="`${fieldIdPrefix}-mode`"
                  :label="translate('API 模式')"
                >
                  <Select
                    :id="`${fieldIdPrefix}-mode`"
                    v-model="drafts.get(entry.candidate.modelKey)!.apiMode"
                    size="sm"
                    class="w-full"
                    :options="modeOptions(drafts.get(entry.candidate.modelKey)!.kind)"
                    :disabled="halted"
                  />
                </FormField>
              </div>
              <CheckboxGroup
                :model-value="drafts.get(entry.candidate.modelKey)!.capabilities"
                :options="capabilityOptions(drafts.get(entry.candidate.modelKey)!.kind)"
                :aria-label="translate('{value1} 允许能力', { value1: entry.candidate.modelKey })"
                :disabled="halted"
                class="flex-row flex-wrap gap-x-4 gap-y-1.5"
                @update:model-value="
                  drafts.get(entry.candidate.modelKey)!.capabilities =
                    $event as Draft['capabilities']
                "
              />
            </div>
          </div>
        </div>
      </div>

      <ClientPager
        v-if="filtered.length"
        id="aicatalog-page-size"
        v-model:page="page"
        v-model:size="pageSize"
        :total="filtered.length"
        :selected-count="selected.length"
        :disabled="halted"
      />

      <div
        v-if="canManage"
        class="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3"
      >
        <label class="inline-flex cursor-pointer items-center gap-2 text-[13px] text-foreground">
          <Switch v-model="importEnabled" :disabled="halted" />
          <span>{{ translate('导入后立即启用') }}</span>
        </label>
        <div class="flex flex-wrap items-center gap-2">
          <Button
            v-if="unknown || conflict"
            variant="outline"
            size="sm"
            :disabled="busy || blocked"
            type="button"
            @click="unknown ? replay() : refreshProvider()"
          >
            {{ unknown ? translate('核对原导入结果') : translate('同步最新状态') }}
          </Button>
          <Button
            size="sm"
            :disabled="halted || !selected.length || !activeEtag"
            type="button"
            @click="submit"
          >
            {{
              importing
                ? translate('正在导入…')
                : importEnabled
                  ? translate('导入并启用 ({count})', { count: selected.length })
                  : translate('导入所选 ({count})', { count: selected.length })
            }}
          </Button>
        </div>
      </div>
      <p v-else class="text-xs text-muted-foreground">
        {{ translate('当前账号仅可浏览模型目录，无导入权限。') }}
      </p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, useId, watch } from 'vue'
import { RefreshCw, Search, SlidersHorizontal } from '@lucide/vue'
import { publicValidator } from '@aippt/protocol/validate'
import type {
  AiImportInput,
  AiImportModel,
  AiImportResult,
  AiProvider,
  AiRemoteModel,
  AiRemoteModelList,
} from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Checkbox from '@/components/ui/Checkbox.vue'
import CheckboxGroup from '@/components/ui/CheckboxGroup.vue'
import FormField from '@/components/ui/FormField.vue'
import Input from '@/components/ui/Input.vue'
import Select from '@/components/ui/Select.vue'
import Switch from '@/components/ui/Switch.vue'
import { api } from '../shared/api'
import ClientPager from '../ui/ClientPager.vue'
import { activeKindLabels, capabilityLabels, kindLabels } from './ai-labels'
import {
  importCapabilities,
  importModesFor,
  inferCatalogDraft,
  kindDefaults,
} from './ai-model-kinds'
import { useGuardedWrite } from './guarded-write'
import { translate } from './messages'

type CategoryFilter = 'all' | 'unimported' | 'chat' | 'vision' | 'embedding' | 'rerank' | 'selected'

const props = withDefaults(
  defineProps<{
    provider: AiProvider
    etag: string | null
    workspaceId: string | null
    canManage: boolean
    blocked: boolean
    existingKeys?: readonly string[]
  }>(),
  {
    existingKeys: () => [],
  }
)

const emit = defineEmits<{
  pending: [boolean]
  imported: []
  refreshed: [AiProvider, string | null]
}>()

interface Draft {
  modelKey: string
  displayName: string
  kind: AiImportModel['kind']
  apiMode: AiImportModel['apiMode']
  capabilities: AiImportModel['capabilities']
}

interface EnrichedCandidate {
  candidate: AiRemoteModel
  inferred: ReturnType<typeof inferCatalogDraft>
  alreadyImported: boolean
}

interface ImportCommand {
  body: AiImportInput
  key: string
  etag: string
}

const unknownText = () => translate('导入结果尚未确认，请点击核对原导入结果。')
const writes = useGuardedWrite<ImportCommand>({
  get unknown() {
    return unknownText()
  },
  get conflict() {
    return translate('服务商配置已变更，已保留当前勾选，请先同步最新状态。')
  },
  get denied() {
    return unknownText()
  },
})

const { saving: importing, unknown, error } = writes
const candidates = ref<AiRemoteModel[]>([])
const pulling = ref(false)
const pullError = ref('')
const refreshing = ref(false)
const conflict = ref(false)
const loaded = ref(false)
const notice = ref('')
const query = ref('')
const category = ref<CategoryFilter>('all')
const page = ref(1)
const pageSize = ref(10)
const importEnabled = ref(true)
const expandedKey = ref<string | null>(null)
const drafts = ref(new Map<string, Draft>())
const localImportedKeys = ref(new Set<string>())
const activeEtag = ref(props.etag)

const filterId = useId()
const fieldIdPrefix = useId()
const scope = () => (props.workspaceId ? { workspaceId: props.workspaceId } : {})

const busy = computed(() => pulling.value || refreshing.value || importing.value)
const halted = computed(() => busy.value || unknown.value || props.blocked)
const candidatesDisabled = computed(() => halted.value || !props.canManage)
const selected = computed(() => [...drafts.value.values()])

const importedKeySet = computed(() => {
  const set = new Set(props.existingKeys)
  for (const key of localImportedKeys.value) set.add(key)
  return set
})

const enriched = computed<EnrichedCandidate[]>(() =>
  candidates.value.map((candidate) => ({
    candidate,
    inferred: inferCatalogDraft(props.provider.protocol, candidate.modelKey, candidate.displayName),
    alreadyImported: importedKeySet.value.has(candidate.modelKey),
  }))
)

const categoryPills = computed<Array<{ value: CategoryFilter; label: string; count: number }>>(
  () => {
    const list = enriched.value
    const pills: Array<{ value: CategoryFilter; label: string; count: number }> = [
      { value: 'all', label: translate('全部'), count: list.length },
      {
        value: 'unimported',
        label: translate('未添加'),
        count: list.filter((item) => !item.alreadyImported).length,
      },
    ]
    const chatCount = list.filter((item) => item.inferred.kind === 'language').length
    const visionCount = list.filter((item) =>
      item.inferred.capabilities.includes('image_input')
    ).length
    const embeddingCount = list.filter((item) => item.inferred.kind === 'embedding').length
    const rerankCount = list.filter((item) => item.inferred.kind === 'rerank').length
    if (chatCount) pills.push({ value: 'chat', label: translate('对话'), count: chatCount })
    if (visionCount) pills.push({ value: 'vision', label: translate('视觉'), count: visionCount })
    if (embeddingCount)
      pills.push({ value: 'embedding', label: translate('向量'), count: embeddingCount })
    if (rerankCount) pills.push({ value: 'rerank', label: translate('重排'), count: rerankCount })
    if (selected.value.length) {
      pills.push({ value: 'selected', label: translate('已选'), count: selected.value.length })
    }
    return pills
  }
)

const filtered = computed(() => {
  const keyword = query.value.trim().toLowerCase()
  return enriched.value.filter((item) => {
    if (
      keyword &&
      !`${item.candidate.displayName ?? ''} ${item.candidate.modelKey}`
        .toLowerCase()
        .includes(keyword)
    ) {
      return false
    }
    if (category.value === 'unimported') return !item.alreadyImported
    if (category.value === 'chat') return item.inferred.kind === 'language'
    if (category.value === 'vision') return item.inferred.capabilities.includes('image_input')
    if (category.value === 'embedding') return item.inferred.kind === 'embedding'
    if (category.value === 'rerank') return item.inferred.kind === 'rerank'
    if (category.value === 'selected') return drafts.value.has(item.candidate.modelKey)
    return true
  })
})

const pagedCandidates = computed(() => {
  const start = (page.value - 1) * pageSize.value
  return filtered.value.slice(start, start + pageSize.value)
})

const selectableOnPage = computed(() =>
  pagedCandidates.value.filter((entry) => !entry.alreadyImported)
)

const allPageSelected = computed(
  () =>
    selectableOnPage.value.length > 0 &&
    selectableOnPage.value.every((entry) => drafts.value.has(entry.candidate.modelKey))
)

const kindOptions = computed(() =>
  Object.entries(activeKindLabels)
    .filter(
      ([kind]) => importModesFor(props.provider.protocol, kind as AiImportModel['kind']).length
    )
    .map(([value, label]) => ({
      label,
      value: value as AiImportModel['kind'],
    }))
)

const modeOptions = (kind: AiImportModel['kind']) =>
  importModesFor(props.provider.protocol, kind).map((mode) => ({
    label: mode,
    value: mode,
  }))

const capabilityOptions = (kind: AiImportModel['kind']) =>
  importCapabilities(kind).map((capability) => ({
    label: capabilityLabels[capability],
    value: capability,
  }))

function activeDraftOf(entry: EnrichedCandidate): Draft {
  return (
    drafts.value.get(entry.candidate.modelKey) ?? {
      modelKey: entry.candidate.modelKey,
      displayName: entry.inferred.displayName,
      kind: entry.inferred.kind,
      apiMode: entry.inferred.apiMode,
      capabilities: entry.inferred.capabilities,
    }
  )
}

function setCategory(next: CategoryFilter) {
  category.value = next
  page.value = 1
}

watch(query, () => {
  page.value = 1
})

watch([importing, unknown], () => emit('pending', importing.value || unknown.value))
watch(
  () => props.etag,
  (value) => {
    if (!unknown.value && value) activeEtag.value = value
  }
)

function buildDraft(candidate: AiRemoteModel): Draft {
  const inferred = inferCatalogDraft(
    props.provider.protocol,
    candidate.modelKey,
    candidate.displayName
  )
  return {
    modelKey: candidate.modelKey,
    displayName: inferred.displayName,
    kind: inferred.kind,
    apiMode: inferred.apiMode,
    capabilities: [...inferred.capabilities],
  }
}

function onDraftKindChange(draft: Draft) {
  const modes = importModesFor(props.provider.protocol, draft.kind)
  const defaults = kindDefaults(draft.kind)
  draft.apiMode = modes[0] ?? defaults.apiMode
  draft.capabilities = [...defaults.capabilities]
}

function toggleExpand(modelKey: string) {
  expandedKey.value = expandedKey.value === modelKey ? null : modelKey
}

function toggle(candidate: AiRemoteModel) {
  if (importedKeySet.value.has(candidate.modelKey)) return
  const next = new Map(drafts.value)
  if (next.has(candidate.modelKey)) {
    next.delete(candidate.modelKey)
    if (expandedKey.value === candidate.modelKey) expandedKey.value = null
  } else if (next.size < 100) {
    next.set(candidate.modelKey, buildDraft(candidate))
  } else {
    error.value = translate('单次最多批量导入 100 个模型。')
    return
  }
  drafts.value = next
}

function toggleCurrentPage() {
  const next = new Map(drafts.value)
  if (allPageSelected.value) {
    for (const entry of selectableOnPage.value) {
      next.delete(entry.candidate.modelKey)
    }
  } else {
    for (const entry of selectableOnPage.value) {
      if (next.size >= 100) {
        error.value = translate('单次最多批量导入 100 个模型。')
        break
      }
      if (!next.has(entry.candidate.modelKey)) {
        next.set(entry.candidate.modelKey, buildDraft(entry.candidate))
      }
    }
  }
  drafts.value = next
}

function clearSelection() {
  drafts.value = new Map()
  expandedKey.value = null
}

async function ensureFreshEtag() {
  if (activeEtag.value) return
  try {
    const saved = await api.request<AiProvider>(`/ai/providers/${props.provider.id}`, {
      schema: 'AiProvider',
      ...scope(),
    })
    activeEtag.value = saved.etag
    emit('refreshed', saved.data, saved.etag)
  } catch {
    // 交由主读取提示处理
  }
}

async function pull() {
  if (halted.value || !props.provider.enabled) return
  error.value = ''
  pullError.value = ''
  notice.value = ''
  pulling.value = true
  try {
    await ensureFreshEtag()
    const response = await api.request<AiRemoteModelList>(
      `/ai/providers/${props.provider.id}/remote-models?all=true`,
      { schema: 'AiRemoteModelList', ...scope() }
    )
    candidates.value = response.data.items
    loaded.value = true
    page.value = 1
  } catch (failure) {
    pullError.value = failure instanceof Error ? failure.message : translate('拉取远程模型失败')
  } finally {
    pulling.value = false
  }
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
    notice.value = translate('已同步服务商最新状态，可直接提交导入。')
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : translate('服务商读取失败')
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
    const nextImported = new Set(localImportedKeys.value)
    for (const model of created) nextImported.add(model.modelKey)
    for (const skipped of skippedModelKeys) nextImported.add(skipped)
    localImportedKeys.value = nextImported
    notice.value = importEnabled.value
      ? translate('已导入并启用 {value1} 个模型（跳过已有 {value2} 个）。', {
          value1: created.length,
          value2: skippedModelKeys.length,
        })
      : translate('已导入 {value1} 个停用模型（跳过已有 {value2} 个）。', {
          value1: created.length,
          value2: skippedModelKeys.length,
        })
    conflict.value = false
    drafts.value = new Map()
    expandedKey.value = null
    if (category.value === 'selected') category.value = 'all'
    // 导入成功后重读供应商以刷新 ETag，支持连续下一批导入。
    await refreshProvider()
    emit('imported')
  } else if (outcome.state === 'rejected') {
    conflict.value = outcome.status === 412
    if (conflict.value) activeEtag.value = null
  }
}

async function submit() {
  if (halted.value || !props.canManage || !selected.value.length || !activeEtag.value) return
  const body: AiImportInput = {
    models: selected.value.map((draft) => ({
      modelKey: draft.modelKey,
      displayName: draft.displayName.trim() || draft.modelKey.slice(0, 100),
      kind: draft.kind,
      apiMode: draft.apiMode,
      capabilities: [...draft.capabilities],
      enabled: importEnabled.value,
    })),
  }
  if (publicValidator.check('AiImportInput', body).length) {
    error.value = translate('所选模型参数不符合当前服务商协议约束，请展开微调核查。')
    return
  }
  await send({ body, key: crypto.randomUUID(), etag: activeEtag.value })
}

async function replay() {
  const held = writes.pending.value
  if (held) await send(held)
}

onMounted(() => {
  if (props.provider.enabled) void pull()
})
</script>
