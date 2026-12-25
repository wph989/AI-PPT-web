<template>
  <div class="space-y-4">
    <!-- Tinted Telemetry Header -->
    <div
      class="studio-subhero-indigo flex flex-wrap items-center justify-between gap-3 border-b border-border px-6 py-4 pr-12"
    >
      <div>
        <h2 class="workspace-section-title">
          {{ isEn ? 'AI Call Activity & Latency' : 'AI 调用监控与耗时明细' }}
        </h2>
        <p class="mt-0.5 text-[12px] text-muted-foreground">
          {{
            isEn
              ? 'Real-time token usage, provider response latency, and invocation diagnostics.'
              : '实时追踪各服务商请求状态、响应耗时与 Token 用量统计。'
          }}
        </p>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <div class="relative w-48">
          <Search
            class="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
          />
          <input
            v-model="searchQuery"
            :aria-label="isEn ? 'Search providers or models' : '搜索服务商或模型'"
            type="search"
            :placeholder="isEn ? 'Provider / Model…' : '搜索服务商或模型…'"
            class="h-8 w-full rounded-xl border border-border bg-card pl-7.5 pr-2.5 text-[12px] text-foreground outline-none focus:border-teal-600"
            @keydown.enter="resetAndLoad()"
          />
        </div>

        <select
          v-model="statusFilter"
          :aria-label="isEn ? 'Filter by status' : '按调用状态筛选'"
          class="h-8 rounded-xl border border-border bg-card px-2.5 text-[12px] text-foreground outline-none"
          @change="resetAndLoad()"
        >
          <option value="">{{ isEn ? 'All Statuses' : '全部状态' }}</option>
          <option value="succeeded">{{ isEn ? 'Succeeded' : '成功' }}</option>
          <option value="failed">{{ isEn ? 'Failed' : '失败' }}</option>
          <option value="in_flight">{{ isEn ? 'In Flight' : '请求中' }}</option>
        </select>

        <Button
          variant="outline"
          size="sm"
          class="h-8"
          :aria-label="isEn ? 'Refresh activity' : '刷新调用记录'"
          :disabled="loading"
          @click="loadLogs()"
        >
          <RefreshCw :class="['size-3.5', loading && 'animate-spin']" />
        </Button>
      </div>
    </div>

    <div class="px-6 pb-6 space-y-4">
      <!-- 4 Spotlight KPI Bento Cards -->
      <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div
          v-spotlight
          class="stagger-in flex items-center justify-between rounded-2xl border border-border bg-card p-3.5 shadow-[var(--shadow-xs)]"
          style="--stagger: 0"
        >
          <div>
            <div class="text-[11.5px] font-medium text-muted-foreground">
              {{ isEn ? 'Matching Calls' : '匹配调用数' }}
            </div>
            <div class="mt-1 font-mono text-[20px] font-semibold tabular-nums text-foreground">
              {{ totalCount ?? logs.length }}
            </div>
          </div>
          <span
            class="grid size-8.5 place-items-center rounded-xl border border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/14 dark:text-sky-300"
          >
            <Activity class="size-4" />
          </span>
        </div>

        <div
          v-spotlight
          class="stagger-in flex items-center justify-between rounded-2xl border border-border bg-card p-3.5 shadow-[var(--shadow-xs)]"
          style="--stagger: 1"
        >
          <div>
            <div class="text-[11.5px] font-medium text-muted-foreground">
              {{ isEn ? 'Page Success Rate' : '本页成功率' }}
            </div>
            <div
              class="mt-1 font-mono text-[20px] font-semibold tabular-nums text-emerald-600 dark:text-emerald-400"
            >
              {{ successRate }}
            </div>
          </div>
          <span
            class="grid size-8.5 place-items-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/14 dark:text-emerald-300"
          >
            <CheckCircle2 class="size-4" />
          </span>
        </div>

        <div
          v-spotlight
          class="stagger-in flex items-center justify-between rounded-2xl border border-border bg-card p-3.5 shadow-[var(--shadow-xs)]"
          style="--stagger: 2"
        >
          <div>
            <div class="text-[11.5px] font-medium text-muted-foreground">
              {{ isEn ? 'Avg Latency' : '平均响应耗时' }}
            </div>
            <div class="mt-1 font-mono text-[20px] font-semibold tabular-nums text-foreground">
              {{ avgLatency }}
            </div>
          </div>
          <span
            class="grid size-8.5 place-items-center rounded-xl border border-teal-200 bg-teal-50 text-teal-700 dark:border-teal-500/30 dark:bg-teal-500/14 dark:text-teal-300"
          >
            <Timer class="size-4" />
          </span>
        </div>

        <div
          v-spotlight
          class="stagger-in flex items-center justify-between rounded-2xl border border-border bg-card p-3.5 shadow-[var(--shadow-xs)]"
          style="--stagger: 3"
        >
          <div>
            <div class="text-[11.5px] font-medium text-muted-foreground">
              {{ isEn ? 'Page Tokens' : '本页 Token 合计' }}
            </div>
            <div class="mt-1 font-mono text-[20px] font-semibold tabular-nums text-foreground">
              {{ pageTokens.toLocaleString() }}
            </div>
          </div>
          <span
            class="grid size-8.5 place-items-center rounded-xl border border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/14 dark:text-amber-300"
          >
            <Coins class="size-4" />
          </span>
        </div>
      </div>

      <Alert v-if="errorMsg" tone="error" class="my-0">{{ errorMsg }}</Alert>

      <!-- Call Logs Table -->
      <div v-if="loading && !logs.length" class="space-y-2">
        <Skeleton v-for="i in 5" :key="i" class="h-10 w-full rounded-lg" />
      </div>

      <div
        v-else-if="!logs.length"
        class="rounded-2xl border border-dashed border-border bg-secondary/25 py-12 text-center text-[13px] text-muted-foreground"
      >
        {{ isEn ? 'No AI call logs recorded yet.' : '当前空间暂无 AI 调用记录' }}
      </div>

      <div v-else class="data-table-frame">
        <table class="data-table">
          <thead>
            <tr>
              <th>{{ isEn ? 'Time' : '时间' }}</th>
              <th>{{ isEn ? 'Model & Provider' : '模型与服务商' }}</th>
              <th>{{ isEn ? 'Status' : '状态' }}</th>
              <th class="w-40 text-right">{{ isEn ? 'Latency' : '响应耗时' }}</th>
              <th class="text-right">{{ isEn ? 'Tokens' : 'Token 用量' }}</th>
              <th class="w-20 text-right">{{ isEn ? 'Detail' : '诊断' }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="log in logs" :key="log.id">
              <td class="whitespace-nowrap tabular-nums text-[12px] text-muted-foreground">
                {{ formatDateTime(log.createdAt) }}
              </td>
              <td>
                <div class="font-medium text-foreground">
                  {{ log.modelName || log.modelKey || '—' }}
                </div>
                <div class="text-[11.5px] text-muted-foreground">
                  {{ log.providerName }}
                  <span v-if="log.featureKey" class="font-mono opacity-80">
                    · {{ log.featureKey }}
                  </span>
                </div>
              </td>
              <td>
                <CapabilityBadge
                  :tone="
                    log.status === 'succeeded'
                      ? 'emerald'
                      : log.status === 'failed'
                        ? 'rose'
                        : 'amber'
                  "
                  dot
                >
                  {{ log.status }}
                </CapabilityBadge>
              </td>
              <td class="text-right tabular-nums text-[12px]">
                <div v-if="log.latencyMs !== null" class="inline-flex flex-col items-end gap-1">
                  <span class="font-mono font-medium">{{ log.latencyMs }} ms</span>
                  <span class="h-1 w-20 overflow-hidden rounded-full bg-secondary">
                    <span
                      class="block h-full rounded-full bg-gradient-to-r from-teal-500 to-sky-500"
                      :style="{
                        width: `${Math.min(100, Math.max(12, Math.round((log.latencyMs / maxPageLatency) * 100)))}%`,
                      }"
                    />
                  </span>
                </div>
                <span v-else>—</span>
              </td>
              <td class="text-right tabular-nums text-[12px]">
                {{ usageTokens(log.usage) ?? '—' }}
              </td>
              <td class="text-right">
                <Button variant="ghost" size="xs" class="text-[11.5px]" @click="inspectedLog = log">
                  {{ isEn ? 'Inspect' : '详情' }}
                </Button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <PaginationBar
        :page="pageIndex + 1"
        :page-size="pageSize"
        :total="totalCount"
        :has-next="!!nextCursor"
        :disabled="loading"
        @update:pageSize="
          (s) => {
            pageSize = s
            resetAndLoad()
          }
        "
        @first="
          () => {
            pageIndex = 0
            loadLogs()
          }
        "
        @prev="
          () => {
            if (pageIndex > 0) {
              pageIndex -= 1
              loadLogs()
            }
          }
        "
        @next="
          () => {
            if (nextCursor) {
              cursors[pageIndex + 1] = nextCursor
              pageIndex += 1
              loadLogs()
            }
          }
        "
      />
    </div>

    <!-- Call Diagnostic Detail Modal -->
    <Dialog
      :open="!!inspectedLog"
      :title="isEn ? 'AI Call Telemetry Detail' : 'AI 调用链路诊断详情'"
      show-close
      class="max-w-[520px]"
      @dismiss="inspectedLog = null"
    >
      <div v-if="inspectedLog" class="space-y-3 pt-1 text-[12.5px]">
        <div
          class="grid grid-cols-2 gap-2.5 rounded-2xl border border-border bg-secondary/30 p-3.5"
        >
          <div>
            <div class="text-[11px] text-muted-foreground">{{ isEn ? 'Model' : '调用模型' }}</div>
            <div class="font-semibold text-foreground">
              {{ inspectedLog.modelName || inspectedLog.modelKey || '—' }}
            </div>
          </div>
          <div>
            <div class="text-[11px] text-muted-foreground">
              {{ isEn ? 'Provider & Protocol' : '服务商与协议' }}
            </div>
            <div class="font-medium text-foreground">
              {{ inspectedLog.providerName }} · {{ inspectedLog.protocol }}
            </div>
          </div>
          <div>
            <div class="text-[11px] text-muted-foreground">
              {{ isEn ? 'Prompt / Completion' : '输入 / 输出 Token' }}
            </div>
            <div class="font-mono font-semibold text-foreground">
              {{ inspectedLog.usage.promptTokens ?? 0 }} /
              {{ inspectedLog.usage.completionTokens ?? 0 }}
            </div>
          </div>
          <div>
            <div class="text-[11px] text-muted-foreground">
              {{ isEn ? 'HTTP & Latency' : 'HTTP 状态与耗时' }}
            </div>
            <div class="font-mono font-semibold text-foreground">
              {{ inspectedLog.httpStatus ?? '—' }} · {{ inspectedLog.latencyMs ?? 0 }} ms
            </div>
          </div>
        </div>

        <div
          v-if="inspectedLog.error"
          class="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-[12px] text-rose-700 dark:text-rose-300"
        >
          <div class="font-mono font-semibold">{{ inspectedLog.error.code }}</div>
          <div class="mt-0.5">{{ inspectedLog.error.message }}</div>
        </div>

        <div class="flex justify-end pt-1">
          <Button variant="outline" size="sm" @click="inspectedLog = null">
            {{ isEn ? 'Close' : '关闭' }}
          </Button>
        </div>
      </div>
    </Dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { Activity, CheckCircle2, Coins, RefreshCw, Search, Timer } from '@lucide/vue'
