<template>
  <Dialog
    :open="open"
    :labelledby="titleId"
    size="xl"
    close-on-outside
    class="w-[min(800px,92vw)] max-h-[min(86vh,740px)] overflow-hidden p-0"
    @dismiss="emit('close')"
  >
    <div class="flex h-[min(710px,84vh)] flex-col overflow-hidden">
      <!-- Crisp Tinted Header: Zero Redundant Prose -->
      <div
        class="studio-subhero-teal flex shrink-0 items-center justify-between gap-3 border-b border-border px-5 py-3.5"
      >
        <div class="flex min-w-0 items-center gap-2.5">
          <DialogTitle
            :id="titleId"
            tabindex="-1"
            class="workspace-section-title min-w-0 truncate"
            :title="provider.name"
          >
            {{ provider.name }} · {{ isEn ? 'Remote Model Directory' : '远程模型目录' }}
          </DialogTitle>
          <CapabilityBadge class="shrink-0" tone="teal">
            {{
              loading
                ? isEn
                  ? `Fetching (${entries.length})…`
                  : `拉取中 (${entries.length})…`
                : isEn
                  ? `${entries.length} models`
                  : `共 ${entries.length} 个模型`
            }}
          </CapabilityBadge>
        </div>

        <div class="flex items-center gap-1.5">
          <Button
            variant="outline"
            size="sm"
            class="h-7 px-2.5 text-[12px]"
            :disabled="loading || importing"
            @click="fetchAllRemoteModels()"
          >
            <RefreshCw :class="['size-3.5', loading && 'animate-spin']" aria-hidden="true" />
            {{ isEn ? 'Sync' : '重新同步' }}
          </Button>
          <button
            type="button"
            :aria-label="isEn ? 'Close' : '关闭'"
            class="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            @click="emit('close')"
          >
            <X class="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <!-- Search + Category Filter Pills -->
      <div class="space-y-2.5 border-b border-border bg-secondary/25 px-5 py-3">
        <div class="flex items-center gap-2">
          <div class="relative flex-1">
            <Search
              class="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              v-model="searchQuery"
              :aria-label="isEn ? 'Search remote models' : '搜索远程模型'"
              autofocus
              type="search"
              :placeholder="
                isEn
                  ? 'Filter by model ID or display name (e.g. gpt-4o, deepseek, bge)…'
                  : '输入模型标识或名称实时检索（如 gpt-4o、claude、deepseek、bge）…'
              "
              class="h-8.5 w-full rounded-lg border border-border bg-card pl-8.5 pr-3 text-[13px] text-foreground placeholder:text-muted-foreground outline-none transition-colors focus:border-foreground"
            />
          </div>
          <Button
            v-if="selectableOnPage.length"
            variant="outline"
            size="sm"
            class="h-8.5 shrink-0 text-[12px]"
            @click="toggleSelectPage()"
          >
            {{
              allPageSelected
                ? isEn
                  ? 'Deselect Page'
                  : '取消本页'
                : isEn
                  ? 'Select Page'
                  : '全选本页'
            }}
          </Button>
        </div>

        <div class="flex flex-wrap items-center gap-1.5">
          <button
            v-for="cat in categories"
            :key="cat.key"
            :aria-pressed="activeCategory === cat.key"
            type="button"
            :class="[
              'inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border px-2.5 text-[11.5px] font-medium transition-all active:scale-95',
              activeCategory === cat.key
                ? 'border-teal-700 bg-teal-700 text-white shadow-2xs dark:border-teal-400 dark:bg-teal-400 dark:text-slate-950'
                : 'border-border bg-card text-muted-foreground hover:border-teal-600/35 hover:text-foreground',
            ]"
            @click="activeCategory = cat.key"
          >
            <span>{{ cat.label }}</span>
            <span class="font-mono text-[10.5px] opacity-75">{{ cat.count }}</span>
          </button>
        </div>
      </div>

      <Alert v-if="errorMsg" tone="error" class="mx-5 mt-3 mb-0">{{ errorMsg }}</Alert>
      <Alert v-if="successMsg" tone="info" class="mx-5 mt-3 mb-0">{{ successMsg }}</Alert>

      <!-- Paginated Model Rows (Full Untruncated Model IDs + Capability Badges) -->
      <div class="min-h-0 flex-1 overflow-y-auto px-5 py-2.5">
        <div v-if="loading && !entries.length" class="space-y-2 py-4">
          <Skeleton v-for="i in 6" :key="i" class="h-11 w-full rounded-lg" />
        </div>

        <div
          v-else-if="!pagedEntries.length"
          class="flex flex-col items-center justify-center py-14 text-center text-[13px] text-muted-foreground"
        >
          {{
            entries.length
              ? isEn
                ? 'No models match your search or category filter.'
                : '当前筛选条件下没有匹配的模型'
              : isEn
                ? 'No models returned by this provider.'
                : '该服务商暂未返回可用模型列表'
          }}
        </div>

        <div v-else class="divide-y divide-border rounded-xl border border-border bg-card">
          <div
            v-for="row in pagedEntries"
            :key="row.modelKey"
            :class="[
              'px-3.5 py-2 transition-colors',
              row.alreadyAdded
                ? 'bg-secondary/35'
                : selectedDrafts.has(row.modelKey)
                  ? 'bg-primary/10'
                  : 'hover:bg-secondary/30',
            ]"
          >
            <div class="flex items-center justify-between gap-3">
              <label
                class="flex min-w-0 flex-1 cursor-pointer items-center gap-3"
                :class="row.alreadyAdded && 'cursor-default'"
              >
                <Checkbox
                  :model-value="row.alreadyAdded || selectedDrafts.has(row.modelKey)"
                  :disabled="row.alreadyAdded || importing"
                  @update:model-value="toggleRow(row, $event === true)"
                />
                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="font-mono text-[13px] font-medium text-foreground break-all">
                      {{ row.modelKey }}
                    </span>
                    <span
                      v-if="row.displayName && row.displayName !== row.modelKey"
                      class="text-[12px] text-muted-foreground"
                    >
                      {{ row.displayName }}
                    </span>
                  </div>
                </div>
              </label>

              <div class="flex shrink-0 items-center gap-1.5">
                <CapabilityBadge v-if="row.alreadyAdded" tone="zinc">
                  {{ isEn ? 'Added' : '已添加' }}
                </CapabilityBadge>
                <template v-else>
                  <CapabilityBadge :tone="kindBadgeTone(draftOf(row).kind)">
                    {{ kindShortName(draftOf(row).kind) }}
                  </CapabilityBadge>
                  <CapabilityBadge
                    v-if="draftOf(row).capabilities.includes('image_input')"
                    tone="sky"
                  >
                    {{ isEn ? 'Vision' : '视觉' }}
                  </CapabilityBadge>
                  <CapabilityBadge
                    v-if="draftOf(row).capabilities.includes('tool_calling')"
                    tone="amber"
                  >
                    {{ isEn ? 'Tools' : '工具' }}
                  </CapabilityBadge>

                  <button
                    v-if="selectedDrafts.has(row.modelKey)"
                    type="button"
                    :title="isEn ? 'Customize kind & capabilities' : '微调模型类型与能力'"
                    class="inline-flex size-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                    @click="expandedKey = expandedKey === row.modelKey ? null : row.modelKey"
                  >
                    <Settings2 class="size-3.5" aria-hidden="true" />
                  </button>
                </template>
              </div>
            </div>

            <!-- Optional Inline Fine-Tune Override -->
            <div
              v-if="expandedKey === row.modelKey && selectedDrafts.has(row.modelKey)"
              class="mt-2.5 flex flex-wrap items-center gap-3 rounded-lg border border-border bg-secondary/45 px-3 py-2 text-[12px]"
            >
              <label class="flex items-center gap-1.5">
                <span class="text-muted-foreground">{{ isEn ? 'Kind:' : '类型：' }}</span>
                <select
                  :value="selectedDrafts.get(row.modelKey)!.kind"
                  class="h-6.5 rounded border border-border bg-card px-2 text-[12px] text-foreground"
                  @change="changeRowKind(row.modelKey, ($event.target as HTMLSelectElement).value)"
                >
                  <option value="language">{{ isEn ? 'Chat / LLM' : '对话生成' }}</option>
                  <option
                    v-if="importModesFor(provider.protocol, 'embedding').length"
                    value="embedding"
                  >
                    {{ isEn ? 'Embedding' : '向量化' }}
                  </option>
                  <option v-if="importModesFor(provider.protocol, 'rerank').length" value="rerank">
                    {{ isEn ? 'Rerank' : '检索重排' }}
                  </option>
                </select>
              </label>

              <template v-if="selectedDrafts.get(row.modelKey)!.kind === 'language'">
                <label class="inline-flex cursor-pointer items-center gap-1.5">
                  <Checkbox
                    :model-value="
                      selectedDrafts.get(row.modelKey)!.capabilities.includes('image_input')
                    "
                    @update:model-value="
                      toggleCapability(row.modelKey, 'image_input', $event === true)
                    "
                  />
                  <span>{{ isEn ? 'Vision Input' : '图片视觉输入' }}</span>
                </label>
                <label class="inline-flex cursor-pointer items-center gap-1.5">
                  <Checkbox
                    :model-value="
                      selectedDrafts.get(row.modelKey)!.capabilities.includes('tool_calling')
                    "
                    @update:model-value="
                      toggleCapability(row.modelKey, 'tool_calling', $event === true)
                    "
                  />
                  <span>{{ isEn ? 'Tool Calling' : '函数工具调用' }}</span>
                </label>
              </template>
            </div>
          </div>
        </div>
      </div>

      <!-- Sticky Footer: Pagination + Enable Switch + One-Click Import -->
      <div class="shrink-0 border-t border-border bg-card px-5 py-2.5 space-y-2">
        <PaginationBar
          :page="page"
          :page-size="pageSize"
          :total="filteredEntries.length"
          interactive-page-numbers
          always-show
          @update:page="page = $event"
          @update:pageSize="
            (s) => {
              pageSize = s
              page = 1
            }
          "
        />

        <div
          class="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-2.5"
        >
          <label
            class="inline-flex cursor-pointer items-center gap-2 text-[12.5px] font-medium text-foreground"
          >
            <Switch v-model="enableAfterImport" :disabled="importing" />
            <span>{{ isEn ? 'Enable immediately after import' : '导入后立即启用所选模型' }}</span>
          </label>

          <div class="flex items-center gap-2">
            <Button
              v-if="selectedDrafts.size > 0"
              variant="ghost"
              size="sm"
              :disabled="importing"
              @click="selectedDrafts.clear()"
            >
              {{ isEn ? 'Clear' : '清空已选' }}
            </Button>
            <Button variant="outline" size="sm" :disabled="importing" @click="emit('close')">
              {{ isEn ? 'Cancel' : '关闭' }}
            </Button>
            <Button
              size="sm"
              :disabled="importing || selectedDrafts.size === 0"
              @click="submitImport()"
            >
              {{
                importing
                  ? isEn
                    ? 'Importing…'
                    : '正在导入…'
                  : enableAfterImport
                    ? isEn
                      ? `Import & Enable (${selectedDrafts.size})`
                      : `导入并启用 (${selectedDrafts.size})`
                    : isEn
                      ? `Import (${selectedDrafts.size})`
                      : `导入所选 (${selectedDrafts.size})`
              }}
            </Button>
          </div>
        </div>
      </div>
    </div>
  </Dialog>
