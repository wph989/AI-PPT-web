<template>
  <div class="space-y-5">
    <!-- Vector Index Status & Rebuild Card -->
    <div v-spotlight class="space-y-4 rounded-xl border border-border bg-card p-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div class="flex items-center gap-2">
            <h3 class="text-[14px] font-semibold text-foreground">
              {{ isEn ? 'Hybrid Vector Index Generations' : '混合向量索引状态与重建' }}
            </h3>
            <CapabilityBadge tone="teal" dot>
              {{
                activeIndexGen !== null
                  ? `Gen #${activeIndexGen}`
                  : isEn
                    ? 'Auto Managed'
                    : '自动托管'
              }}
            </CapabilityBadge>
          </div>
          <p class="mt-0.5 text-[12px] text-muted-foreground">
            {{
              isEn
                ? 'Tracks BM25 lexical + dense embedding index generations for this dataset.'
                : '展示当前知识库的词法与稠密向量索引代数，更换向量模型后可一键触发重建。'
            }}
          </p>
        </div>

        <Button
          size="sm"
          variant="outline"
          :disabled="rebuildingIndex"
          @click="triggerIndexRebuild()"
        >
          <RefreshCw :class="['size-3.5', rebuildingIndex && 'animate-spin']" />
          {{
            rebuildingIndex
              ? isEn
                ? 'Rebuilding…'
                : '提交中…'
              : isEn
                ? 'Rebuild Index'
                : '重建向量索引'
          }}
        </Button>
      </div>

      <div v-if="indexes.length" class="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <div
          v-for="idxItem in indexes"
          :key="idxItem.id"
          class="rounded-xl border border-border bg-card/90 p-3 text-[12px] space-y-1"
        >
          <div class="flex items-center justify-between">
            <span class="font-mono font-semibold text-foreground">
              Generation #{{ idxItem.generation }}
            </span>
            <CapabilityBadge
              :tone="
                idxItem.state === 'active' || idxItem.state === 'ready'
                  ? 'emerald'
                  : idxItem.state === 'failed'
                    ? 'rose'
                    : 'amber'
              "
              dot
            >
              {{ idxItem.state }}
            </CapabilityBadge>
          </div>
          <div class="font-mono text-[11px] text-muted-foreground">
            {{ idxItem.vectorSpaceId }} · {{ idxItem.dimensions }}d
          </div>
        </div>
      </div>
    </div>

    <!-- Live Grounded Retrieval Testbench -->
    <div class="rounded-2xl border border-border bg-card p-4 space-y-3.5 shadow-[var(--shadow-xs)]">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 class="text-[14px] font-semibold text-foreground">
            {{ isEn ? 'Grounded Retrieval Testbench' : '语义召回与重排实测' }}
          </h3>
          <p class="text-[12px] text-muted-foreground">
            {{
              isEn
                ? 'Test recall accuracy against a presentation source policy.'
                : '关联任一演示文稿来源策略，实时检验查询语句命中的文档分块与页码锚点。'
            }}
          </p>
        </div>

        <select
          v-model="testDeckId"
          :aria-label="isEn ? 'Select a presentation for retrieval' : '选择关联测试文稿'"
          class="h-8 rounded-lg border border-border bg-secondary/45 px-2.5 text-[12px] text-foreground outline-none"
        >
          <option value="">
            {{ isEn ? '— Select context deck —' : '— 选择关联测试文稿 —' }}
          </option>
          <option v-for="d in userDecks" :key="d.id" :value="d.id">
            {{ d.title }}
          </option>
        </select>
      </div>

      <form class="flex items-center gap-2" @submit.prevent="runRetrievalTest()">
        <div class="relative flex-1">
          <Search
            class="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
          />
          <input
            v-model="retrievalQuery"
            :aria-label="isEn ? 'Retrieval query' : '检索问题'"
            type="search"
            :placeholder="
              isEn
                ? 'Enter a factual question or metric query…'
                : '输入需要核验的业务问题、核心指标或技术关键词…'
            "
            class="h-9 w-full rounded-xl border border-border bg-secondary/30 pl-8.5 pr-3 text-[13px] text-foreground outline-none transition-all focus:border-teal-600 focus:bg-card"
          />
        </div>
        <Button
          type="submit"
          size="sm"
          class="h-9 px-4"
          :disabled="searching || !retrievalQuery.trim() || !testDeckId"
        >
          {{
            searching ? (isEn ? 'Searching…' : '检索中…') : isEn ? 'Test Recall' : '执行召回测试'
          }}
        </Button>
      </form>

      <!-- Hybrid Two-Stage Recall Architecture Strip -->
      <div
        class="grid grid-cols-3 gap-2 rounded-xl border border-border/80 bg-secondary/25 p-2.5 text-[11px]"
      >
        <div class="flex items-center gap-2 rounded-lg bg-card px-2.5 py-1.5">
          <span class="size-2 rounded-full bg-teal-500" />
          <span class="font-medium text-foreground">{{
            isEn ? 'BM25 + Dense Vector' : 'BM25 词法 + 稠密向量双路召回'
          }}</span>
        </div>
        <div class="flex items-center gap-2 rounded-lg bg-card px-2.5 py-1.5">
          <span class="size-2 rounded-full bg-sky-500" />
          <span class="font-medium text-foreground">{{
            isEn ? 'RRF + Cross-Encoder Rerank' : 'RRF 融合与重排精筛'
          }}</span>
        </div>
        <div class="flex items-center gap-2 rounded-lg bg-card px-2.5 py-1.5">
          <span class="size-2 rounded-full bg-emerald-500" />
          <span class="font-medium text-foreground">{{
            isEn ? 'Page & Section Grounding' : '页码与章节锚点级证据溯源'
          }}</span>
        </div>
      </div>

      <div v-if="searchHits.length" class="grid grid-cols-1 gap-3 md:grid-cols-2">
        <article
          v-for="(hit, hIdx) in searchHits"
          :key="hit.id"
          v-spotlight
          class="rounded-xl border border-border bg-secondary/20 p-3.5 space-y-2"
        >
          <div class="flex items-center justify-between gap-2 text-[11.5px]">
            <span class="font-semibold text-foreground truncate">
              #{{ hIdx + 1 }} · {{ hit.title }}
            </span>
            <CapabilityBadge v-if="hit.location" tone="teal">
              {{ hit.location }}
            </CapabilityBadge>
          </div>
          <p class="text-[12.5px] leading-relaxed text-muted-foreground line-clamp-3">
            {{ hit.excerpt || '—' }}
          </p>
          <div v-if="hit.retrievalStages?.length" class="flex flex-wrap gap-1 pt-0.5">
            <span
              v-for="stg in hit.retrievalStages"
              :key="stg"
              class="rounded border border-teal-600/20 bg-teal-500/8 px-1.5 py-0.5 font-mono text-[10px] text-teal-700 dark:text-teal-300"
            >
              {{ stg }}
            </span>
          </div>
        </article>
      </div>
      <div
        v-else-if="searchExecuted && !searching"
        class="rounded-xl border border-dashed border-border py-10 text-center text-[12.5px] text-muted-foreground"
      >
        {{ isEn ? 'No matching chunks recalled.' : '未召回到匹配的分块记录' }}
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RefreshCw, Search } from '@lucide/vue'
import type {
  Accepted,
  AiModel,
  AiModelList,
  Deck,
  DeckList,
  KnowledgeBase,
  KnowledgeIndex,
  KnowledgeIndexList,
  SearchHit,
  SearchResult,
  SourcePolicyRevision,
} from '@aippt/protocol/types'
import Button from '@/components/ui/Button.vue'
import { useLocale } from '@/modules/i18n'
import { api } from '@/modules/shared/api'
import { pollWhile } from '@/modules/shared/wait-until'
import CapabilityBadge from '../components/CapabilityBadge.vue'
import { vSpotlight } from '../directives/v-spotlight'

