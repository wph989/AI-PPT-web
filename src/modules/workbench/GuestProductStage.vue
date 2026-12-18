<template>
  <aside
    ref="stageRoot"
    class="guest-product-stage saas-studio-window rounded-2xl overflow-hidden"
    :aria-label="translate('workbench.stageAria')"
    @pointerenter="hoverPaused = true"
    @pointerleave="hoverPaused = false"
    @focusin="hoverPaused = true"
    @focusout="hoverPaused = false"
  >
    <!-- 演播室桌面窗口顶栏：文稿标识 + 居中三模态分段控制器 + 自动播放控制与直达真实画布动作 -->
    <div
      class="relative flex flex-wrap items-center justify-between gap-3 border-b border-border/85 bg-[#fafbfd] px-4 py-2.5"
    >
      <div class="flex items-center gap-3 min-w-0">
        <div class="hidden sm:flex items-center gap-1.5" aria-hidden="true">
          <span class="size-2.5 rounded-full bg-slate-300" />
          <span class="size-2.5 rounded-full bg-slate-300" />
          <span class="size-2.5 rounded-full bg-slate-300" />
        </div>
        <span class="hidden sm:block h-3.5 w-px bg-border" aria-hidden="true" />
        <span class="truncate text-[0.8125rem] font-semibold text-foreground">
          {{ isEn ? '2026_Q4_Manufacturing_Vision_ROI.pptx' : '2026_Q4_智能制造视觉质检方案.pptx' }}
        </span>
        <span
          class="hidden md:inline-flex items-center rounded-md bg-secondary px-2 py-0.5 text-[0.6875rem] font-semibold text-muted-foreground tabular-nums"
        >
          {{ proposalApplied ? 'Rev 5' : 'Rev 4' }} · 16:9
        </span>
      </div>

      <!-- 居中平滑滑块分段页签 -->
      <div
        role="tablist"
        :aria-label="translate('workbench.stageAria')"
        class="relative isolate inline-grid grid-flow-col auto-cols-fr items-center rounded-lg bg-secondary p-[3px] min-w-[300px] sm:min-w-[396px]"
        :style="{
          '--segment-count': tabs.length,
          '--segment-index': activeIndex,
        }"
      >
        <span class="stage-tab-pill" aria-hidden="true" />
        <button
          v-for="(tab, idx) in tabs"
          :key="tab.id"
          :id="`guest-stage-tab-${tab.id}`"
          type="button"
          role="tab"
          :aria-selected="activeTab === tab.id"
          :aria-controls="`guest-stage-panel-${tab.id}`"
          :tabindex="activeTab === tab.id ? 0 : -1"
          class="relative z-10 inline-flex min-h-7 items-center justify-center gap-1.5 rounded-md px-3 py-1 text-[0.78125rem] font-semibold transition-colors cursor-pointer truncate"
          :class="
            activeTab === tab.id ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
          "
          @click="selectTab(tab.id)"
          @keydown="onKeydown($event, idx)"
        >
          <component
            :is="tab.icon"
            class="size-3.5 shrink-0"
            :class="activeTab === tab.id ? 'text-primary' : ''"
            aria-hidden="true"
          />
          <span class="truncate">{{ tab.label }}</span>
        </button>
      </div>

      <div class="flex items-center gap-1.5">
        <!-- 遵循 modern-web-guidance motion 规范：动态切换播放/暂停按钮文案时严禁同时设置 aria-pressed -->
        <button
          v-if="!prefersReducedMotion"
          type="button"
          class="inline-flex h-8 items-center gap-1.5 rounded-md border border-border/80 bg-white px-2.5 text-[0.75rem] font-semibold text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground cursor-pointer"
          @click="toggleAutoPlay"
        >
          <Pause v-if="isAutoRunning" class="size-3.5 text-primary" aria-hidden="true" />
          <Play v-else class="size-3.5 text-primary" aria-hidden="true" />
          <span class="hidden xl:inline">{{
            translate(isAutoRunning ? 'workbench.stagePause' : 'workbench.stagePlay')
          }}</span>
          <span class="sr-only xl:hidden">{{
            translate(isAutoRunning ? 'workbench.stagePause' : 'workbench.stagePlay')
          }}</span>
        </button>

        <Button
          variant="ghost"
          size="sm"
          class="hidden lg:inline-flex text-primary hover:bg-[var(--status-brand-bg)] hover:text-primary"
          @click="emit('createBlank', $event)"
        >
          {{ translate('workbench.stageTryCanvas') }}
          <ArrowUpRight class="size-3.5" aria-hidden="true" />
        </Button>
      </div>

      <!-- 实时自动演示节拍进度丝带（悬停或暂停时静止） -->
      <div
        v-if="!prefersReducedMotion"
        class="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-transparent overflow-hidden"
        aria-hidden="true"
      >
        <div
          :key="`${activeTab}-${beatTick}`"
          class="stage-autoplay-bar h-full bg-primary/75"
          :class="isAutoRunning ? 'is-running' : 'is-paused'"
        />
      </div>
    </div>

    <!-- 桌面级三栏微缩演播室主体：左栏幻灯片胶片 + 中栏大幅 16:9 画板 + 右栏上下文协作检视器 -->
    <div class="grid grid-cols-1 lg:grid-cols-[184px_minmax(0,1fr)_308px] min-h-[436px]">
      <!-- 左栏：可点击切换的 3 页幻灯片缩略图胶片 -->
      <div
        class="hidden lg:flex flex-col justify-between border-r border-border/80 bg-[#f8f9fb] p-3.5"
      >
        <div class="space-y-2.5">
          <div class="flex items-center justify-between px-1">
            <span class="text-[0.75rem] font-semibold text-muted-foreground">{{
              isEn ? 'Slides (3)' : '页面胶片 (3)'
            }}</span>
            <span class="text-[0.6875rem] text-muted-foreground tabular-nums">16:9</span>
          </div>

          <button
            v-for="slide in filmstripSlides"
            :key="slide.num"
            type="button"
            class="group flex w-full items-start gap-2 rounded-lg p-1.5 text-left transition-colors cursor-pointer"
            :class="
              activeSlide === slide.num ? 'bg-[var(--status-brand-bg)]/85' : 'hover:bg-secondary/90'
            "
            @click="selectSlide(slide.num)"
          >
            <span
              class="mt-0.5 text-[0.6875rem] font-bold tabular-nums"
              :class="activeSlide === slide.num ? 'text-primary' : 'text-muted-foreground'"
            >
              0{{ slide.num }}
            </span>
            <div
              class="flex-1 aspect-[16/9] rounded-md bg-white p-2 shadow-2xs ring-1 transition-all flex flex-col justify-between"
              :class="
                activeSlide === slide.num
                  ? 'ring-2 ring-primary'
                  : 'ring-border group-hover:ring-slate-300'
              "
            >
              <div class="space-y-1">
                <div
                  class="h-1.5 rounded-full"
                  :class="activeSlide === slide.num ? 'w-3/4 bg-foreground' : 'w-2/3 bg-slate-400'"
                />
                <div class="h-1 w-1/2 rounded-full bg-slate-200" />
              </div>
              <div v-if="slide.num === 3" class="grid grid-cols-4 items-end gap-0.5 h-4 pt-1">
                <span class="h-1.5 rounded-2xs bg-slate-200" />
                <span class="h-2.5 rounded-2xs bg-blue-200" />
                <span class="h-3 rounded-2xs bg-blue-400" />
                <span class="h-4 rounded-2xs bg-primary" />
              </div>
              <div v-else-if="slide.num === 2" class="grid grid-cols-3 gap-1 pt-1">
                <span class="h-3 rounded-2xs bg-slate-100 ring-1 ring-slate-200" />
                <span class="h-3 rounded-2xs bg-blue-50 ring-1 ring-blue-200" />
                <span class="h-3 rounded-2xs bg-slate-100 ring-1 ring-slate-200" />
              </div>
              <div v-else class="h-1 w-1/3 rounded-full bg-primary/70" />
            </div>
          </button>
        </div>

        <div class="px-1 pt-3 border-t border-border/70 space-y-1">
          <div class="flex items-center gap-1.5 text-[0.6875rem] font-semibold text-foreground">
            <span
              class="size-1.5 rounded-full"
              :class="isAutoRunning ? 'bg-emerald-500' : 'bg-slate-400'"
              aria-hidden="true"
            />
            <span>{{
              isAutoRunning
                ? isEn
                  ? 'Live Tour Active'
                  : '动态实景巡演中'
                : isEn
                  ? 'Interactive Manual Mode'
                  : '悬停交互模式'
            }}</span>
          </div>
          <p class="m-0 text-[0.6875rem] text-muted-foreground">
            {{
              isEn ? 'Hover to pause & inspect any slide' : '悬停自动暂驻，可任意点击缩略图与图层'
            }}
          </p>
        </div>
      </div>

      <!-- 中栏：纯净中性灯箱舞台与大幅 16:9 真实比例演示画板 + 浮动矢量工具条 -->
      <div
        class="bg-[#eceff4] p-5 sm:p-7 flex flex-col items-center justify-center gap-3 relative overflow-hidden"
      >
        <!-- 顶部微缩矢量工具栏（画布模式下高亮当前选中图层工具） -->
        <div
          class="hidden sm:inline-flex items-center gap-1 rounded-full border border-white/80 bg-white/90 backdrop-blur-md px-2.5 py-1 shadow-xs text-[0.72rem] font-medium text-slate-600"
          aria-hidden="true"
        >
          <span
            class="rounded-full px-2 py-0.5 transition-colors"
            :class="
              activeTab === 'cite' ? 'bg-[var(--status-brand-bg)] font-semibold text-primary' : ''
            "
          >
            {{ isEn ? 'RAG Grounded' : 'RAG 段落溯源' }}
          </span>
          <span class="text-slate-300">·</span>
          <span
            class="rounded-full px-2 py-0.5 transition-colors"
            :class="
              activeTab === 'diff' ? 'bg-[var(--status-brand-bg)] font-semibold text-primary' : ''
            "
          >
            {{ isEn ? 'Slide Diff' : '单页版式重排' }}
          </span>
          <span class="text-slate-300">·</span>
          <span
            class="rounded-full px-2 py-0.5 transition-colors"
            :class="
              activeTab === 'canvas' ? 'bg-[var(--status-brand-bg)] font-semibold text-primary' : ''
            "
          >
            {{ isEn ? 'PPTist Vector 16:9' : 'PPTist 矢量编辑' }}
          </span>
        </div>

        <div
          class="w-full max-w-[650px] aspect-[16/9] rounded-lg bg-white p-6 sm:p-7 shadow-[0_22px_48px_-16px_rgb(12_17_29/18%),0_2px_6px_-1px_rgb(12_17_29/6%)] flex flex-col justify-between text-slate-900 relative transition-transform duration-300 ease-[var(--ease-apple)]"
        >
          <!-- 第 01 页：高管汇报封面页 -->
          <template v-if="activeSlide === 1">
            <div class="flex items-center justify-between text-[0.75rem] text-slate-500">
              <span class="font-semibold text-primary">Pagecraft Enterprise Briefing</span>
              <span class="tabular-nums">2026 Q4</span>
            </div>
            <div class="space-y-3 my-auto">
              <div class="h-1 w-10 rounded-full bg-primary" />
              <h3
                class="m-0 text-xl sm:text-2xl font-extrabold tracking-tight text-slate-950 leading-snug"
              >
                {{
                  isEn
                    ? 'Edge Vision Quality Inspection & Line ROI Masterplan'
                    : '制造业边缘视觉质检产线改造与投资回报评估'
                }}
              </h3>
              <p class="m-0 text-[0.8125rem] text-slate-500 max-w-md">
                {{
                  isEn
                    ? 'Grounded in Q3 audit data & verified financial models across 12 production lines.'
                    : '基于 Q3 产线质量审计报告与财务核算表自动溯源生成，覆盖 12 条核心示范产线。'
                }}
              </p>
            </div>
            <div class="grid grid-cols-3 gap-4 border-t border-slate-100 pt-3 text-[0.75rem]">
              <div>
                <span class="block text-slate-400">{{
                  isEn ? 'Pilot Lines' : '覆盖示范产线'
                }}</span>
                <strong class="text-sm font-bold text-slate-900 tabular-nums">{{
                  isEn ? '12 Lines' : '12 条'
                }}</strong>
              </div>
              <div>
                <span class="block text-slate-400">{{
                  isEn ? 'First-Pass Yield' : '综合直通良率'
                }}</span>
                <strong class="text-sm font-bold text-primary tabular-nums">99.4%</strong>
              </div>
              <div>
                <span class="block text-slate-400">{{
                  isEn ? 'Payback Period' : '净投资回收期'
                }}</span>
                <strong class="text-sm font-bold text-slate-900 tabular-nums">{{
                  isEn ? '5.4 Months' : '5.4 个月'
                }}</strong>
              </div>
            </div>
          </template>

          <!-- 第 02 页：系统架构拓扑页 -->
          <template v-else-if="activeSlide === 2">
            <div class="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 class="m-0 text-[0.9375rem] sm:text-base font-bold text-slate-950">
                {{
                  isEn
                    ? 'End-to-End Edge Vision & Knowledge Pipeline'
                    : '端云协同视觉质检与知识归档技术拓扑'
                }}
              </h3>
              <span class="text-[0.6875rem] font-semibold text-slate-400 tabular-nums"
                >02 / 03</span
              >
            </div>
            <div class="grid grid-cols-3 gap-3 my-auto py-2">
              <div
                v-for="(node, nIdx) in archNodes"
                :key="node.step"
                class="bg-slate-50/90 rounded-lg p-3 space-y-1.5 relative"
              >
                <span class="text-[0.6875rem] font-bold text-primary tabular-nums">{{
                  node.step
                }}</span>
                <strong class="block text-[0.8125rem] font-bold text-slate-900">{{
                  node.title
                }}</strong>
                <p class="m-0 text-[0.72rem] text-slate-500 leading-snug">{{ node.desc }}</p>
                <span
                  v-if="nIdx < 2"
                  aria-hidden="true"
                  class="hidden sm:block absolute -right-2.5 top-1/2 -translate-y-1/2 text-slate-300 font-bold"
                  >→</span
                >
              </div>
            </div>
            <div
              class="flex items-center justify-between border-t border-slate-100 pt-2.5 text-[0.72rem] text-slate-500"
            >
              <span>{{
                isEn
                  ? 'All vector shapes remain editable after .pptx export'
                  : '架构节点均为原生 PPTX 矢量形状，导出后可在本地自由拖拽改字'
              }}</span>
              <span class="font-semibold text-primary tabular-nums">P95 &lt; 35ms</span>
            </div>
          </template>

          <!-- 第 03 页：核心实证舞台（随顶部三大模式实时联动响应） -->
          <template v-else>
            <!-- 幻灯片页眉 -->
            <div class="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
              <div
                class="relative rounded px-1 -mx-1 transition-all"
                :class="
                  activeTab === 'canvas' && selectedLayer === 'title'
                    ? 'ring-2 ring-primary bg-blue-50/40 cursor-pointer'
                    : activeTab === 'canvas'
                      ? 'hover:bg-slate-50 cursor-pointer'
                      : ''
                "
                @click="activeTab === 'canvas' && (selectedLayer = 'title')"
              >
                <h3
                  class="m-0 text-[0.9375rem] sm:text-[1.0625rem] font-extrabold tracking-tight text-slate-950"
                >
                  {{
                    activeTab === 'diff'
                      ? isEn
                        ? 'Q4 Core Revenue Growth & Margin Structure'
                        : 'Q4 核心营收增长与毛利结构拆解'
                      : isEn
                        ? 'Edge Vision Yield Gain & Line Payback Forecast'
                        : '视觉质检产线良率跃迁与投资回报测算'
                  }}
                </h3>
                <template v-if="activeTab === 'canvas' && selectedLayer === 'title'">
                  <span
                    class="pointer-events-none absolute -top-1 -left-1 size-2 bg-white border-2 border-primary"
                    aria-hidden="true"
                  />
                  <span
                    class="pointer-events-none absolute -bottom-1 -right-1 size-2 bg-white border-2 border-primary"
                    aria-hidden="true"
                  />
                </template>
              </div>

              <button
                v-if="activeTab === 'canvas'"
                type="button"
                class="relative rounded px-2 py-0.5 text-[0.6875rem] font-bold transition-all cursor-pointer shrink-0"
                :class="
                  selectedLayer === 'lock'
                    ? 'bg-blue-50 text-primary ring-2 ring-primary'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                "
                @click="selectedLayer = 'lock'"
              >
                {{ isEn ? 'Brand Master Locked' : '企业母版锁定层' }}
              </button>
              <span
                v-else
                class="inline-flex items-center gap-1.5 text-[0.72rem] font-bold text-primary tabular-nums shrink-0"
              >
                <span class="size-1.5 rounded-full bg-primary" aria-hidden="true" />
                {{
                  activeTab === 'cite'
                    ? `${activeSource} → P03`
                    : proposalApplied
                      ? 'Rev 5 · Applied'
                      : 'Slide 03 Preview'
                }}
              </span>
            </div>

            <!-- 模式 B 专属：纯文字原稿 vs 高管看板 vs 双栏矩阵 实时版式变形 -->
            <template v-if="activeTab === 'diff'">
              <div
                v-if="activeProposal === 'raw'"
                class="stage-reveal my-auto space-y-2.5 py-2 text-[0.8125rem] text-slate-600"
              >
                <p class="m-0 pl-3 border-l-2 border-slate-300">
                  {{
                    isEn
                      ? 'Enterprise ARR reached 128M (+38% YoY), overall gross margin up 4.2 percentage points.'
                      : '企业版年度经常性收入达 1.28 亿元（同比 +38%），综合毛利率同比提升 4.2 个百分点。'
                  }}
                </p>
                <p class="m-0 pl-3 border-l-2 border-slate-300">
                  {{
                    isEn
                      ? 'Seat expansion contributed 62% of net new Q4 bookings with 118% net retention.'
                      : '存量客户席位增购贡献 Q4 净新增签约额的 62%，大客户净留存率保持 118%。'
                  }}
                </p>
                <p class="m-0 pl-3 border-l-2 border-slate-300">
                  {{
                    isEn
                      ? 'Standardized masters reduced proposal delivery cycle from 14 days to 4.5 days.'
                      : '标准化母版与知识库联动将平均方案交付周期从 14 天压缩至 4.5 天。'
                  }}
                </p>
              </div>

              <div v-else-if="activeProposal === 'kpi'" class="stage-reveal my-auto space-y-4 py-1">
                <div class="grid grid-cols-3 divide-x divide-slate-100">
                  <div class="pr-4">
                    <span class="block text-[0.72rem] text-slate-500">{{
                      isEn ? 'Enterprise ARR' : '年度经常性收入'
                    }}</span>
                    <strong
                      class="mt-1 block text-2xl font-extrabold tracking-tight text-slate-950 tabular-nums"
                      >¥1.28亿</strong
                    >
                    <span class="text-[0.72rem] font-bold text-primary tabular-nums"
                      >+38.0% YoY</span
                    >
                  </div>
                  <div class="px-4">
                    <span class="block text-[0.72rem] text-slate-500">{{
                      isEn ? 'Net Dollar Retention' : '净收入留存率'
                    }}</span>
                    <strong
                      class="mt-1 block text-2xl font-extrabold tracking-tight text-slate-950 tabular-nums"
                      >118%</strong
                    >
                    <span class="text-[0.72rem] font-bold text-emerald-700 tabular-nums"
                      >+4.2pt {{ isEn ? 'Margin' : '毛利率' }}</span
                    >
                  </div>
                  <div class="pl-4">
                    <span class="block text-[0.72rem] text-slate-500">{{
                      isEn ? 'Delivery Cycle' : '方案交付周期'
                    }}</span>
                    <strong
                      class="mt-1 block text-2xl font-extrabold tracking-tight text-slate-950 tabular-nums"
                      >{{ isEn ? '4.5d' : '4.5 天' }}</strong
                    >
                    <span class="text-[0.72rem] font-bold text-primary tabular-nums"
                      >14d → 4.5d</span
                    >
                  </div>
                </div>
                <div
                  class="rounded-lg bg-slate-50 px-3.5 py-2 text-[0.75rem] text-slate-700 flex items-center justify-between"
                >
                  <span class="font-medium">{{
                    isEn
                      ? 'Expansion bookings now contribute 62% of net new growth.'
                      : '结论：存量席位增购已贡献 62% 净增长，标准化交付显著释放毛利空间。'
                  }}</span>
                </div>
              </div>

              <div
                v-else
                class="stage-reveal my-auto grid grid-cols-[1.15fr_0.85fr] gap-5 items-center py-1"
              >
                <div class="space-y-3">
                  <div class="space-y-1">
                    <div class="flex justify-between text-[0.75rem] font-semibold text-slate-800">
                      <span>{{ isEn ? 'Seat Expansion Bookings' : '存量客户席位增购' }}</span>
                      <span class="text-primary tabular-nums">62%</span>
                    </div>
                    <div class="h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div class="h-full w-[62%] rounded-full bg-primary" />
                    </div>
                  </div>
                  <div class="space-y-1">
                    <div class="flex justify-between text-[0.75rem] font-semibold text-slate-800">
                      <span>{{ isEn ? 'New Enterprise Logos' : '新签行业标杆客户' }}</span>
                      <span class="text-slate-600 tabular-nums">38%</span>
                    </div>
                    <div class="h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div class="h-full w-[38%] rounded-full bg-slate-700" />
                    </div>
                  </div>
                </div>
                <div class="bg-blue-50/75 rounded-xl p-4 space-y-1">
                  <span class="text-[0.72rem] font-semibold text-primary">{{
                    isEn ? 'Delivery Velocity' : '方案交付提速倍数'
                  }}</span>
                  <strong class="block text-3xl font-extrabold text-slate-950 tabular-nums"
                    >3.1×</strong
                  >
                  <span class="block text-[0.72rem] text-slate-600 tabular-nums"
                    >14 {{ isEn ? 'days' : '天' }} → 4.5 {{ isEn ? 'days' : '天' }}</span
                  >
                </div>
              </div>
            </template>

            <!-- 模式 A & 模式 C 共用高精度数据图表版面（支持溯源联动与矢量选框检视） -->
            <div v-else class="my-auto grid grid-cols-[0.95fr_1.05fr] gap-6 items-center py-1">
              <!-- 左半幅：去框线化的高管双指标排版 -->
              <div class="divide-y divide-slate-100">
                <div
                  class="pb-3 transition-all duration-300 cursor-pointer rounded-lg px-2 -mx-2"
                  :class="
                    activeTab === 'cite' && activeSource === 'S01'
                      ? 'bg-blue-50/80 ring-1 ring-blue-200/80'
                      : 'hover:bg-slate-50/80'
                  "
                  @click="focusCitation('S01')"
                >
                  <div class="flex items-center justify-between">
                    <span class="text-[0.75rem] font-medium text-slate-500">{{
                      isEn ? 'Defect Escape Reduction' : '产线漏检率同比下降'
                    }}</span>
                    <span
                      class="rounded px-1.5 py-0.5 text-[0.6875rem] font-bold tabular-nums transition-colors"
                      :class="
                        activeSource === 'S01'
                          ? 'bg-primary text-white'
                          : 'bg-slate-100 text-slate-600'
                      "
                      >[S01]</span
                    >
                  </div>
                  <div class="mt-1 flex items-baseline gap-2.5">
                    <strong
                      class="text-2xl sm:text-[1.65rem] font-extrabold tracking-tight text-slate-950 tabular-nums"
                      >-64.2%</strong
                    >
                    <span class="text-[0.75rem] font-semibold text-emerald-700 tabular-nums"
                      >99.4% {{ isEn ? 'Yield' : '良率' }}</span
                    >
                  </div>
                </div>

                <div
                  class="pt-3 transition-all duration-300 cursor-pointer rounded-lg px-2 -mx-2"
                  :class="
                    activeTab === 'cite' && activeSource === 'S02'
                      ? 'bg-blue-50/80 ring-1 ring-blue-200/80'
                      : 'hover:bg-slate-50/80'
                  "
                  @click="focusCitation('S02')"
                >
                  <div class="flex items-center justify-between">
                    <span class="text-[0.75rem] font-medium text-slate-500">{{
                      isEn ? 'Net CapEx Payback' : '单线改造净回收期'
                    }}</span>
                    <span
                      class="rounded px-1.5 py-0.5 text-[0.6875rem] font-bold tabular-nums transition-colors"
                      :class="
                        activeSource === 'S02'
                          ? 'bg-primary text-white'
                          : 'bg-slate-100 text-slate-600'
                      "
                      >[S02]</span
                    >
                  </div>
                  <div class="mt-1 flex items-baseline gap-2.5">
                    <strong
                      class="text-2xl sm:text-[1.65rem] font-extrabold tracking-tight text-slate-950 tabular-nums"
                      >{{ isEn ? '5.4 mos' : '5.4 个月' }}</strong
                    >
                    <span class="text-[0.75rem] font-semibold text-primary tabular-nums"
                      >ROI 218%</span
                    >
                  </div>
                </div>
              </div>

              <!-- 右半幅：原生矢量柱状趋势图（画布模式下展示真实 8 点矢量控制柄） -->
              <div
                class="relative rounded-xl bg-slate-50/90 p-3.5 transition-all"
                :class="
                  activeTab === 'canvas'
                    ? selectedLayer === 'chart'
                      ? 'ring-2 ring-primary bg-blue-50/35 cursor-pointer'
                      : 'hover:ring-1 hover:ring-slate-300 cursor-pointer'
                    : ''
                "
                @click="activeTab === 'canvas' && (selectedLayer = 'chart')"
              >
                <div class="flex items-center justify-between mb-2">
                  <span class="text-[0.72rem] font-bold text-slate-700">{{
                    activeSource === 'S01'
                      ? isEn
                        ? 'Quarterly Yield Climb (%)'
                        : '季度直通良率爬坡 (%)'
                      : isEn
                        ? 'Cumulative Net Return'
                        : '单线累计净收益曲线'
                  }}</span>
                  <span class="text-[0.6875rem] font-bold text-primary tabular-nums">{{
                    activeSource === 'S01' ? '+11.8 pt' : '+¥4.2M'
                  }}</span>
                </div>

                <svg viewBox="0 0 200 92" class="w-full h-24 overflow-visible" aria-hidden="true">
                  <line x1="0" y1="76" x2="200" y2="76" stroke="#cbd5e1" stroke-width="1" />
                  <line
                    x1="0"
                    y1="40"
                    x2="200"
                    y2="40"
                    stroke="#e2e8f0"
                    stroke-dasharray="3 3"
                    stroke-width="1"
                  />
                  <line x1="0" y1="12" x2="200" y2="12" stroke="#f1f5f9" stroke-width="1" />
                  <g v-for="(bar, idx) in activeChartBars" :key="idx">
                    <rect
                      :x="16 + idx * 46"
                      :y="76 - bar.height"
                      width="26"
                      :height="bar.height"
                      rx="4"
                      :fill="idx === 3 ? '#1d4ed8' : idx === 2 ? '#60a5fa' : '#cbd5e1'"
                      class="transition-all duration-500"
                    />
                    <text
                      :x="29 + idx * 46"
                      y="89"
                      text-anchor="middle"
                      fill="#64748b"
                      font-size="9.5"
                      font-weight="600"
                    >
                      {{ bar.label }}
                    </text>
                  </g>
                </svg>

                <!-- 矢量画布选中态控制柄与尺寸浮标 -->
                <template v-if="activeTab === 'canvas' && selectedLayer === 'chart'">
                  <span
                    class="pointer-events-none absolute -top-1.5 -left-1.5 size-2.5 bg-white border-2 border-primary"
                    aria-hidden="true"
                  />
                  <span
                    class="pointer-events-none absolute -top-1.5 -right-1.5 size-2.5 bg-white border-2 border-primary"
                    aria-hidden="true"
                  />
                  <span
                    class="pointer-events-none absolute -bottom-1.5 -left-1.5 size-2.5 bg-white border-2 border-primary"
                    aria-hidden="true"
                  />
                  <span
                    class="pointer-events-none absolute -bottom-1.5 -right-1.5 size-2.5 bg-white border-2 border-primary"
                    aria-hidden="true"
                  />
                  <span
                    class="pointer-events-none absolute -top-6 right-0 rounded bg-primary px-1.5 py-0.5 text-[0.625rem] font-bold text-white tabular-nums"
                  >
                    320 × 180 · ECharts Vector
                  </span>
                </template>
              </div>
            </div>

            <!-- 幻灯片页脚 -->
            <div
              class="flex items-center justify-between border-t border-slate-100 pt-2 text-[0.6875rem] text-slate-400"
            >
              <span>Pagecraft Confidential · Manufacturing Practice</span>
              <span class="tabular-nums">03 / 03</span>
            </div>
          </template>
        </div>
      </div>

      <!-- 右栏：上下文智能侧面板（随模式切换溯源核验 / AI 提案列表 / 矢量属性面板） -->
      <div
        class="border-t lg:border-t-0 lg:border-l border-border/80 bg-card flex flex-col justify-between p-5"
      >
        <!-- 右栏 A：知识库段落溯源面板 -->
        <div
          v-show="activeTab === 'cite'"
          id="guest-stage-panel-cite"
          role="tabpanel"
          aria-labelledby="guest-stage-tab-cite"
          class="stage-reveal flex-1 flex flex-col justify-between gap-4"
        >
          <div class="space-y-4">
            <div class="flex items-center justify-between">
              <h4 class="m-0 text-[0.8125rem] font-bold text-foreground">
                {{ isEn ? 'Page Citations (2)' : '本页关联资料引用 (2)' }}
              </h4>
              <Badge tone="brand" effect="soft">{{
                isEn ? 'Sources Only' : '仅使用所选资料'
              }}</Badge>
            </div>

            <div class="space-y-2.5">
              <button
                v-for="src in citationSources"
                :key="src.code"
                type="button"
                class="w-full rounded-xl p-3 text-left transition-all cursor-pointer"
                :class="
                  activeSource === src.code
                    ? 'bg-[var(--status-brand-bg)]/90 ring-1 ring-[var(--status-brand-border)]'
                    : 'bg-secondary/55 hover:bg-secondary'
                "
                @click="focusCitation(src.code)"
              >
                <div class="flex items-center justify-between gap-2">
                  <span class="flex items-center gap-1.5 min-w-0">
                    <span
                      class="rounded px-1.5 py-0.5 text-[0.6875rem] font-bold tabular-nums shrink-0"
                      :class="
                        activeSource === src.code
                          ? 'bg-primary text-white'
                          : 'bg-card text-foreground'
                      "
                      >{{ src.code }}</span
                    >
                    <span class="truncate text-[0.78125rem] font-semibold text-foreground">{{
                      src.file
                    }}</span>
                  </span>
                  <span class="text-[0.6875rem] font-semibold text-primary tabular-nums shrink-0">{{
                    src.page
                  }}</span>
                </div>
                <p class="m-0 mt-1.5 text-[0.75rem] leading-relaxed text-[var(--text-secondary)]">
                  {{ src.excerpt }}
                </p>
              </button>
            </div>
          </div>

          <div class="border-t border-border/75 pt-3.5 space-y-1">
            <p class="m-0 text-[0.8125rem] font-semibold text-foreground">
              {{ translate('workbench.stageCiteTitle') }}
            </p>
            <p class="m-0 text-[0.75rem] leading-relaxed text-muted-foreground">
              {{ translate('workbench.stageCiteDesc') }}
            </p>
          </div>
        </div>

        <!-- 右栏 B：AI 单页提案精修面板 -->
        <div
          v-show="activeTab === 'diff'"
          id="guest-stage-panel-diff"
          role="tabpanel"
          aria-labelledby="guest-stage-tab-diff"
          class="stage-reveal flex-1 flex flex-col justify-between gap-4"
        >
          <div class="space-y-3.5">
            <div class="flex items-center justify-between">
              <h4 class="m-0 text-[0.8125rem] font-bold text-foreground">
                {{ isEn ? 'Scoped Slide Proposals' : '单页版式候选提案' }}
              </h4>
              <Badge tone="success" effect="soft">{{
                isEn ? 'Slide 03 Only' : '仅作用于第 03 页'
              }}</Badge>
            </div>

            <div
              class="rounded-xl bg-secondary/65 px-3 py-2.5 text-[0.75rem] text-[var(--text-secondary)] leading-relaxed"
            >
              {{
                isEn
                  ? '“Turn Slide 03 bullets into an executive KPI board without touching other slides.”'
                  : '“把第 03 页纯文字要点重组为高管一眼能扫读的量化看板，保留其他页手改排版。”'
              }}
            </div>

            <div
              class="space-y-1.5"
              role="group"
              :aria-label="isEn ? 'Choose proposal layout' : '切换单页提案版式'"
            >
              <button
                v-for="variant in proposalVariants"
                :key="variant.id"
                type="button"
                class="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-[0.78125rem] transition-colors cursor-pointer"
                :class="
                  activeProposal === variant.id
                    ? 'bg-[var(--status-brand-bg)] font-semibold text-[var(--status-brand-fg)] ring-1 ring-[var(--status-brand-border)]'
                    : 'bg-secondary/45 text-[var(--text-secondary)] hover:bg-secondary'
                "
                @click="switchProposal(variant.id)"
              >
                <span>{{ variant.label }}</span>
                <span class="text-[0.6875rem] tabular-nums opacity-80">{{ variant.tag }}</span>
              </button>
            </div>

            <Button
              size="sm"
              class="w-full"
              :variant="proposalApplied ? 'secondary' : 'default'"
              @click="proposalApplied = !proposalApplied"
            >
              <CheckCircle2
                v-if="proposalApplied"
                class="size-3.5 text-[var(--status-success-fg)]"
                aria-hidden="true"
              />
              {{
                proposalApplied
                  ? isEn
                    ? 'Applied to Revision 5'
                    : '已采用并推进至修订 Rev 5'
                  : isEn
                    ? 'Simulate Apply Proposal'
                    : '预览一键采用此版式'
              }}
            </Button>
          </div>

          <div class="border-t border-border/75 pt-3.5 space-y-1">
            <p class="m-0 text-[0.8125rem] font-semibold text-foreground">
              {{ translate('workbench.stageDiffTitle') }}
            </p>
            <p class="m-0 text-[0.75rem] leading-relaxed text-muted-foreground">
              {{ translate('workbench.stageDiffDesc') }}
            </p>
          </div>
        </div>

        <!-- 右栏 C：原生 PPTX 矢量图层属性面板 -->
        <div
          v-show="activeTab === 'canvas'"
          id="guest-stage-panel-canvas"
          role="tabpanel"
          aria-labelledby="guest-stage-tab-canvas"
          class="stage-reveal flex-1 flex flex-col justify-between gap-4"
        >
          <div class="space-y-4">
            <div class="flex items-center justify-between">
              <h4 class="m-0 text-[0.8125rem] font-bold text-foreground">
                {{ isEn ? 'Vector Layer Inspector' : '原生矢量图层属性' }}
              </h4>
              <Badge tone="neutral" effect="soft">.pptx</Badge>
            </div>

            <div class="space-y-2">
              <button
                v-for="layer in canvasLayers"
                :key="layer.id"
                type="button"
                class="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-[0.78125rem] transition-colors cursor-pointer"
                :class="
                  selectedLayer === layer.id
                    ? 'bg-[var(--status-brand-bg)] font-semibold text-[var(--status-brand-fg)] ring-1 ring-[var(--status-brand-border)]'
                    : 'bg-secondary/45 text-[var(--text-secondary)] hover:bg-secondary'
                "
                @click="focusCanvasLayer(layer.id)"
              >
                <span>{{ layer.name }}</span>
                <span class="text-[0.6875rem] font-mono opacity-80">{{ layer.spec }}</span>
              </button>
            </div>

            <Button size="sm" class="w-full" @click="emit('createBlank', $event)">
              {{ translate('workbench.stageTryCanvas') }}
              <ArrowUpRight class="size-3.5" aria-hidden="true" />
            </Button>
          </div>

          <div class="border-t border-border/75 pt-3.5 space-y-1">
            <p class="m-0 text-[0.8125rem] font-semibold text-foreground">
              {{ translate('workbench.stageCanvasTitle') }}
            </p>
            <p class="m-0 text-[0.75rem] leading-relaxed text-muted-foreground">
              {{ translate('workbench.stageCanvasDesc') }}
            </p>
          </div>
        </div>
      </div>
    </div>
  </aside>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import {
  ArrowUpRight,
  BookOpenCheck,
  CheckCircle2,
  GitCompareArrows,
  Layers,
  Pause,
  Play,
} from '@lucide/vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import { runStageTransition } from '@/lib/spotlight'
import { useLocale } from './messages'