import type { AiCallLog, AiCallLogList } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { useLocale } from '@/modules/i18n'
import { api } from '@/modules/shared/api'
import { formatDateTime } from '@/modules/shared/format'
import { useWorkspaceScope } from '@/modules/shell/workspace-scope'
import CapabilityBadge from '../components/CapabilityBadge.vue'
import PaginationBar from '../components/PaginationBar.vue'
import { vSpotlight } from '../directives/v-spotlight'

const { activeScope } = useWorkspaceScope()
const { locale } = useLocale()
const isEn = computed(() => locale.value === 'en-US')
const workspaceId = computed(() => (activeScope.value === 'personal' ? null : activeScope.value))

const logs = ref<AiCallLog[]>([])
const inspectedLog = ref<AiCallLog | null>(null)
const maxPageLatency = computed(() => Math.max(1000, ...logs.value.map((l) => l.latencyMs ?? 0)))
const loading = ref(false)
const errorMsg = ref('')
const searchQuery = ref('')
const statusFilter = ref('')
const pageSize = ref(10)
const pageIndex = ref(0)
const totalCount = ref<number | null>(null)
const nextCursor = ref<string | null>(null)
let cursors: (string | null)[] = [null]

const successRate = computed(() => {
  if (!logs.value.length) return '—'
  const ok = logs.value.filter((l) => l.status === 'succeeded').length
  return `${Math.round((ok / logs.value.length) * 100)}%`
})