</template>

<script setup lang="ts">
import { DialogTitle } from 'reka-ui'
import { computed, onMounted, reactive, ref, useId, watch } from 'vue'
import { RefreshCw, Search, Settings2, X } from '@lucide/vue'
import type {
  AiImportModel,
  AiImportResult,
  AiModel,
  AiProvider,
  AiRemoteModel,
  AiRemoteModelList,
} from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Checkbox from '@/components/ui/Checkbox.vue'
import Dialog from '@/components/ui/Dialog.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import Switch from '@/components/ui/Switch.vue'
import { useLocale } from '@/modules/i18n'
import { importModesFor, inferCatalogDraft, kindDefaults } from '@/modules/settings/ai-model-kinds'
import { api } from '@/modules/shared/api'
import CapabilityBadge, { type CapabilityTone } from '../components/CapabilityBadge.vue'
import PaginationBar from '../components/PaginationBar.vue'

type CategoryKey = 'all' | 'unadded' | 'chat' | 'vision' | 'embedding' | 'rerank' | 'selected'

interface EnrichedRemoteRow extends AiRemoteModel {
  alreadyAdded: boolean
  inferred: ReturnType<typeof inferCatalogDraft>
}

const props = defineProps<{
  open: boolean
  provider: AiProvider
  workspaceId: string | null
  existingModelKeys: string[]
}>()

