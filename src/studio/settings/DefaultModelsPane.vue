<template>
  <div class="space-y-5">
    <!-- Tinted Studio Header -->
    <div
      class="studio-subhero-teal flex items-center justify-between gap-3 border-b border-border px-6 py-4 pr-12"
    >
      <div>
        <h2 class="workspace-section-title">
          {{ isEn ? 'Default Capability Models' : '默认功能模型路由' }}
        </h2>
        <p class="mt-0.5 text-[12px] text-muted-foreground">
          {{
            isEn
              ? 'Assign primary and fallback models for slide authoring, review, embeddings, and reranking.'
              : '为大纲生成、质量审查、知识向量化与检索重排指定首选及故障自动容灾备选模型。'
          }}
        </p>
      </div>
      <Button variant="outline" size="sm" :disabled="loading" @click="loadData()">
        <RefreshCw :class="['size-3.5', loading && 'animate-spin']" aria-hidden="true" />
        {{ isEn ? 'Refresh' : '刷新' }}
      </Button>
    </div>

    <div class="px-6 pb-6 space-y-4">
      <!-- Visual AI Routing & Auto-Failover Pipeline Banner -->
      <div
        v-spotlight
        class="grid grid-cols-1 gap-2.5 rounded-2xl border border-teal-600/20 bg-gradient-to-r from-teal-50/65 via-card to-sky-50/55 p-3.5 sm:grid-cols-3 dark:from-teal-950/25 dark:via-card dark:to-sky-950/20"
      >
        <div
          class="flex items-center gap-2.5 rounded-xl border border-border/70 bg-card/85 px-3 py-2"
        >
          <span
            class="grid size-7 shrink-0 place-items-center rounded-lg bg-teal-500/12 font-mono text-[11px] font-bold text-teal-700 dark:text-teal-300"
          >
            01
          </span>
          <div class="min-w-0">
            <div class="text-[12px] font-semibold text-foreground">
              {{ isEn ? 'Capability Dispatch' : '按业务能力精准路由' }}
            </div>
            <div class="truncate text-[11px] text-muted-foreground">
              {{ isEn ? 'Separate LLM, Embedding & Rerank' : '创作、审查、向量与重排独立解耦' }}
            </div>
          </div>
        </div>

        <div
          class="flex items-center gap-2.5 rounded-xl border border-border/70 bg-card/85 px-3 py-2"
        >
          <span
            class="grid size-7 shrink-0 place-items-center rounded-lg bg-sky-500/12 font-mono text-[11px] font-bold text-sky-700 dark:text-sky-300"
          >
            02
          </span>
          <div class="min-w-0">
            <div class="text-[12px] font-semibold text-foreground">
              {{ isEn ? 'Primary Engine First' : '首选主力模型优先响应' }}
            </div>
            <div class="truncate text-[11px] text-muted-foreground">
              {{ isEn ? 'Zero-overhead direct invocation' : '健康状态下直连高优候选模型' }}
            </div>
          </div>
        </div>

        <div
          class="flex items-center gap-2.5 rounded-xl border border-border/70 bg-card/85 px-3 py-2"
        >
          <span
            class="grid size-7 shrink-0 place-items-center rounded-lg bg-amber-500/14 font-mono text-[11px] font-bold text-amber-700 dark:text-amber-300"
          >
            03
          </span>
          <div class="min-w-0">
            <div class="text-[12px] font-semibold text-foreground">
              {{ isEn ? 'Seamless Failover' : '超时限流自动容灾接管' }}
            </div>
            <div class="truncate text-[11px] text-muted-foreground">
              {{ isEn ? 'Automatic fallback on 429/5xx' : '遇 429 / 5xx 自动平滑切换备选' }}
            </div>
          </div>
        </div>
      </div>

      <Alert v-if="errorMsg" tone="error" class="my-0">{{ errorMsg }}</Alert>
      <Alert v-if="noticeMsg" tone="info" class="my-0">{{ noticeMsg }}</Alert>

      <div v-if="loading && !features.length" class="space-y-3">
        <Skeleton v-for="i in 4" :key="i" class="h-24 w-full rounded-2xl" />
      </div>

      <div v-else class="space-y-3">
        <div
          v-for="(feat, idx) in features"
          :key="feat.key"
          v-spotlight
          :style="{ '--stagger': Math.min(idx, 8) }"
          class="stagger-in rounded-2xl border border-border bg-card p-4 shadow-[var(--shadow-xs)] transition-all hover:border-teal-600/35 hover:shadow-[var(--shadow-raised)]"
        >
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div class="space-y-0.5">
              <div class="flex items-center gap-2">
                <span class="text-[13.5px] font-semibold text-foreground">{{ feat.name }}</span>
                <CapabilityBadge :tone="feat.bindings.length ? 'teal' : 'zinc'" dot>
                  {{
                    feat.bindings.length
                      ? isEn
                        ? `${feat.bindings.length} bound`
                        : `已绑定 ${feat.bindings.length} 个`
                      : isEn
                        ? 'Unbound'
                        : '未绑定'
                  }}
                </CapabilityBadge>
                <span class="font-mono text-[11px] text-muted-foreground">
                  {{
                    isEn
                      ? `Failover ≤ ${feat.failoverLimit} · Max ${feat.maxTotalRequests} reqs`
                      : `容灾上限 ${feat.failoverLimit} 次 · 单轮最多 ${feat.maxTotalRequests} 请求`
                  }}
                </span>
              </div>
              <p class="text-[12px] text-muted-foreground">{{ feat.description }}</p>
            </div>

            <Button
              v-if="isDirty(feat.key)"
              size="sm"
              class="h-7.5 text-[12px]"
              :disabled="savingKey === feat.key"
              @click="saveBinding(feat)"
            >
              {{
                savingKey === feat.key
                  ? isEn
                    ? 'Saving…'
                    : '保存中…'
                  : isEn
                    ? 'Save Routing'
                    : '保存路由'
              }}
            </Button>
          </div>

          <div class="mt-3 grid gap-3 sm:grid-cols-2">
            <div class="space-y-1">
              <label
                :for="`${routingId}-${feat.key}-primary`"
                class="text-[11.5px] font-medium text-muted-foreground"
              >
                {{ isEn ? 'Primary Model' : '首选模型' }}
              </label>
              <select
                :id="`${routingId}-${feat.key}-primary`"
                :value="primaryDraft[feat.key] ?? ''"
                class="h-8.5 w-full rounded-xl border border-border bg-secondary/45 px-2.5 text-[12.5px] text-foreground outline-none transition-colors focus:border-teal-600 focus:bg-card"
                @change="primaryDraft[feat.key] = ($event.target as HTMLSelectElement).value"
              >
                <option value="">{{ isEn ? '— Not assigned —' : '— 未指定首选模型 —' }}</option>
                <option v-for="m in candidateModelsFor(feat.key)" :key="m.id" :value="m.id">
                  {{ m.displayName }} ({{ m.providerName }})
                </option>
              </select>
            </div>

            <div class="space-y-1">
              <label
                :for="`${routingId}-${feat.key}-fallback`"
                class="text-[11.5px] font-medium text-muted-foreground"
              >
                {{ isEn ? 'Fallback Model (Optional)' : '自动容灾备选（可选）' }}
              </label>
              <select
                :id="`${routingId}-${feat.key}-fallback`"
                :value="fallbackDraft[feat.key] ?? ''"
                :disabled="!primaryDraft[feat.key]"
                class="h-8.5 w-full rounded-xl border border-border bg-secondary/45 px-2.5 text-[12.5px] text-foreground outline-none transition-colors focus:border-teal-600 focus:bg-card disabled:opacity-50"
                @change="fallbackDraft[feat.key] = ($event.target as HTMLSelectElement).value"
              >
                <option value="">{{ isEn ? '— None —' : '— 不启用备选 —' }}</option>
                <option
                  v-for="m in candidateModelsFor(feat.key).filter(
                    (item) => item.id !== primaryDraft[feat.key]
                  )"
                  :key="m.id"
                  :value="m.id"
                >
                  {{ m.displayName }} ({{ m.providerName }})
                </option>
              </select>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, useId, watch } from 'vue'