const props = defineProps<{
  knowledgeBaseId: string
  workspaceId: string | null
}>()

const emit = defineEmits<{
  error: [message: string]
  notice: [message: string]
}>()

const { locale } = useLocale()
const isEn = computed(() => locale.value === 'en-US')

const indexes = ref<KnowledgeIndex[]>([])
const activeIndexGen = ref<number | null>(null)
const rebuildingIndex = ref(false)
const userDecks = ref<Deck[]>([])
const testDeckId = ref('')
const retrievalQuery = ref('')
const searching = ref(false)
const searchExecuted = ref(false)
const searchHits = ref<SearchHit[]>([])

function scopeParam() {
  return props.workspaceId ? { workspaceId: props.workspaceId } : {}
}

async function loadRetrievalContext() {
  if (!props.knowledgeBaseId) return
  try {
    const [idxRes, deckRes] = await Promise.all([
      api.request<KnowledgeIndexList>(
        `/knowledge-bases/${props.knowledgeBaseId}/indexes?limit=10`,
        {
          schema: 'KnowledgeIndexList',
          ...scopeParam(),
        }
      ),
      api
        .request<DeckList>('/decks?limit=20', { schema: 'DeckList', ...scopeParam() })
        .catch(() => ({ data: { items: [] as Deck[] } })),
    ])
    indexes.value = idxRes.data.items
    activeIndexGen.value = idxRes.data.activeGeneration
    userDecks.value = deckRes.data.items
    if (!testDeckId.value && deckRes.data.items[0]) {
      testDeckId.value = deckRes.data.items[0].id
    }
  } catch {
    indexes.value = []
  }
}