const emit = defineEmits<{
  close: []
  imported: []
}>()

const { locale } = useLocale()
const isEn = computed(() => locale.value === 'en-US')
const titleId = useId()

const rawItems = ref<AiRemoteModel[]>([])
const loading = ref(false)
const importing = ref(false)
const errorMsg = ref('')
const successMsg = ref('')

const searchQuery = ref('')
const activeCategory = ref<CategoryKey>('all')
const page = ref(1)
const pageSize = ref(10)
const enableAfterImport = ref(true)
const expandedKey = ref<string | null>(null)

const selectedDrafts = reactive(new Map<string, AiImportModel>())

const existingSet = computed(() => new Set(props.existingModelKeys))

const entries = computed<EnrichedRemoteRow[]>(() =>
  rawItems.value.map((item) => ({
    ...item,
    alreadyAdded: existingSet.value.has(item.modelKey),
    inferred: inferCatalogDraft(props.provider.protocol, item.modelKey, item.displayName),
  }))
)

const categories = computed(() => {
  const all = entries.value
  return [
    { key: 'all' as CategoryKey, label: isEn.value ? 'All' : '全部', count: all.length },
    {
      key: 'unadded' as CategoryKey,
      label: isEn.value ? 'Available' : '未添加',
      count: all.filter((e) => !e.alreadyAdded).length,
    },
    {
      key: 'chat' as CategoryKey,
      label: isEn.value ? 'Chat' : '对话',
      count: all.filter((e) => e.inferred.kind === 'language').length,
    },
    {
      key: 'vision' as CategoryKey,
      label: isEn.value ? 'Vision' : '视觉',
      count: all.filter((e) => e.inferred.capabilities.includes('image_input')).length,
    },
    {
      key: 'embedding' as CategoryKey,
      label: isEn.value ? 'Embedding' : '向量',
      count: all.filter((e) => e.inferred.kind === 'embedding').length,
    },
    {
      key: 'rerank' as CategoryKey,
      label: isEn.value ? 'Rerank' : '重排',
      count: all.filter((e) => e.inferred.kind === 'rerank').length,
    },
    {
      key: 'selected' as CategoryKey,
      label: isEn.value ? 'Selected' : '已勾选',
      count: selectedDrafts.size,
    },
  ].filter((c) => c.key === 'all' || c.key === 'unadded' || c.count > 0)
})