import { RefreshCw } from '@lucide/vue'
import type { AiFeature, AiFeatureList, AiModel, AiModelList } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { useLocale } from '@/modules/i18n'
import { api } from '@/modules/shared/api'
import { useWorkspaceScope } from '@/modules/shell/workspace-scope'
import CapabilityBadge from '../components/CapabilityBadge.vue'
import { vSpotlight } from '../directives/v-spotlight'

const { activeScope } = useWorkspaceScope()
const { locale } = useLocale()
const isEn = computed(() => locale.value === 'en-US')
const routingId = useId()
const workspaceId = computed(() => (activeScope.value === 'personal' ? null : activeScope.value))

const features = ref<AiFeature[]>([])
const availableModels = ref<AiModel[]>([])
const loading = ref(false)
const savingKey = ref<string | null>(null)
const errorMsg = ref('')
const noticeMsg = ref('')

const primaryDraft = reactive<Record<string, string>>({})
const fallbackDraft = reactive<Record<string, string>>({})

function scopeParam() {
  return workspaceId.value ? { workspaceId: workspaceId.value } : {}
}

function candidateModelsFor(featureKey: AiFeature['key']): AiModel[] {
  return availableModels.value.filter((m) => {
    if (!m.enabled) return false
    if (featureKey === 'embedding') return m.kind === 'embedding'
    if (featureKey === 'rerank') return m.kind === 'rerank'
    return m.kind === 'language'
  })
}

