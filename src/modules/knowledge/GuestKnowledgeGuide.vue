<template>
  <div class="guest-knowledge-guide space-y-14 py-2">
    <!-- 顶部编辑级产品价值引导：去卡片套娃，采用非对称双栏排版与清爽横线特性列 -->
    <section
      class="grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] gap-10 lg:gap-14 items-start border-b border-border pb-12"
    >
      <div class="space-y-5">
        <h2
          class="m-0 text-[1.75rem] sm:text-[2.125rem] font-extrabold tracking-[-0.03em] leading-tight text-foreground"
        >
          {{ translate('guest.knowledgeTitle') }}
        </h2>
        <p class="max-w-xl text-[1rem] leading-[1.7] text-muted-foreground m-0">
          {{ translate('guest.knowledgeDescription') }}
        </p>
        <div class="flex flex-wrap items-center gap-3 pt-1">
          <Button
            size="lg"
            @click="
              emit('requestLogin', {
                trigger: $event.currentTarget as HTMLElement,
                intentSummary: translate('guest.knowledgeDescription'),
                preservedTopic: '',
              })
            "
          >
            {{ translate('guest.knowledgeLoginButton') }}
            <ArrowRight class="size-4" aria-hidden="true" />
          </Button>
          <Button variant="outline" size="lg" @click="emit('ssoLogin')">
            {{ translate('guest.ssoLogin') }}
          </Button>
        </div>
      </div>

      <div class="divide-y divide-border/80">
        <div
          v-for="policy in policies"
          :key="policy.title"
          class="flex items-start gap-3.5 py-3.5 first:pt-0 last:pb-0"
        >
          <span
            class="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-[var(--status-brand-bg)] text-primary"
            aria-hidden="true"
          >
            <component :is="policy.icon" class="size-4" />
          </span>
          <div class="min-w-0 space-y-0.5">
            <h3 class="text-[0.9375rem] font-bold text-foreground m-0">{{ policy.title }}</h3>
            <p class="text-[0.8125rem] text-muted-foreground leading-relaxed m-0">
              {{ policy.description }}
            </p>
          </div>
        </div>
      </div>
    </section>

    <!-- 交互式知识库 -> 16:9 幻灯片页级引用实景沙盘 -->
    <section class="space-y-6" aria-labelledby="kb-demo-heading">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div class="space-y-1.5">
          <h2
            id="kb-demo-heading"
            class="m-0 text-[1.375rem] sm:text-[1.5rem] font-bold tracking-[-0.024em] text-foreground"
          >
            {{ translate('guest.kbDemoHeading') }}
          </h2>
          <p class="text-[0.9375rem] text-muted-foreground m-0">
            {{ translate('guest.kbDemoSubtitle') }}
          </p>
        </div>

        <div
          role="tablist"
          :aria-label="translate('guest.kbDemoHeading')"
          class="relative isolate inline-grid grid-flow-col auto-cols-fr items-center rounded-xl bg-secondary p-1 min-w-[290px]"
          :style="{
            '--kb-count': scenarios.length,
            '--kb-index': activeScenarioIndex,
          }"
        >
          <span class="kb-tab-pill" aria-hidden="true" />
          <button
            v-for="item in scenarios"
            :key="item.id"
            type="button"
            role="tab"
            :aria-selected="activeId === item.id"
            class="relative z-10 inline-flex min-h-8 items-center justify-center gap-1.5 rounded-lg px-3.5 py-1 text-[0.8125rem] font-semibold transition-colors cursor-pointer"
            :class="
              activeId === item.id
                ? 'text-foreground'
                : 'text-muted-foreground hover:text-foreground'
            "
            @click="switchScenario(item.id)"
          >
            {{ item.label }}
          </button>
        </div>
      </div>

      <div
        ref="kbStageRoot"
        class="saas-studio-window grid grid-cols-1 lg:grid-cols-[360px_minmax(0,1fr)] rounded-2xl overflow-hidden"
      >
        <!-- 左栏：清爽无套娃的已索引文档列表（点击可高亮右侧幻灯片对应论点） -->
        <div
          class="border-b lg:border-b-0 lg:border-r border-border/80 bg-card p-6 flex flex-col justify-between gap-6"
        >
          <div class="space-y-4">
            <div class="flex items-center justify-between gap-2">
              <h3 class="text-[0.875rem] font-bold text-foreground m-0">
                {{ translate('guest.kbSourceListTitle') }}
              </h3>
              <Badge :tone="current.team ? 'brand' : 'neutral'" effect="soft">
                {{ translate(current.team ? 'knowledge.teamShared' : 'knowledge.personal') }}
              </Badge>
            </div>

            <ul class="space-y-2 list-none m-0 p-0">
              <li v-for="(doc, dIdx) in current.documents" :key="doc.code">
                <button
                  type="button"
                  class="flex w-full items-center justify-between gap-3 rounded-xl px-3.5 py-3 text-left transition-colors cursor-pointer"
                  :class="
                    selectedDocIndex === dIdx && doc.enabled
                      ? 'bg-[var(--status-brand-bg)]/85 ring-1 ring-[var(--status-brand-border)]'
                      : 'bg-secondary/50 hover:bg-secondary'
                  "
                  @click="doc.enabled && (selectedDocIndex = dIdx)"
                >
                  <div class="flex items-center gap-2.5 min-w-0">
                    <span
                      class="inline-flex items-center rounded px-1.5 py-0.5 text-[0.6875rem] font-bold tabular-nums shrink-0"
                      :class="
                        selectedDocIndex === dIdx && doc.enabled
                          ? 'bg-primary text-white'
                          : 'bg-card text-foreground'
                      "
                      >{{ doc.code }}</span
                    >
                    <div class="min-w-0">
                      <p class="m-0 truncate text-[0.8125rem] font-semibold text-foreground">
                        {{ doc.name }}
                      </p>
                      <p class="m-0 text-[0.72rem] text-muted-foreground tabular-nums">
                        {{ doc.meta }}
                      </p>
                    </div>
                  </div>
                  <Badge :tone="doc.enabled ? 'success' : 'neutral'" effect="soft">
                    {{ translate(doc.enabled ? 'guest.kbSourceActive' : 'guest.kbSourcePaused') }}
                  </Badge>
                </button>
              </li>
            </ul>
          </div>

          <p class="m-0 text-[0.75rem] text-muted-foreground border-t border-border/75 pt-3">
            {{
              isEn
                ? 'Click any active source above to trace its cited claim on the 16:9 slide.'
                : '点击上方任一参与检索的原件，右侧 16:9 幻灯片将同步定位该资料支撑的结论段落。'
            }}
          </p>
        </div>

        <!-- 右栏：中性画框灯箱舞台与真实比例 16:9 演示页面 -->
        <div class="bg-[#eceff4] p-6 sm:p-8 flex flex-col justify-center items-center">
          <div
            :key="current.id"
            class="stage-reveal deck-paper-glint overflow-hidden w-full max-w-[640px] aspect-[16/9] rounded-lg bg-white p-6 sm:p-7 shadow-[0_20px_44px_-14px_rgb(12_17_29/18%),0_2px_6px_-1px_rgb(12_17_29/6%)] flex flex-col justify-between text-slate-900"
          >
            <div class="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <span
                class="text-[0.9375rem] sm:text-[1.0625rem] font-extrabold tracking-tight text-slate-950"
              >
                {{ current.slideTitle }}
              </span>
              <span class="text-[0.72rem] font-bold text-primary tabular-nums shrink-0">
                {{ current.coordinate }}
              </span>
            </div>

            <ul class="my-auto divide-y divide-slate-100 list-none m-0 p-0">
              <li
                v-for="(point, pIdx) in current.points"
                :key="point.ref"
                class="flex items-start justify-between gap-4 py-3.5 px-2.5 -mx-2.5 rounded-lg transition-colors cursor-pointer"
                :class="selectedDocIndex === pIdx ? 'bg-blue-50/75' : 'hover:bg-slate-50'"
                @click="selectedDocIndex = pIdx"
              >
                <span class="text-[0.875rem] text-slate-800 leading-relaxed font-medium">
                  {{ point.text }}
                </span>
                <span
                  class="inline-flex items-center rounded-md px-2 py-0.5 text-[0.72rem] font-bold whitespace-nowrap tabular-nums shrink-0 transition-colors"
                  :class="
                    selectedDocIndex === pIdx
                      ? 'bg-primary text-white'
                      : 'bg-slate-100 text-slate-700'
                  "
                >
                  {{ point.ref }}
                </span>
              </li>
            </ul>

            <div
              class="flex items-center justify-between border-t border-slate-100 pt-2.5 text-[0.6875rem] text-slate-400"
            >
              <span>{{ translate('guest.kbSlideTraceTitle') }}</span>
              <span class="font-semibold text-slate-500">16:9 PPTX</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { ArrowRight, FileCheck2, Lock, ShieldCheck } from '@lucide/vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import { runStageTransition } from '@/lib/spotlight'