const filteredEntries = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return entries.value.filter((e) => {
    if (activeCategory.value === 'unadded' && e.alreadyAdded) return false
    if (activeCategory.value === 'chat' && e.inferred.kind !== 'language') return false
    if (activeCategory.value === 'vision' && !e.inferred.capabilities.includes('image_input'))
      return false
    if (activeCategory.value === 'embedding' && e.inferred.kind !== 'embedding') return false
    if (activeCategory.value === 'rerank' && e.inferred.kind !== 'rerank') return false
    if (activeCategory.value === 'selected' && !selectedDrafts.has(e.modelKey)) return false

    if (!q) return true
    return e.modelKey.toLowerCase().includes(q) || (e.displayName ?? '').toLowerCase().includes(q)
  })
})

watch([searchQuery, activeCategory], () => {
  page.value = 1
})

const pagedEntries = computed(() => {
  const start = (page.value - 1) * pageSize.value
  return filteredEntries.value.slice(start, start + pageSize.value)
})

const selectableOnPage = computed(() => pagedEntries.value.filter((e) => !e.alreadyAdded))
const allPageSelected = computed(
  () =>
    selectableOnPage.value.length > 0 &&
    selectableOnPage.value.every((e) => selectedDrafts.has(e.modelKey))
)

function draftOf(row: EnrichedRemoteRow): AiImportModel {
  return (
    selectedDrafts.get(row.modelKey) ?? {
      modelKey: row.modelKey,
      displayName: row.inferred.displayName,
      kind: row.inferred.kind,
      apiMode: row.inferred.apiMode,
      capabilities: [...row.inferred.capabilities],
    }
  )
}

function kindShortName(kind: AiModel['kind']): string {
  if (kind === 'embedding') return isEn.value ? 'Embedding' : '向量'
  if (kind === 'rerank') return isEn.value ? 'Rerank' : '重排'
  if (kind === 'image_generation') return isEn.value ? 'Image' : '图像'
  return isEn.value ? 'Chat' : '对话'
}

function kindBadgeTone(kind: AiModel['kind']): CapabilityTone {
  if (kind === 'embedding') return 'emerald'
  if (kind === 'rerank') return 'rose'
  return 'zinc'
}