const emit = defineEmits<{
  createBlank: [event: MouseEvent]
}>()

const { locale, translate } = useLocale()
const isEn = computed(() => locale.value === 'en-US')
const stageRoot = ref<HTMLElement | null>(null)

type StageId = 'cite' | 'diff' | 'canvas'
const activeTab = ref<StageId>('cite')
const activeSlide = ref<1 | 2 | 3>(3)
const activeSource = ref<'S01' | 'S02'>('S01')
const activeProposal = ref<'raw' | 'kpi' | 'matrix'>('kpi')
const proposalApplied = ref(false)
const selectedLayer = ref<'chart' | 'title' | 'lock'>('chart')

const manualPaused = ref(false)
const hoverPaused = ref(false)
const prefersReducedMotion = ref(false)
const beatTick = ref(0)

const isAutoRunning = computed(
  () => !prefersReducedMotion.value && !manualPaused.value && !hoverPaused.value
)

// 自动演示编排序列：自动展示溯源切源 -> 单页版式从草稿变形为看板与双栏 -> 原生矢量控制柄检视
const demoSequence: Array<() => void> = [
  () => {
    activeTab.value = 'cite'
    activeSlide.value = 3
    activeSource.value = 'S02'
  },
  () => {
    activeTab.value = 'diff'
    activeSlide.value = 3
    activeProposal.value = 'raw'
    proposalApplied.value = false
  },
  () => {
    activeTab.value = 'diff'
    activeSlide.value = 3
    activeProposal.value = 'kpi'
    proposalApplied.value = true
  },
  () => {
    activeTab.value = 'canvas'
    activeSlide.value = 3
    selectedLayer.value = 'chart'
  },
  () => {
    activeTab.value = 'canvas'
    activeSlide.value = 3
    selectedLayer.value = 'title'
  },
  () => {
    activeTab.value = 'cite'
    activeSlide.value = 3
    activeSource.value = 'S01'
  },
]

