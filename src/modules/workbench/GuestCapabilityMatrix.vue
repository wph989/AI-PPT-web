<template>
  <div class="guest-capability-matrix space-y-24">
    <!-- 交互式多套企业版式实时变形画廊：对标一线 AI PPT 产品的版式张力，但全部为 100% 矢量可导出体系 -->
    <section class="space-y-8" aria-labelledby="guest-theme-gallery-heading">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div class="max-w-2xl space-y-2">
          <h2
            id="guest-theme-gallery-heading"
            class="m-0 text-[1.5rem] sm:text-[1.875rem] font-bold tracking-[-0.028em] text-foreground"
          >
            {{ translate('workbench.themeGalleryHeading') }}
          </h2>
          <p class="m-0 text-[0.9375rem] leading-relaxed text-muted-foreground">
            {{ translate('workbench.themeGalleryDesc') }}
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" @click="emit('browseTemplates')">
            <LayoutTemplate class="size-4" aria-hidden="true" />
            {{ translate('decks.browseTemplates') }}
          </Button>
          <Button size="sm" @click="emit('createBlank', $event)">
            {{ translate('workbench.stageTryCanvas') }}
            <ArrowUpRight class="size-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      <div
        ref="themeGalleryRoot"
        class="grid grid-cols-1 lg:grid-cols-[310px_minmax(0,1fr)] gap-7 items-stretch"
      >
        <!-- 左栏：4 套企业汇报视觉体系选择器 -->
        <div
          role="tablist"
          :aria-label="translate('workbench.themeGalleryHeading')"
          class="flex flex-col justify-between gap-2.5"
        >
          <button
            v-for="(theme, tIdx) in visualThemes"
            :key="theme.id"
            :id="`guest-theme-tab-${theme.id}`"
            type="button"
            role="tab"
            :aria-selected="activeThemeId === theme.id"
            aria-controls="guest-theme-live-stage"
            :tabindex="activeThemeId === theme.id ? 0 : -1"
            class="spotlight-surface spring-lift group rounded-2xl border p-4 text-left transition-all cursor-pointer"
            :class="
              activeThemeId === theme.id
                ? 'border-primary bg-[var(--status-brand-bg)]/55 shadow-[var(--shadow-raised)]'
                : 'border-border/85 bg-[#f8f9fc] hover:border-primary/40 hover:bg-white'
            "
            @pointermove="onSpotlightMove"
            @pointerleave="onSpotlightLeave"
            @click="selectTheme(theme.id)"
            @keydown="onThemeKeydown($event, tIdx)"
          >
            <div class="flex items-center justify-between gap-2">
              <strong class="text-[0.9375rem] font-bold text-foreground">{{ theme.name }}</strong>
              <span class="flex items-center gap-1" aria-hidden="true">
                <span
                  v-for="swatch in theme.swatches"
                  :key="swatch"
                  class="size-3 rounded-full ring-1 ring-black/10"
                  :style="{ backgroundColor: swatch }"
                />
              </span>
            </div>
            <p class="m-0 mt-1 text-[0.78125rem] leading-snug text-muted-foreground">
              {{ theme.scene }}
            </p>
          </button>
        </div>

        <!-- 右栏：实时响应母版令牌与排版构图的 16:9 宽幅画板 -->
        <div
          id="guest-theme-live-stage"
          role="tabpanel"
          :aria-labelledby="`guest-theme-tab-${activeTheme.id}`"
          class="rounded-2xl bg-[#eef1f6] p-5 sm:p-8 ring-1 ring-border/80 flex flex-col justify-between gap-4"
        >
          <div class="flex flex-wrap items-center justify-between gap-2 text-[0.75rem]">
            <div class="flex items-center gap-2 font-semibold text-foreground">
              <span
                class="size-2 rounded-full"
                :style="{ backgroundColor: activeTheme.accentHex }"
                aria-hidden="true"
              />
              <span>{{ activeTheme.masterToken }}</span>
            </div>
            <span class="font-mono text-muted-foreground tabular-nums"
              >1920 × 1080 · Native Vector</span
            >
          </div>

          <div
            :key="activeTheme.id"
            class="stage-reveal deck-paper-glint overflow-hidden w-full aspect-[16/9] rounded-xl p-6 sm:p-8 shadow-[0_24px_54px_-18px_rgb(12_17_29/22%)] flex flex-col justify-between transition-colors duration-300"
            :class="activeTheme.slideClass"
          >
            <div class="flex items-center justify-between gap-3">
              <div class="flex items-center gap-2.5">
                <span
                  class="h-2 w-8 rounded-full"
                  :style="{ backgroundColor: activeTheme.accentHex }"
                  aria-hidden="true"
                />
                <span class="text-[0.75rem] font-semibold opacity-75">
                  {{ activeTheme.headerMeta }}
                </span>
              </div>
              <span
                class="rounded-md px-2 py-0.5 text-[0.6875rem] font-bold tabular-nums"
                :class="activeTheme.badgeClass"
              >
                {{ activeTheme.tag }}
              </span>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-[1.08fr_0.92fr] gap-6 items-center my-auto">
              <div class="space-y-3">
                <h3 class="m-0 text-xl sm:text-2xl font-extrabold tracking-tight leading-snug">
                  {{ activeTheme.headline }}
                </h3>
                <p class="m-0 text-[0.8125rem] leading-relaxed opacity-75">
                  {{ activeTheme.summary }}
                </p>
                <div class="grid grid-cols-2 gap-3 pt-1">
                  <div class="rounded-lg p-3" :class="activeTheme.metricCardClass">
                    <span class="block text-[0.6875rem] opacity-70">{{ activeTheme.m1Label }}</span>
                    <strong class="mt-0.5 block text-xl font-extrabold tabular-nums">{{
                      activeTheme.m1Value
                    }}</strong>
                  </div>
                  <div class="rounded-lg p-3" :class="activeTheme.metricCardClass">
                    <span class="block text-[0.6875rem] opacity-70">{{ activeTheme.m2Label }}</span>
                    <strong
                      class="mt-0.5 block text-xl font-extrabold tabular-nums"
                      :style="{ color: activeTheme.accentHex }"
                      >{{ activeTheme.m2Value }}</strong
                    >
                  </div>
                </div>
              </div>

              <!-- 右侧动态折线 + 柱状复合矢量图 -->
              <div class="rounded-xl p-4" :class="activeTheme.chartPanelClass" aria-hidden="true">
                <div class="flex items-center justify-between mb-2.5 text-[0.72rem] font-semibold">
                  <span>{{ isEn ? 'Indexed Growth Trajectory' : '多维经营指标矢量趋势' }}</span>
                  <span class="tabular-nums" :style="{ color: activeTheme.accentHex }">{{
                    activeTheme.delta
                  }}</span>
                </div>
                <svg viewBox="0 0 220 100" class="w-full h-28 overflow-visible">
                  <line
                    x1="0"
                    y1="84"
                    x2="220"
                    y2="84"
                    :stroke="activeTheme.gridStroke"
                    stroke-width="1"
                  />
                  <line
                    x1="0"
                    y1="44"
                    x2="220"
                    y2="44"
                    :stroke="activeTheme.gridStroke"
                    stroke-dasharray="3 3"
                    stroke-width="1"
                  />
                  <g v-for="(val, bIdx) in activeTheme.bars" :key="bIdx">
                    <rect
                      :x="16 + bIdx * 48"
                      :y="84 - val"
                      width="26"
                      :height="val"
                      rx="4"
                      :fill="bIdx === 3 ? activeTheme.accentHex : activeTheme.barMutedFill"
                      class="transition-all duration-500"
                    />
                  </g>
                  <polyline
                    :points="activeTheme.trendPoints"
                    fill="none"
                    :stroke="activeTheme.accentHex"
                    stroke-width="2.2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  />
                </svg>
              </div>
            </div>

            <div
              class="flex items-center justify-between pt-2.5 border-t border-current/10 text-[0.6875rem] opacity-65"
            >
              <span>Pagecraft Native Master · Editable Shapes &amp; ECharts</span>
              <button
                type="button"
                class="font-semibold underline underline-offset-4 hover:opacity-100 cursor-pointer"
                @click="
                  emit('requestLogin', {
                    trigger: $event.currentTarget as HTMLElement,
                    intentSummary: '',
                    preservedTopic: activeTheme.samplePrompt,
                  })
                "
              >
                {{ isEn ? 'Generate with this brief →' : '带入此主题 AI 创作 →' }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- 可视化三步产品工作流架构：带动态脉冲 SVG 数据流连接线 -->
    <section class="space-y-8" aria-labelledby="guest-workflow-heading">
      <div class="max-w-2xl space-y-2">
        <h2
          id="guest-workflow-heading"
          class="m-0 text-[1.5rem] sm:text-[1.75rem] font-bold tracking-[-0.026em] text-foreground"
        >
          {{ translate('workbench.workflowHeading') }}
        </h2>
      </div>

      <ol class="grid grid-cols-1 lg:grid-cols-3 gap-8 list-none m-0 p-0 relative">
        <!-- Step 1 -->
        <li class="relative flex flex-col gap-4">
          <div
            class="h-40 rounded-2xl bg-[#f6f8fb] p-4 flex flex-col justify-between ring-1 ring-border/75 overflow-hidden"
            aria-hidden="true"
          >
            <div
              class="flex items-center justify-between text-[0.6875rem] font-semibold text-muted-foreground"
            >
              <span>RAG Sources + Master</span>
              <span
                class="rounded bg-white px-1.5 py-0.5 text-primary ring-1 ring-border tabular-nums"
                >16:9</span
              >
            </div>
            <div class="space-y-1.5">
              <div
                class="flex items-center justify-between rounded-lg bg-white px-3 py-1.5 shadow-2xs"
              >
                <span class="text-[0.75rem] font-semibold text-foreground truncate">
                  {{ isEn ? 'Q3_Audit_Report.pdf' : 'Q3_经营与产线审计报告.pdf' }}
                </span>
                <span class="text-[0.6875rem] font-bold text-primary tabular-nums">42 chunks</span>
              </div>
              <div
                class="flex items-center justify-between rounded-lg bg-white px-3 py-1.5 shadow-2xs"
              >
                <span class="text-[0.75rem] font-semibold text-foreground truncate">
                  {{ isEn ? 'Enterprise_Cobalt_Master.pptx' : '企业标准汇报母版_v2.pptx' }}
                </span>
                <span class="text-[0.6875rem] font-semibold text-emerald-700">{{
                  isEn ? 'Locked' : '品牌锁定'
                }}</span>
              </div>
            </div>
          </div>

          <!-- Step 1 -> Step 2 动态脉冲连接线 -->
          <svg
            class="hidden lg:block pointer-events-none absolute -right-7 top-18 w-6 h-5 text-primary/55"
            viewBox="0 0 24 20"
            fill="none"
            aria-hidden="true"
          >
            <line
              x1="0"
              y1="10"
              x2="19"
              y2="10"
              stroke="currentColor"
              stroke-width="1.75"
              class="saas-flow-line"
            />
            <path
              d="M15 5.5L20.5 10L15 14.5"
              stroke="currentColor"
              stroke-width="1.75"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>

          <div class="space-y-1.5">
            <div class="flex items-center gap-2">
              <span
                class="inline-flex size-6 items-center justify-center rounded-full bg-primary text-[0.75rem] font-bold text-primary-foreground tabular-nums"
                >1</span
              >
              <h3 class="m-0 text-[1.0625rem] font-bold tracking-[-0.015em] text-foreground">
                {{ translate('workbench.workflowStep1Title') }}
              </h3>
            </div>
            <p class="m-0 text-[0.875rem] leading-relaxed text-muted-foreground">
              {{ translate('workbench.workflowStep1Desc') }}
            </p>
          </div>
        </li>

        <!-- Step 2 -->
        <li class="relative flex flex-col gap-4">
          <div
            class="h-40 rounded-2xl bg-[#f6f8fb] p-4 flex flex-col justify-between ring-1 ring-border/75 overflow-hidden"
            aria-hidden="true"
          >
            <div class="flex items-center gap-1.5 text-[0.6875rem] font-semibold">
              <span class="rounded-full bg-white px-2 py-0.5 text-foreground ring-1 ring-border">{{
                isEn ? 'Brief' : '创作简报'
              }}</span>
              <span class="text-slate-400">→</span>
              <span class="rounded-full bg-white px-2 py-0.5 text-foreground ring-1 ring-border">{{
                isEn ? 'Outline' : '章节大纲'
              }}</span>
              <span class="text-slate-400">→</span>
              <span class="rounded-full bg-[var(--status-brand-bg)] px-2 py-0.5 text-primary">{{
                isEn ? 'Slide Diff' : '单页提案'
              }}</span>
            </div>
            <div class="grid grid-cols-2 gap-2">
              <div class="rounded-lg bg-white/80 p-2.5 space-y-1 ring-1 ring-border/70">
                <span class="block text-[0.625rem] font-semibold text-muted-foreground"
                  >Before · Rev 4</span
                >
                <div class="h-1.5 w-4/5 rounded-full bg-slate-200" />
                <div class="h-1.5 w-3/5 rounded-full bg-slate-200" />
              </div>
              <div class="rounded-lg bg-white p-2.5 space-y-1 ring-2 ring-primary shadow-2xs">
                <span class="block text-[0.625rem] font-bold text-primary">Proposal · KPI</span>
                <div class="grid grid-cols-3 gap-1 pt-0.5">
                  <span class="h-4 rounded-xs bg-blue-100" />
                  <span class="h-4 rounded-xs bg-blue-200" />
                  <span class="h-4 rounded-xs bg-primary" />
                </div>
              </div>
            </div>
          </div>

          <!-- Step 2 -> Step 3 动态脉冲连接线 -->
          <svg
            class="hidden lg:block pointer-events-none absolute -right-7 top-18 w-6 h-5 text-primary/55"
            viewBox="0 0 24 20"
            fill="none"
            aria-hidden="true"
          >
            <line
              x1="0"
              y1="10"
              x2="19"
              y2="10"
              stroke="currentColor"
              stroke-width="1.75"
              class="saas-flow-line"
            />
            <path
              d="M15 5.5L20.5 10L15 14.5"
              stroke="currentColor"
              stroke-width="1.75"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>

          <div class="space-y-1.5">
            <div class="flex items-center gap-2">
              <span
                class="inline-flex size-6 items-center justify-center rounded-full bg-foreground text-[0.75rem] font-bold text-card tabular-nums"
                >2</span
              >
              <h3 class="m-0 text-[1.0625rem] font-bold tracking-[-0.015em] text-foreground">
                {{ translate('workbench.workflowStep2Title') }}
              </h3>
            </div>
            <p class="m-0 text-[0.875rem] leading-relaxed text-muted-foreground">
              {{ translate('workbench.workflowStep2Desc') }}
            </p>
          </div>
        </li>

        <!-- Step 3 -->
        <li class="flex flex-col gap-4">
          <div
            class="h-40 rounded-2xl bg-[#f6f8fb] p-4 flex flex-col justify-between ring-1 ring-border/75 overflow-hidden"
            aria-hidden="true"
          >
            <div class="flex items-center justify-between text-[0.6875rem] font-semibold">
              <span class="text-emerald-700">{{
                isEn ? 'Revision Guard · 412 Safe' : '版本保护 · 412 冲突比对'
              }}</span>
              <span class="font-mono text-muted-foreground">.pptx</span>
            </div>
            <div class="rounded-xl bg-white p-3 shadow-2xs flex items-center justify-between gap-3">
              <div class="space-y-0.5 min-w-0">
                <span class="block text-[0.75rem] font-bold text-foreground truncate">
                  Q4_Executive_Review_v5.pptx
                </span>
                <span class="block text-[0.6875rem] text-muted-foreground">
                  PowerPoint · Keynote · ECharts Vector
                </span>
              </div>
              <span
                class="shrink-0 rounded-md bg-primary px-2.5 py-1 text-[0.6875rem] font-bold text-white"
              >
                Export
              </span>
            </div>
          </div>

          <div class="space-y-1.5">
            <div class="flex items-center gap-2">
              <span
                class="inline-flex size-6 items-center justify-center rounded-full bg-foreground text-[0.75rem] font-bold text-card tabular-nums"
                >3</span
              >
              <h3 class="m-0 text-[1.0625rem] font-bold tracking-[-0.015em] text-foreground">
                {{ translate('workbench.workflowStep3Title') }}
              </h3>
            </div>
            <p class="m-0 text-[0.875rem] leading-relaxed text-muted-foreground">
              {{ translate('workbench.workflowStep3Desc') }}
            </p>
          </div>
        </li>
      </ol>
    </section>

    <!-- 极简编辑级 SaaS 能力规格对照表 -->
    <section class="space-y-6" aria-labelledby="guest-access-heading">
      <div class="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-5">
        <div class="space-y-1">
          <h2
            id="guest-access-heading"
            class="m-0 text-[1.5rem] sm:text-[1.75rem] font-bold tracking-[-0.026em] text-foreground"
          >
            {{ translate('workbench.accessHeading') }}
          </h2>
        </div>
        <div class="flex flex-wrap items-center gap-2.5">
          <Button variant="outline" size="sm" @click="emit('browseTemplates')">
            <LayoutTemplate class="size-4" aria-hidden="true" />
            {{ translate('decks.browseTemplates') }}
          </Button>
          <Button
            size="sm"
            @click="
              emit('requestLogin', {
                trigger: $event.currentTarget as HTMLElement,
                intentSummary: '',
                preservedTopic: '',
              })
            "
          >
            {{ translate('workbench.accessCloudAction') }}
            <ArrowRight class="size-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-14 pt-2">
        <!-- 左列：免登录即刻可用 -->
        <div class="space-y-4">
          <div class="flex items-center gap-2.5">
            <h3 class="m-0 text-[1.0625rem] font-bold text-foreground">
              {{ translate('workbench.accessGuestTitle') }}
            </h3>
            <Badge tone="success" effect="soft">{{
              translate('workbench.accessGuestBadge')
            }}</Badge>
          </div>
          <ul class="divide-y divide-border/75 list-none m-0 p-0">
            <li
              v-for="item in guestItems"
              :key="item"
              class="flex items-start gap-3 py-3.5 text-[0.9rem] text-[var(--text-secondary)] leading-relaxed"
            >
              <Check
                class="size-4 text-[var(--status-success-fg)] shrink-0 mt-1"
                aria-hidden="true"
              />
              <span>{{ item }}</span>
            </li>
          </ul>
        </div>

        <!-- 右列：登录后解锁 AI 与团队空间 -->
        <div class="space-y-4">
          <div class="flex items-center gap-2.5">
            <h3 class="m-0 text-[1.0625rem] font-bold text-foreground">
              {{ translate('workbench.accessCloudTitle') }}
            </h3>
            <Badge tone="brand" effect="soft">{{ translate('workbench.accessCloudBadge') }}</Badge>
          </div>
          <ul class="divide-y divide-border/75 list-none m-0 p-0">
            <li
              v-for="item in cloudItems"
              :key="item"
              class="flex items-start gap-3 py-3.5 text-[0.9rem] text-[var(--text-secondary)] leading-relaxed"
            >
              <Sparkles class="size-4 text-primary shrink-0 mt-1" aria-hidden="true" />
              <span>{{ item }}</span>
            </li>
          </ul>
        </div>
      </div>
    </section>
  </div>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { ArrowRight, ArrowUpRight, Check, LayoutTemplate, Sparkles } from '@lucide/vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import { onSpotlightLeave, onSpotlightMove, runStageTransition } from '@/lib/spotlight'
import { useLocale } from './messages'

const emit = defineEmits<{
  createBlank: [event: MouseEvent]
  browseTemplates: []
  requestLogin: [
    payload: { trigger: HTMLElement | null; intentSummary: string; preservedTopic: string },
  ]
}>()

const { locale, translate } = useLocale()
const isEn = computed(() => locale.value === 'en-US')

type ThemeId = 'cobalt' | 'obsidian' | 'swiss' | 'emerald'
const activeThemeId = ref<ThemeId>('cobalt')
const themeGalleryRoot = ref<HTMLElement | null>(null)

const visualThemes = computed(() => [
  {
    id: 'cobalt' as const,
    name: isEn.value ? 'Executive Cobalt Briefing' : '商务电光钴蓝 · 董事会复盘',
    scene: isEn.value
      ? 'Quarterly business reviews, board metrics & ROI attribution'
      : '适用于季度经营复盘、战略预算答辩与产线投资回报汇报',
    swatches: ['#1d4ed8', '#0c111d', '#eff4ff'],
    masterToken: 'Master · Executive_Cobalt_16x9.pptx',
    accentHex: '#1d4ed8',
    slideClass: 'bg-white text-slate-950',
    badgeClass: 'bg-blue-50 text-primary',
    metricCardClass: 'bg-slate-50 ring-1 ring-slate-200/80',
    chartPanelClass: 'bg-slate-50/90 ring-1 ring-slate-200/75',
    gridStroke: '#e2e8f0',
    barMutedFill: '#bfdbfe',
    headerMeta: '2026 Q4 Board Strategy Briefing',
    tag: isEn.value ? 'Board QBR' : '经营复盘',
    headline: isEn.value
      ? 'Enterprise ARR Crossed ¥128M with +4.2pt Margin Expansion'
      : '企业版年度经常性收入突破 1.28 亿元，毛利率提升 4.2pt',
    summary: isEn.value
      ? 'Standardized knowledge-grounded delivery compressed average solution cycle from 14 days to 4.5 days.'
      : '知识库溯源与标准化品牌母版协同，推动大客户方案交付周期由 14 天缩短至 4.5 天。',
    m1Label: isEn.value ? 'Net Dollar Retention' : '大客户净留存率',
    m1Value: '118.4%',
    m2Label: isEn.value ? 'YoY ARR Growth' : 'ARR 同比增速',
    m2Value: '+38.0%',
    delta: '+38% YoY',
    bars: [28, 42, 56, 72],
    trendPoints: '29,58 77,44 125,30 173,14',
    samplePrompt: translate('workbench.presetQbrPrompt'),
  },
  {
    id: 'obsidian' as const,
    name: isEn.value ? 'Obsidian Keynote Stage' : '曜石暗场发布 · 技术架构评审',
    scene: isEn.value
      ? 'Product keynotes, AI architecture topology & benchmark launches'
      : '适用于产品发布会、技术架构拓扑评审与大模型压测报告',
    swatches: ['#0b1120', '#38bdf8', '#1e293b'],
    masterToken: 'Master · Obsidian_Keynote_16x9.pptx',
    accentHex: '#38bdf8',
    slideClass: 'bg-[#0b1120] text-slate-50',
    badgeClass: 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-400/30',
    metricCardClass: 'bg-white/[0.05] ring-1 ring-white/10',
    chartPanelClass: 'bg-white/[0.04] ring-1 ring-white/10',
    gridStroke: '#1e293b',
    barMutedFill: '#1e3a5f',
    headerMeta: 'Architecture & Benchmark Keynote',
    tag: isEn.value ? 'Tech Launch' : '架构发布',
    headline: isEn.value
      ? 'Hybrid RAG Pipeline Achieved P95 < 35ms with Zero Hallucination'
      : '端云混合检索架构实现 P95 延迟低于 35ms 且 100% 段落可溯源',
    summary: isEn.value
      ? 'Multi-tenant RBAC isolation ensures zero cross-workspace leakage across 42M indexed vectors.'
      : '基于工作区级细粒度 RBAC 权限隔离，支撑千万级文档分块毫秒级精准召回。',
    m1Label: isEn.value ? 'Citation Precision' : '段落溯源准确率',
    m1Value: '99.6%',
    m2Label: isEn.value ? 'P95 Query Latency' : 'P95 检索响应',
    m2Value: '32 ms',
    delta: '3.4× Faster',
    bars: [34, 48, 62, 76],
    trendPoints: '29,52 77,39 125,25 173,11',
    samplePrompt: translate('workbench.presetArchPrompt'),
  },
  {
    id: 'swiss' as const,
    name: isEn.value ? 'Swiss Consulting Editorial' : '瑞士咨询极简 · 商业解决方案',
    scene: isEn.value
      ? 'Advisory proposals, competitive teardown & executive memos'
      : '适用于管理咨询报告、大客户售前解决方案与商业尽职调查',
    swatches: ['#18181b', '#2563eb', '#f4f4f5'],
    masterToken: 'Master · Swiss_Editorial_16x9.pptx',
    accentHex: '#2563eb',
    slideClass: 'bg-[#fcfcfd] text-zinc-950',
    badgeClass: 'bg-zinc-900 text-white',
    metricCardClass: 'bg-zinc-100/85 ring-1 ring-zinc-200',
    chartPanelClass: 'bg-zinc-100/70 ring-1 ring-zinc-200',
    gridStroke: '#e4e4e7',
    barMutedFill: '#d4d4d8',
    headerMeta: 'Client Advisory Practice · Manufacturing',
    tag: isEn.value ? 'Client Pitch' : '客户提案',
    headline: isEn.value
      ? 'Line Retrofit Delivers Full CapEx Payback Within 5.4 Months'
      : '示范产线视觉质检改造 5.4 个月收回全部投入，良率跃升至 99.4%',
    summary: isEn.value
      ? ' Phased deployment across 12 lines eliminates manual inspection bottlenecks without downtime.'
      : '分三阶段平滑替换 12 条核心产线人工目检工位，零停产完成边缘推理节点部署。',
    m1Label: isEn.value ? 'Defect Escape Cut' : '产线漏检率下降',
    m1Value: '-64.2%',
    m2Label: isEn.value ? 'Annualized ROI' : '年化投资回报率',
    m2Value: '218%',
    delta: '5.4m Payback',
    bars: [22, 39, 58, 74],
    trendPoints: '29,63 77,47 125,28 173,13',
    samplePrompt: translate('workbench.presetPitchPrompt'),
  },
  {
    id: 'emerald' as const,
    name: isEn.value ? 'Verdant Sustainability & ESG' : '产业增长青翠 · 供应链与双碳',
    scene: isEn.value
      ? 'Supply-chain efficiency, ESG disclosures & industrial operations'
      : '适用于供应链效能复盘、绿色制造 ESG 披露与年度运营规划',
    swatches: ['#047857', '#064e3b', '#ecfdf5'],
    masterToken: 'Master · Industrial_Verdant_16x9.pptx',
    accentHex: '#047857',
    slideClass: 'bg-[#f7fbf9] text-slate-950',
    badgeClass: 'bg-emerald-100 text-emerald-900',
    metricCardClass: 'bg-white ring-1 ring-emerald-200/80',
    chartPanelClass: 'bg-white ring-1 ring-emerald-200/75',
    gridStroke: '#d1fae5',
    barMutedFill: '#a7f3d0',
    headerMeta: 'Industrial Operations & ESG Report',
    tag: isEn.value ? 'Operations' : '运营效能',
    headline: isEn.value
      ? 'Smart Scheduling Cut Unit Energy Cost by 19.4% Across 6 Plants'
      : '六大智造基地智能排产联动，单件综合能耗下降 19.4%',
    summary: isEn.value
      ? 'Real-time telemetry and automated weekly PPTX reporting unified plant-floor KPIs.'
      : '打通实时能耗台账与自动化周报母版，实现工厂级双碳指标按周溯源审计。',
    m1Label: isEn.value ? 'On-Time Delivery' : '订单准时交付率',
    m1Value: '98.7%',
    m2Label: isEn.value ? 'Unit Energy Reduction' : '单件能耗降幅',
    m2Value: '-19.4%',
    delta: '+14.2pt OEE',
    bars: [30, 45, 59, 73],
    trendPoints: '29,56 77,42 125,28 173,14',
    samplePrompt: translate('workbench.presetQbrPrompt'),
  },
])

const activeTheme = computed(
  () => visualThemes.value.find((item) => item.id === activeThemeId.value) ?? visualThemes.value[0]!
)

function selectTheme(id: ThemeId) {
  if (activeThemeId.value === id) return
  runStageTransition(() => {
    activeThemeId.value = id
  }, themeGalleryRoot.value)
}

function onThemeKeydown(event: KeyboardEvent, index: number) {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
  event.preventDefault()
  const delta = event.key === 'ArrowDown' ? 1 : -1
  const nextIndex = (index + delta + visualThemes.value.length) % visualThemes.value.length
  const next = visualThemes.value[nextIndex]
  if (!next) return
  selectTheme(next.id)
  document.getElementById(`guest-theme-tab-${next.id}`)?.focus()
}

const guestItems = computed(() => [
  translate('workbench.accessGuest1'),
  translate('workbench.accessGuest2'),
  translate('workbench.accessGuest3'),
  translate('workbench.accessGuest4'),
])

const cloudItems = computed(() => [
  translate('workbench.accessCloud1'),
  translate('workbench.accessCloud2'),
  translate('workbench.accessCloud3'),
  translate('workbench.accessCloud4'),
])
</script>