function toggleRow(row: EnrichedRemoteRow, checked: boolean) {
  if (row.alreadyAdded) return
  if (!checked) {
    selectedDrafts.delete(row.modelKey)
    if (expandedKey.value === row.modelKey) expandedKey.value = null
    return
  }
  if (selectedDrafts.size >= 100) {
    errorMsg.value = isEn.value ? 'Up to 100 models per batch.' : '单次最多勾选 100 个模型批量导入'
    return
  }
  selectedDrafts.set(row.modelKey, draftOf(row))
}

function toggleSelectPage() {
  if (allPageSelected.value) {
    for (const row of selectableOnPage.value) selectedDrafts.delete(row.modelKey)
    return
  }
  for (const row of selectableOnPage.value) {
    if (selectedDrafts.size >= 100) break
    if (!selectedDrafts.has(row.modelKey)) {
      selectedDrafts.set(row.modelKey, draftOf(row))
    }
  }
}

function changeRowKind(modelKey: string, nextKind: string) {
  const existing = selectedDrafts.get(modelKey)
  if (!existing) return
  const kind = nextKind as AiModel['kind']
  const modes = importModesFor(props.provider.protocol, kind)
  const defaults = kindDefaults(kind)
  selectedDrafts.set(modelKey, {
    ...existing,
    kind,
    apiMode: modes[0] ?? defaults.apiMode,
    capabilities: [...defaults.capabilities],
  })
}

function toggleCapability(
  modelKey: string,
  cap: AiModel['capabilities'][number],
  enabled: boolean
) {
  const existing = selectedDrafts.get(modelKey)
  if (!existing) return
  const set = new Set(existing.capabilities)
  if (enabled) set.add(cap)
  else set.delete(cap)
  selectedDrafts.set(modelKey, { ...existing, capabilities: [...set] })
}

async function fetchAllRemoteModels() {
  loading.value = true
  errorMsg.value = ''
  successMsg.value = ''
  const scope = props.workspaceId ? { workspaceId: props.workspaceId } : {}
  try {
    const collected: AiRemoteModel[] = []
    const seen = new Set<string>()
    let cursor: string | null = null
    for (let i = 0; i < 15; i += 1) {
      const params = new URLSearchParams()
      if (cursor) {
        params.set('limit', '100')
        params.set('cursor', cursor)
      } else {
        params.set('all', 'true')
      }
      const res = await api.request<AiRemoteModelList>(
        `/ai/providers/${props.provider.id}/remote-models?${params}`,
        { schema: 'AiRemoteModelList', ...scope }
      )
      for (const item of res.data.items) {
        if (!seen.has(item.modelKey)) {
          seen.add(item.modelKey)
          collected.push(item)
        }
      }
      rawItems.value = [...collected]
      cursor = res.data.nextCursor
      if (!cursor) break
    }
  } catch (failure) {
    errorMsg.value =
      failure instanceof Error ? failure.message : '拉取远程模型列表失败，请检查服务商连接或密钥'
  } finally {
    loading.value = false
  }
}

async function submitImport() {
  if (!selectedDrafts.size || importing.value) return
  importing.value = true
  errorMsg.value = ''
  successMsg.value = ''
  const scope = props.workspaceId ? { workspaceId: props.workspaceId } : {}
  try {
    const fresh = await api.request<AiProvider>(`/ai/providers/${props.provider.id}`, {
      schema: 'AiProvider',
      ...scope,
    })
    const models: AiImportModel[] = [...selectedDrafts.values()].map((m) => ({
      ...m,
      enabled: enableAfterImport.value,
    }))
    const res = await api.request<AiImportResult>(`/ai/providers/${props.provider.id}/imports`, {
      method: 'POST',
      idempotencyKey: crypto.randomUUID(),
      etag: fresh.etag ?? undefined,
      schema: 'AiImportResult',
      body: { models },
      ...scope,
    })
    selectedDrafts.clear()
    successMsg.value = isEn.value
      ? `Imported ${res.data.created.length} models (${res.data.skippedModelKeys.length} skipped).`
      : `成功导入 ${res.data.created.length} 个模型${res.data.skippedModelKeys.length ? `（跳过已有 ${res.data.skippedModelKeys.length} 个）` : ''}`
    emit('imported')
  } catch (failure) {
    errorMsg.value = failure instanceof Error ? failure.message : '批量导入模型失败'
  } finally {
    importing.value = false
  }
}

onMounted(() => void fetchAllRemoteModels())
</script>