let seqCursor = 0
let autoTimer: ReturnType<typeof setInterval> | null = null
let motionQuery: MediaQueryList | null = null

function onMotionChange(e: MediaQueryListEvent) {
  prefersReducedMotion.value = e.matches
}

onMounted(() => {
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    prefersReducedMotion.value = motionQuery.matches
    motionQuery.addEventListener('change', onMotionChange)
  }
  autoTimer = setInterval(() => {
    if (!isAutoRunning.value) return
    const step = demoSequence[seqCursor % demoSequence.length]
    seqCursor += 1
    beatTick.value += 1
    step?.()
  }, 3600)
})

onBeforeUnmount(() => {
  if (autoTimer) clearInterval(autoTimer)
  motionQuery?.removeEventListener('change', onMotionChange)
})

function toggleAutoPlay() {
  manualPaused.value = !manualPaused.value
  if (!manualPaused.value) {
    hoverPaused.value = false
    beatTick.value += 1
  }
}

const tabs = computed(() => [
  { id: 'cite' as const, label: translate('workbench.stageTabCite'), icon: BookOpenCheck },
  { id: 'diff' as const, label: translate('workbench.stageTabDiff'), icon: GitCompareArrows },
  { id: 'canvas' as const, label: translate('workbench.stageTabCanvas'), icon: Layers },
])