const avgLatency = computed(() => {
  const valid = logs.value.filter((l) => l.latencyMs !== null)
  if (!valid.length) return '—'
  const mean = valid.reduce((acc, cur) => acc + (cur.latencyMs ?? 0), 0) / valid.length
  return `${Math.round(mean)} ms`
})

function usageTokens(usage: AiCallLog['usage']): number | null {
  if (!usage) return null
  if (usage.promptTokens === null && usage.completionTokens === null) return null
  return (usage.promptTokens ?? 0) + (usage.completionTokens ?? 0)
}

const pageTokens = computed(() =>
  logs.value.reduce((acc, cur) => acc + (usageTokens(cur.usage) ?? 0), 0)
)

async function loadLogs() {
  loading.value = true
  errorMsg.value = ''
  try {
    const params = new URLSearchParams({ limit: String(pageSize.value) })
    if (searchQuery.value.trim()) params.set('query', searchQuery.value.trim())
    if (statusFilter.value) params.set('status', statusFilter.value)
    const cur = cursors[pageIndex.value]
    if (cur) params.set('cursor', cur)

    const res = await api.request<AiCallLogList>(`/ai/call-logs?${params}`, {
      schema: 'AiCallLogList',
      ...(workspaceId.value ? { workspaceId: workspaceId.value } : {}),
    })
    logs.value = res.data.items
    nextCursor.value = res.data.nextCursor
    totalCount.value = res.data.totalCount ?? null
  } catch (failure) {
    errorMsg.value = failure instanceof Error ? failure.message : '读取调用记录失败'
  } finally {
    loading.value = false
  }
}

function resetAndLoad() {
  pageIndex.value = 0
  cursors = [null]
  void loadLogs()
}

watch(workspaceId, () => resetAndLoad())
onMounted(() => void loadLogs())
</script>