function isDirty(key: AiFeature['key']): boolean {
  const feat = features.value.find((f) => f.key === key)
  if (!feat) return false
  const origPrimary = feat.bindings[0]?.modelId ?? ''
  const origFallback = feat.bindings[1]?.modelId ?? ''
  return (primaryDraft[key] ?? '') !== origPrimary || (fallbackDraft[key] ?? '') !== origFallback
}

async function loadData() {
  loading.value = true
  errorMsg.value = ''
  try {
    const [featRes, modelRes] = await Promise.all([
      api.request<AiFeatureList>('/ai/features', { schema: 'AiFeatureList', ...scopeParam() }),
      api.request<AiModelList>('/ai/models?limit=100', { schema: 'AiModelList', ...scopeParam() }),
    ])
    features.value = featRes.data.items
    availableModels.value = modelRes.data.items
    for (const f of featRes.data.items) {
      primaryDraft[f.key] = f.bindings[0]?.modelId ?? ''
      fallbackDraft[f.key] = f.bindings[1]?.modelId ?? ''
    }
  } catch (failure) {
    errorMsg.value = failure instanceof Error ? failure.message : '读取功能绑定配置失败'
  } finally {
    loading.value = false
  }
}

async function saveBinding(feat: AiFeature) {
  savingKey.value = feat.key
  errorMsg.value = ''
  noticeMsg.value = ''
  try {
    const fresh = await api.request<AiFeature>(`/ai/features/${feat.key}`, {
      schema: 'AiFeature',
      ...scopeParam(),
    })
    const ids = [primaryDraft[feat.key], fallbackDraft[feat.key]].filter(
      (v): v is string => !!v && v.trim().length > 0
    )
    const uniqueIds = [...new Set(ids)]
    const saved = await api.request<AiFeature>(`/ai/features/${feat.key}/bindings`, {
      method: 'PUT',
      etag: fresh.etag ?? undefined,
      schema: 'AiFeature',
      body: {
        bindings: uniqueIds.map((modelId, index) => ({ modelId, priority: index + 1 })),
      },
      ...scopeParam(),
    })
    features.value = features.value.map((f) => (f.key === feat.key ? saved.data : f))
    primaryDraft[feat.key] = saved.data.bindings[0]?.modelId ?? ''
    fallbackDraft[feat.key] = saved.data.bindings[1]?.modelId ?? ''
    noticeMsg.value = isEn.value ? `Saved ${feat.name}.` : `已更新「${feat.name}」默认模型路由`
  } catch (failure) {
    errorMsg.value = failure instanceof Error ? failure.message : '保存默认模型路由失败'
  } finally {
    savingKey.value = null
  }
}

watch(workspaceId, () => void loadData())
onMounted(() => void loadData())
</script>