const activeIndex = computed(() =>
  Math.max(
    0,
    tabs.value.findIndex((item) => item.id === activeTab.value)
  )
)

const filmstripSlides = [{ num: 1 as const }, { num: 2 as const }, { num: 3 as const }]

const archNodes = computed(() => [
  {
    step: '01 · Edge',
    title: isEn.value ? 'Industrial Camera Stream' : '产线高速视觉采集',
    desc: isEn.value ? '240fps defect capture on 12 lines' : '12 条产线微米级表面缺陷实时抓拍',
  },
  {
    step: '02 · RAG',
    title: isEn.value ? 'Audit & Cost Indexing' : '质量审计与成本归档',
    desc: isEn.value ? 'Passage-level citations with RBAC' : '自动关联良率报表与单线财务账本',
  },
  {
    step: '03 · PPTX',
    title: isEn.value ? 'Editable Slide Delivery' : '原生矢量周报交付',
    desc: isEn.value ? '16:9 brand master & ECharts export' : '严格套用企业母版导出可编辑图表',
  },
])

const citationSources = computed(() => [
  {
    code: 'S01' as const,
    file: isEn.value ? 'Q3_Line_Yield_Audit.pdf' : 'Q3_产线良率审计报告.pdf',
    page: 'p.14',
    excerpt: isEn.value
      ? '“Edge vision inspection cut defect escape rate by 64.2%, lifting first-pass yield to 99.4%.”'
      : '“边缘视觉上线后，示范产线漏检率同比下降 64.2%，综合直通良率达 99.4%。”',
  },
  {
    code: 'S02' as const,
    file: isEn.value ? 'Retrofit_ROI_Model.xlsx' : '产线改造ROI测算表.xlsx',
    page: 'Sheet 2',
    excerpt: isEn.value
      ? '“Single-line retrofit CapEx reaches breakeven in 5.4 months at 218% annualized ROI.”'
      : '“单线硬件与实施投入在 5.4 个月实现现金流回正，年化投资回报率 218%。”',
  },
])