import { useLocale } from '../i18n'

const emit = defineEmits<{
  requestLogin: [
    payload: { trigger: HTMLElement | null; intentSummary: string; preservedTopic: string },
  ]
  ssoLogin: []
}>()

const { locale, translate } = useLocale()
const isEn = computed(() => locale.value === 'en-US')

const policies = computed(() => [
  {
    icon: Lock,
    title: translate('guest.kbPolicyStrict'),
    description: translate('guest.kbPolicyStrictDesc'),
  },
  {
    icon: ShieldCheck,
    title: translate('guest.kbPolicyScope'),
    description: translate('guest.kbPolicyScopeDesc'),
  },
  {
    icon: FileCheck2,
    title: translate('guest.kbPolicyAudit'),
    description: translate('guest.kbPolicyAuditDesc'),
  },
])

type ScenarioKey = 'product' | 'finance' | 'market'
const activeId = ref<ScenarioKey>('product')
const selectedDocIndex = ref(0)
const kbStageRoot = ref<HTMLElement | null>(null)

function switchScenario(next: ScenarioKey) {
  if (activeId.value === next) return
  runStageTransition(() => {
    activeId.value = next
    selectedDocIndex.value = 0
  }, kbStageRoot.value)
}

const scenarios = computed(() => [
  {
    id: 'product' as const,
    label: translate('guest.kbScenarioProduct'),
    team: true,
    coordinate: 'S01 / S02 → Slide 04',
    slideTitle: isEn.value
      ? 'Slide 04 · Retrieval Latency & Permission Isolation'
      : '第 04 页 · 检索响应延迟与多租户权限隔离架构',
    documents: [
      {
        code: 'S01',
        name: isEn.value ? 'RAG_Architecture_Spec_v3.pdf' : '企业检索增强架构白皮书_v3.pdf',
        meta: isEn.value ? 'Version 3 · 42 indexed passages' : '版本 v3 · 已建索引 42 段',
        enabled: true,
      },
      {
        code: 'S02',
        name: isEn.value ? 'Gateway_Benchmark_2026Q3.md' : '网关压测与并发基线报告_2026Q3.md',
        meta: isEn.value ? 'Version 2 · 18 indexed passages' : '版本 v2 · 已建索引 18 段',
        enabled: true,
      },
      {
        code: 'S03',
        name: isEn.value ? 'Legacy_Draft_Notes.docx' : '早期草案会议纪要（归档）.docx',
        meta: isEn.value ? 'Version 1 · Excluded from AI scope' : '版本 v1 · 已从本轮检索排除',
        enabled: false,
      },
    ],
    points: [
      {
        text: isEn.value
          ? 'Workspace RBAC revision checks invalidate stale citations automatically.'
          : '工作区授权修订号实时校验，权限收回后自动将历史引用标记为待复核。',
        ref: 'S01 · P.19',
      },
      {
        text: isEn.value
          ? 'P95 hybrid retrieval latency held at 118ms across 50k indexed chunks.'
          : '在 5 万级文档切片规模下，混合语义检索 P95 响应稳定在 118ms。',
        ref: 'S02 · §3.2',
      },
    ],
  },
  {
    id: 'finance' as const,
    label: translate('guest.kbScenarioFinance'),
    team: true,
    coordinate: 'S01 / S02 → Slide 02',
    slideTitle: isEn.value
      ? 'Slide 02 · Q3 Gross Margin & Unit Economics'
      : '第 02 页 · Q3 毛利率改善与单客经济模型复盘',
    documents: [
      {
        code: 'S01',
        name: isEn.value ? '2026_Q3_Operating_Review.pdf' : '2026_Q3_经营财务核算终稿.pdf',
        meta: isEn.value ? 'Version 4 · 36 indexed passages' : '版本 v4 · 已建索引 36 段',
        enabled: true,
      },
      {
        code: 'S02',
        name: isEn.value ? 'Channel_CAC_Breakdown.docx' : '各渠道获客成本与留存拆解.docx',
        meta: isEn.value ? 'Version 2 · 21 indexed passages' : '版本 v2 · 已建索引 21 段',
        enabled: true,
      },
    ],
    points: [
      {
        text: isEn.value
          ? 'Subscription gross margin expanded +4.8 pts YoY to 78.4% after infra tuning.'
          : '推理集群弹性调度上线后，订阅业务毛利率同比提升 4.8 个百分点至 78.4%。',
        ref: 'S01 · P.07',
      },
      {
        text: isEn.value
          ? 'Enterprise net dollar retention reached 116% with 5.2-month CAC payback.'
          : '企业客户净金额留存率达 116%，综合获客成本回收周期缩短至 5.2 个月。',
        ref: 'S02 · P.11',
      },
    ],
  },
  {
    id: 'market' as const,
    label: translate('guest.kbScenarioMarket'),
    team: false,
    coordinate: 'S01 / S02 → Slide 06',
    slideTitle: isEn.value
      ? 'Slide 06 · Reference Customer Deployment Outcomes'
      : '第 06 页 · 标杆制造客户产线改造落地成效',
    documents: [
      {
        code: 'S01',
        name: isEn.value ? 'AutoParts_Case_Study_Verified.pdf' : '华东精密零部件客户验收报告.pdf',
        meta: isEn.value ? 'Version 2 · 27 indexed passages' : '版本 v2 · 已建索引 27 段',
        enabled: true,
      },
      {
        code: 'S02',
        name: isEn.value ? 'Field_Interview_Transcript.txt' : '现场车间主管访谈实录.txt',
        meta: isEn.value ? 'Version 1 · 15 indexed passages' : '版本 v1 · 已建索引 15 段',
        enabled: true,
      },
    ],
    points: [
      {
        text: isEn.value
          ? 'Inspection throughput increased from 420 to 1,150 parts/hour across 4 lines.'
          : '四条核心产线单小时检测吞吐量由 420 件提升至 1,150 件，漏检率降至 0.08%。',
        ref: 'S01 · P.05',
      },
      {
        text: isEn.value
          ? 'Shift handover reporting time dropped by 70% using standardized PPTX templates.'
          : '质量周报整理耗时缩减 70%，质检图表直接导出为标准周会 PPTX。',
        ref: 'S02 · §2',
      },
    ],
  },
])

const current = computed(
  () => scenarios.value.find((item) => item.id === activeId.value) ?? scenarios.value[0]
)
const activeScenarioIndex = computed(() =>
  Math.max(
    0,
    scenarios.value.findIndex((item) => item.id === activeId.value)
  )
)
</script>
<style scoped>
.kb-tab-pill {
  position: absolute;
  inset-block: 4px;
  inset-inline-start: 4px;
  inline-size: calc((100% - 8px) / var(--kb-count));
  border-radius: 8px;
  background: var(--card);
  box-shadow:
    0 1px 3px rgb(12 17 29 / 10%),
    0 1px 1px rgb(12 17 29 / 5%);
  translate: calc(var(--kb-index) * 100%) 0;
  transition: translate 300ms var(--ease-spring);
  pointer-events: none;
}

@media (prefers-reduced-motion: reduce) {
  .kb-tab-pill {
    transition: none;
  }
}
</style>