async function triggerIndexRebuild() {
  if (!props.knowledgeBaseId || rebuildingIndex.value) return
  rebuildingIndex.value = true
  emit('error', '')
  emit('notice', '')
  try {
    let modelId = indexes.value[0]?.modelId ?? ''
    let modelRevision = indexes.value[0]?.modelRevision ?? 1
    if (!modelId) {
      const mRes = await api.request<AiModelList>('/ai/models?kind=embedding&limit=10', {
        schema: 'AiModelList',
        ...scopeParam(),
      })
      const activeModel: AiModel | undefined =
        mRes.data.items.find((m) => m.enabled) ?? mRes.data.items[0]
      if (!activeModel) {
        throw new Error(
          isEn.value
            ? 'Configure an Embedding model in Settings first.'
            : '请先在设置中心配置并启用向量模型（Embedding）后再重建索引'
        )
      }
      modelId = activeModel.id
      modelRevision = activeModel.revision
    }
    const freshKb = await api.request<KnowledgeBase>(`/knowledge-bases/${props.knowledgeBaseId}`, {
      schema: 'KnowledgeBase',
      ...scopeParam(),
    })
    await api.request<Accepted>(`/knowledge-bases/${props.knowledgeBaseId}/index-rebuilds`, {
      method: 'POST',
      idempotencyKey: crypto.randomUUID(),
      etag: freshKb.etag ?? undefined,
      schema: 'Accepted',
      body: {
        modelId,
        modelRevision,
        expectedActiveGeneration: activeIndexGen.value,
      },
      ...scopeParam(),
    })
    emit('notice', isEn.value ? 'Index rebuild queued.' : '已提交混合向量索引重建任务')
    await loadRetrievalContext()
  } catch (failure) {
    emit('error', failure instanceof Error ? failure.message : '提交索引重建失败')
  } finally {
    rebuildingIndex.value = false
  }
}

async function runRetrievalTest() {
  if (!retrievalQuery.value.trim() || !testDeckId.value || searching.value) return
  searching.value = true
  searchExecuted.value = true
  emit('error', '')
  try {
    let pol = await api.request<SourcePolicyRevision>(`/decks/${testDeckId.value}/source-policy`, {
      schema: 'SourcePolicyRevision',
      ...scopeParam(),
    })
    // 若测试文稿尚未挂载当前知识库，自动将其加入来源策略后再执行语义检索
    if (!pol.data.policy.knowledgeBaseIds.includes(props.knowledgeBaseId)) {
      const nextKbIds = [...new Set([...pol.data.policy.knowledgeBaseIds, props.knowledgeBaseId])]
      const nextPriority = pol.data.policy.priority.includes('knowledge')
        ? pol.data.policy.priority
        : ([...pol.data.policy.priority, 'knowledge'] as SourcePolicyRevision['policy']['priority'])
      pol = await api.request<SourcePolicyRevision>(`/decks/${testDeckId.value}/source-policies`, {
        method: 'POST',
        idempotencyKey: crypto.randomUUID(),
        etag: pol.etag ?? undefined,
        schema: 'SourcePolicyRevision',
        ...scopeParam(),
        body: {
          ...pol.data.policy,
          knowledgeBaseIds: nextKbIds,
          priority: nextPriority,
        },
      })
    }
    const accepted = await api.request<Accepted>('/searches', {
      method: 'POST',
      idempotencyKey: crypto.randomUUID(),
      schema: 'Accepted',
      ...scopeParam(),
      body: {
        deckId: testDeckId.value,
        query: retrievalQuery.value.trim(),
        kind: 'knowledge',
        sourcePolicyVersion: pol.data.version,
        limit: 8,
      },
    })
    const readSearch = async () =>
      (
        await api.request<SearchResult>(`/searches/${accepted.data.resourceId}`, {
          schema: 'SearchResult',
          ...scopeParam(),
        })
      ).data
    let result = await readSearch()
    result = await pollWhile(
      result,
      readSearch,
      (r) => ['queued', 'running'].includes(r.status),
      20000
    )
    searchHits.value = result.hits
  } catch (failure) {
    emit('error', failure instanceof Error ? failure.message : '执行语义召回测试失败')
  } finally {
    searching.value = false
  }
}

watch(
  () => props.knowledgeBaseId,
  () => {
    searchHits.value = []
    searchExecuted.value = false
    void loadRetrievalContext()
  }
)

onMounted(() => void loadRetrievalContext())
</script>