const activeChartBars = computed(() =>
  activeSource.value === 'S01'
    ? [
        { label: 'Q1', height: 26 },
        { label: 'Q2', height: 38 },
        { label: 'Q3', height: 52 },
        { label: 'Q4', height: 66 },
      ]
    : [
        { label: 'M1', height: 18 },
        { label: 'M3', height: 34 },
        { label: 'M5', height: 54 },
        { label: 'M6', height: 68 },
      ]
)

const proposalVariants = computed(() => [
  {
    id: 'raw' as const,
    label: isEn.value ? 'Original Bullet Draft' : '改造前 · 纯文字要点草稿',
    tag: 'Rev 4',
  },
  {
    id: 'kpi' as const,
    label: isEn.value ? 'Proposal A · KPI Board' : '提案 A · 高管三栏指标看板',
    tag: isEn.value ? 'Recommended' : '推荐',
  },
  {
    id: 'matrix' as const,
    label: isEn.value ? 'Proposal B · Split Matrix' : '提案 B · 双栏增长对比矩阵',
    tag: '2-Col',
  },
])

const canvasLayers = computed(() => [
  {
    id: 'chart' as const,
    name: isEn.value ? 'Editable Vector Chart' : '可编辑矢量柱状图',
    spec: 'ECharts · 4 Series',
  },
  {
    id: 'title' as const,
    name: isEn.value ? 'Headline Text Frame' : '主标题原生文本框',
    spec: '24pt · Bold',
  },
  {
    id: 'lock' as const,
    name: isEn.value ? 'Master Brand Guard' : '母版品牌保护角标',
    spec: 'Locked',
  },
])

function selectTab(next: StageId) {
  beatTick.value += 1
  if (activeTab.value === next && activeSlide.value === 3) return
  runStageTransition(() => {
    activeTab.value = next
    activeSlide.value = 3
  }, stageRoot.value)
}

function selectSlide(num: 1 | 2 | 3) {
  if (activeSlide.value === num) return
  runStageTransition(() => {
    activeSlide.value = num
  }, stageRoot.value)
}

function focusCitation(code: 'S01' | 'S02') {
  activeSlide.value = 3
  activeSource.value = code
}

function switchProposal(next: 'raw' | 'kpi' | 'matrix') {
  proposalApplied.value = false
  runStageTransition(() => {
    activeSlide.value = 3
    activeProposal.value = next
  }, stageRoot.value)
}

function focusCanvasLayer(layer: 'chart' | 'title' | 'lock') {
  activeSlide.value = 3
  selectedLayer.value = layer
}

function onKeydown(event: KeyboardEvent, index: number) {
  if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
  event.preventDefault()
  const delta = event.key === 'ArrowRight' ? 1 : -1
  const nextIndex = (index + delta + tabs.value.length) % tabs.value.length
  const next = tabs.value[nextIndex]
  if (!next) return
  selectTab(next.id)
  document.getElementById(`guest-stage-tab-${next.id}`)?.focus()
}
</script>
<style scoped>
.stage-tab-pill {
  position: absolute;
  inset-block: 3px;
  inset-inline-start: 3px;
  inline-size: calc((100% - 6px) / var(--segment-count));
  border-radius: 6px;
  background: #ffffff;
  box-shadow:
    0 1px 3px rgb(12 17 29 / 10%),
    0 1px 1px rgb(12 17 29 / 5%);
  translate: calc(var(--segment-index) * 100%) 0;
  transition: translate 300ms var(--ease-spring);
  pointer-events: none;
}

.stage-autoplay-bar {
  transform-origin: left center;
}

@media (prefers-reduced-motion: no-preference) {
  .stage-autoplay-bar.is-running {
    animation: stage-beat-fill 3.6s linear forwards;
  }
  .stage-autoplay-bar.is-paused {
    transform: scaleX(0);
  }
}

@keyframes stage-beat-fill {
  from {
    transform: scaleX(0);
  }
  to {
    transform: scaleX(1);
  }
}

@media (prefers-reduced-motion: reduce) {
  .stage-tab-pill {
    transition: none;
  }
}
</style>
