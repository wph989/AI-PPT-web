<template>
  <!-- 未登录旗舰级互联网 SaaS 产品前台：多模式创作中枢 + 1200px 全宽动态实景演播室 + 叠卡画廊 -->
  <section v-if="!session.me" class="saas-guest-frontdoor w-full" aria-labelledby="workbench-title">
    <!-- 第一屏：大留白昼光漫射舞台 + 三入口创作中枢（Omnibox Hub） + 全宽动态演播室 -->
    <div class="saas-hero-backdrop border-b border-border/80 pt-10 pb-16 sm:pt-14 sm:pb-20">
      <div class="saas-ambient-orb" aria-hidden="true" />
      <div class="relative z-10 mx-auto max-w-[1220px] px-6 sm:px-10">
        <!-- 居中产品主标题与主张：零冗余眉标，纯靠字重对比与呼吸感立住调性 -->
        <header class="mx-auto max-w-[800px] text-center space-y-3.5">
          <h1
            id="workbench-title"
            tabindex="-1"
            class="m-0 text-[2.375rem] sm:text-[3.125rem] font-extrabold tracking-[-0.036em] leading-[1.14] text-foreground focus:not(:focus-visible):outline-none text-balance"
          >
            {{ translate('workbench.createTitle') }}
          </h1>
          <p
            class="m-0 mx-auto max-w-[660px] text-[1rem] sm:text-[1.0625rem] leading-[1.68] text-muted-foreground text-pretty"
          >
            {{ translate('workbench.heroSubtitle') }}
          </p>
        </header>

        <!-- 居中多入口创作中枢（AI 主题生成 / 文档与 PPTX 导入 / 精选母版起步） -->
        <div ref="hubRoot" :id="creationId" class="mx-auto mt-7 max-w-[850px]">
          <div class="flex justify-center mb-3.5">
            <div
              role="tablist"
              :aria-label="translate('workbench.modeAria')"
              class="relative isolate inline-grid grid-flow-col auto-cols-fr items-center rounded-full border border-border/85 bg-white/85 backdrop-blur-md p-1 shadow-2xs min-w-[340px] sm:min-w-[510px]"
              :style="{
                '--mode-count': creationModes.length,
                '--mode-index': activeModeIndex,
              }"
            >
              <span class="hub-mode-pill" aria-hidden="true" />
              <button
                v-for="(mode, mIdx) in creationModes"
                :key="mode.id"
                :id="`${creationId}-mode-tab-${mode.id}`"
                type="button"
                role="tab"
                :aria-selected="guestMode === mode.id"
                :aria-controls="`${creationId}-mode-panel-${mode.id}`"
                :tabindex="guestMode === mode.id ? 0 : -1"
                class="relative z-10 inline-flex min-h-8 items-center justify-center gap-1.5 rounded-full px-3.5 py-1.5 text-[0.8125rem] font-semibold transition-colors cursor-pointer truncate"
                :class="
                  guestMode === mode.id
                    ? 'text-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                "
                @click="switchGuestMode(mode.id)"
                @keydown="onModeKeydown($event, mIdx)"
              >
                <component
                  :is="mode.icon"
                  class="size-3.5 shrink-0 transition-colors"
                  :class="guestMode === mode.id ? 'text-primary' : ''"
                  aria-hidden="true"
                />
                <span class="truncate">{{ mode.label }}</span>
              </button>
            </div>
          </div>

          <!-- 模式 1（默认激活）：AI 主题与大纲指令舱，保持 TopicCreationForm 常驻挂载以保留输入态 -->
          <section
            v-show="guestMode === 'topic'"
            :id="`${creationId}-mode-panel-topic`"
            role="tabpanel"
            :aria-labelledby="`${creationId}-mode-tab-topic`"
            class="stage-reveal"
          >
            <h2 :id="`${creationId}-ai`" class="sr-only">
              {{ translate('workbench.quickCreate') }}
            </h2>
            <div
              class="saas-omnibox spotlight-surface creation-composer-card rounded-2xl"
              @pointermove="onSpotlightMove"
              @pointerleave="onSpotlightLeave"
            >
              <TopicCreationForm
                @open="emit('open', $event)"
                @browse-templates="emit('navigate', 'templates')"
                @request-login="emit('requestLogin', $event)"
              />
            </div>
          </section>

          <!-- 模式 2：文档 / 本地 PPTX 双通道导入舱 -->
          <section
            v-if="guestMode === 'import'"
            :id="`${creationId}-mode-panel-import`"
            role="tabpanel"
            :aria-labelledby="`${creationId}-mode-tab-import`"
            class="stage-reveal saas-omnibox spotlight-surface rounded-2xl p-6 sm:p-7"
            @pointermove="onSpotlightMove"
            @pointerleave="onSpotlightLeave"
          >
            <div class="grid grid-cols-1 md:grid-cols-[1.15fr_0.85fr] gap-6 items-center">
              <div class="space-y-3">
                <div class="flex flex-wrap items-center gap-1.5">
                  <span
                    v-for="ext in ['.pptx', '.pdf', '.docx', '.md']"
                    :key="ext"
                    class="rounded-md bg-secondary px-2 py-0.5 font-mono text-[0.72rem] font-semibold text-foreground"
                  >
                    {{ ext }}
                  </span>
                </div>
                <h2 class="m-0 text-lg font-bold tracking-tight text-foreground">
                  {{ translate('workbench.importDropTitle') }}
                </h2>
                <p class="m-0 text-[0.875rem] leading-relaxed text-muted-foreground">
                  {{ translate('workbench.importDropSubtitle') }}
                </p>
              </div>

              <div class="flex flex-col gap-2.5 rounded-xl bg-[#f6f8fb] p-4 ring-1 ring-border/75">
                <Button class="w-full justify-between" @click="emit('chooseImport', $event)">
                  <span class="inline-flex items-center gap-2">
                    <FolderUp class="size-4" aria-hidden="true" />
                    {{ translate('workbench.importLocalAction') }}
                  </span>
                  <ArrowUpRight class="size-4" aria-hidden="true" />
                </Button>
                <Button
                  variant="outline"
                  class="w-full justify-between bg-white"
                  @click="
                    emit('requestLogin', {
                      trigger: $event.currentTarget as HTMLElement,
                      intentSummary: isEn
                        ? 'Sign in to index PDF, Word, or Markdown documents into cited slides.'
                        : '登录后即可上传 PDF / Word / Markdown 资料并按段落溯源生成幻灯片。',
                      preservedTopic: '',
                    })
                  "
                >
                  <span class="inline-flex items-center gap-2">
                    <FileText class="size-4 text-primary" aria-hidden="true" />
                    {{ translate('workbench.importRagAction') }}
                  </span>
                  <ArrowUpRight class="size-4 text-muted-foreground" aria-hidden="true" />
                </Button>
              </div>
            </div>
          </section>

          <!-- 模式 3：精选 16:9 母版起步舱 -->
          <section
            v-if="guestMode === 'template'"
            :id="`${creationId}-mode-panel-template`"
            role="tabpanel"
            :aria-labelledby="`${creationId}-mode-tab-template`"
            class="stage-reveal saas-omnibox spotlight-surface rounded-2xl p-6 sm:p-7 space-y-5"
            @pointermove="onSpotlightMove"
            @pointerleave="onSpotlightLeave"
          >
            <div class="flex flex-wrap items-start justify-between gap-4">
              <div class="space-y-1 max-w-xl">
                <h2 class="m-0 text-lg font-bold tracking-tight text-foreground">
                  {{ translate('workbench.templateHubTitle') }}
                </h2>
                <p class="m-0 text-[0.84375rem] leading-relaxed text-muted-foreground">
                  {{ translate('workbench.templateHubSubtitle') }}
                </p>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <Button size="sm" @click="emit('navigate', 'templates')">
                  <LayoutTemplate class="size-3.5" aria-hidden="true" />
                  {{ translate('workbench.templateHubBrowse') }}
                </Button>
                <Button variant="outline" size="sm" @click="emit('createBlank', $event)">
                  {{ translate('workbench.templateHubBlank') }}
                  <ArrowUpRight class="size-3.5" aria-hidden="true" />
                </Button>
              </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <button
                v-for="starter in templateStarters"
                :key="starter.id"
                type="button"
                class="spring-lift group rounded-xl border border-border/85 bg-[#f7f9fc] p-3 text-left hover:border-primary/45 hover:bg-white cursor-pointer"
                @click="emit('navigate', 'templates')"
              >
                <div
                  class="aspect-[16/9] rounded-lg p-3 flex flex-col justify-between shadow-2xs ring-1 ring-black/5 deck-paper-glint overflow-hidden"
                  :class="starter.canvasClass"
                >
                  <div class="flex items-center justify-between">
                    <span class="h-1.5 w-8 rounded-full" :class="starter.accentClass" />
                    <span class="text-[0.625rem] font-bold opacity-70 tabular-nums">16:9</span>
                  </div>
                  <div class="space-y-1">
                    <div class="h-2 w-3/4 rounded-full" :class="starter.barClass" />
                    <div class="h-1.5 w-1/2 rounded-full opacity-55" :class="starter.barClass" />
                  </div>
                </div>
                <div class="mt-2.5 flex items-center justify-between gap-2">
                  <span class="text-[0.8125rem] font-semibold text-foreground truncate">{{
                    starter.name
                  }}</span>
                  <span class="text-[0.6875rem] font-medium text-primary shrink-0">{{
                    starter.tag
                  }}</span>
                </div>
              </button>
            </div>
          </section>

          <!-- 免登录零门槛本地画布直通条：保持“空白文稿”与“导入 PPTX”唯一语义按钮始终可达 -->
          <section
            class="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-2"
            :aria-labelledby="`${creationId}-manual-guest`"
          >
            <h2 :id="`${creationId}-manual-guest`" class="sr-only">
              {{ translate('workbench.directEdit') }}
            </h2>
            <span class="text-[0.8125rem] text-muted-foreground">
              {{
                isEn ? 'Or launch local studio without sign-in:' : '或免登录直达本地画布工作室：'
              }}
            </span>

            <button
              type="button"
              class="spring-lift group inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-1.5 text-[0.8125rem] font-semibold text-foreground shadow-2xs hover:border-primary/45 hover:text-primary cursor-pointer"
              :aria-labelledby="`${creationId}-guest-blank-label`"
              :aria-describedby="`${creationId}-guest-blank-desc`"
              @click="emit('createBlank', $event)"
            >
              <FilePlus2 class="size-3.5 text-primary" aria-hidden="true" />
              <span :id="`${creationId}-guest-blank-label`">{{
                translate('workbench.blankDeck')
              }}</span>
              <span
                :id="`${creationId}-guest-blank-desc`"
                class="hidden sm:inline font-normal text-muted-foreground"
              >
                · {{ isEn ? '16:9 Free Canvas' : '16:9 自由排版导出' }}
              </span>
              <ArrowUpRight
                class="size-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              class="spring-lift group inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-1.5 text-[0.8125rem] font-semibold text-foreground shadow-2xs hover:border-primary/45 hover:text-primary cursor-pointer"
              :aria-labelledby="`${creationId}-guest-import-label`"
              :aria-describedby="`${creationId}-guest-import-desc`"
              @click="emit('chooseImport', $event)"
            >
              <FolderUp class="size-3.5 text-primary" aria-hidden="true" />
              <span :id="`${creationId}-guest-import-label`">{{
                translate('workbench.importPptx')
              }}</span>
              <span
                :id="`${creationId}-guest-import-desc`"
                class="hidden sm:inline font-normal text-muted-foreground"
              >
                · {{ isEn ? 'Local .pptx Parser' : '本地解析与二次编辑' }}
              </span>
              <ArrowUpRight
                class="size-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
                aria-hidden="true"
              />
            </button>
          </section>
        </div>

        <!-- 1200px 全宽桌面级三栏动态实景演播室交互窗口 -->
        <div class="mt-10 sm:mt-12">
          <GuestProductStage @create-blank="emit('createBlank', $event)" />
        </div>
      </div>
    </div>

    <!-- 第二屏：冷瓷灰画廊带 —— 多页叠卡扇形展开的公开示例文稿画廊 -->
    <div class="bg-[#f6f8fb] border-b border-border/80 py-16 sm:py-20">
      <div class="saas-scroll-reveal mx-auto max-w-[1220px] px-6 sm:px-10">
        <PublicShowcaseOverview
          @open-local="emit('openLocal', $event)"
          @request-login="emit('requestLogin', $event)"
        />
      </div>
    </div>

    <!-- 第三屏：纯净白产品架构带 —— 交互式四风格版式切换器 + 动态数据流三步闭环 + 能力规格表 -->
    <div class="bg-card py-16 sm:py-20">
      <div class="saas-scroll-reveal mx-auto max-w-[1220px] px-6 sm:px-10">
        <GuestCapabilityMatrix
          @create-blank="emit('createBlank', $event)"
          @browse-templates="emit('navigate', 'templates')"
          @request-login="emit('requestLogin', $event)"
        />
      </div>
    </div>
  </section>

  <!-- 已登录高密度工作台：严格保持创作指挥台与首屏可见最近文稿的高效布局 -->
  <WorkspacePage
    v-else
    class="workbench-home"
    title-id="workbench-title"
    :title="translate(creationExpanded ? 'workbench.createTitle' : 'workbench.library')"
    :compact="!creationExpanded"
    aria-labelledby="workbench-title"
  >
    <template v-if="filtering" #actions>
      <Button
        :variant="creationExpanded ? 'outline' : 'default'"
        :aria-expanded="creationExpanded"
        :aria-controls="creationId"
        @click="creationExpanded = !creationExpanded"
      >
        <ChevronUp v-if="creationExpanded" class="size-4" aria-hidden="true" />
        <Plus v-else class="size-4" aria-hidden="true" />
        {{ translate(creationExpanded ? 'workbench.hideCreation' : 'workbench.showCreation') }}
      </Button>
    </template>

    <template #stage>
      <div v-show="creationExpanded" :id="creationId" class="creation-options">
        <section class="min-w-0 space-y-2" :aria-labelledby="`${creationId}-ai`">
          <h2
            :id="`${creationId}-ai`"
            class="text-control font-semibold text-foreground flex items-center gap-2 m-0"
          >
            <Sparkles class="size-4 text-primary" aria-hidden="true" />
            {{ translate('workbench.quickCreate') }}
          </h2>
          <Card
            class="creation-composer-card spotlight-surface rounded-2xl border-border shadow-[var(--shadow-card)] focus-within:border-primary focus-within:ring-[3px] focus-within:ring-primary/14 transition-[border-color,box-shadow]"
            @pointermove="onSpotlightMove"
            @pointerleave="onSpotlightLeave"
          >
            <TopicCreationForm
              @open="emit('open', $event)"
              @browse-templates="emit('navigate', 'templates')"
              @request-login="emit('requestLogin', $event)"
            />
          </Card>
        </section>

        <section class="manual-creation min-w-0" :aria-labelledby="`${creationId}-manual`">
          <h2
            :id="`${creationId}-manual`"
            class="text-control font-semibold text-foreground flex items-center gap-2 m-0"
          >
            <Layers class="size-4 text-primary" aria-hidden="true" />
            {{ translate('workbench.directEdit') }}
          </h2>
          <div class="mt-2 grid flex-1 auto-rows-fr gap-2.5">
            <button
              type="button"
              class="manual-action spotlight-surface spring-lift group flex items-center gap-3.5 rounded-xl border border-border bg-card px-4 py-3 text-left enabled:hover:border-primary/50 enabled:hover:shadow-[var(--shadow-raised)] enabled:cursor-pointer disabled:cursor-not-allowed disabled:bg-[var(--disabled-bg)] disabled:text-[var(--disabled-text)]"
              :disabled="!canCreateDeck"
              :aria-labelledby="`${creationId}-blank-label`"
              :aria-describedby="
                !canCreateDeck
                  ? `${creationId}-blank-desc ${creationId}-blank-hint`
                  : `${creationId}-blank-desc`
              "
              @pointermove="onSpotlightMove"
              @pointerleave="onSpotlightLeave"
              @click="emit('createBlank', $event)"
            >
              <span
                class="inline-flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-secondary text-foreground transition-colors group-enabled:group-hover:border-primary group-enabled:group-hover:bg-primary group-enabled:group-hover:text-primary-foreground"
                aria-hidden="true"
              >
                <FilePlus2 class="size-4.5" />
              </span>
              <span class="min-w-0 flex-1">
                <span
                  :id="`${creationId}-blank-label`"
                  class="block text-control font-semibold text-foreground"
                  >{{ translate('workbench.blankDeck') }}</span
                >
                <span
                  :id="`${creationId}-blank-desc`"
                  class="mt-0.5 block text-[0.75rem] leading-snug text-muted-foreground line-clamp-1"
                >
                  {{ translate('workbench.blankDeckDesc') }}
                </span>
              </span>
              <ArrowUpRight
                class="ml-auto size-4 shrink-0 text-muted-foreground transition-transform group-enabled:group-hover:translate-x-0.5 group-enabled:group-hover:-translate-y-0.5 group-enabled:group-hover:text-primary"
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              class="manual-action spotlight-surface spring-lift group flex items-center gap-3.5 rounded-xl border border-border bg-card px-4 py-3 text-left hover:border-primary/50 hover:shadow-[var(--shadow-raised)] cursor-pointer"
              :aria-labelledby="`${creationId}-import-label`"
              :aria-describedby="`${creationId}-import-desc`"
              @pointermove="onSpotlightMove"
              @pointerleave="onSpotlightLeave"
              @click="emit('chooseImport', $event)"
            >
              <span
                class="inline-flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-secondary text-foreground transition-colors group-hover:border-primary group-hover:bg-primary group-hover:text-primary-foreground"
                aria-hidden="true"
              >
                <FolderUp class="size-4.5" />
              </span>
              <span class="min-w-0 flex-1">
                <span
                  :id="`${creationId}-import-label`"
                  class="block text-control font-semibold text-foreground"
                  >{{ translate('workbench.importPptx') }}</span
                >
                <span
                  :id="`${creationId}-import-desc`"
                  class="mt-0.5 block text-[0.75rem] leading-snug text-muted-foreground line-clamp-1"
                >
                  {{ translate('workbench.importPptxDesc') }}
                </span>
              </span>
              <ArrowUpRight
                class="ml-auto size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
                aria-hidden="true"
              />
            </button>
          </div>
          <p
            v-if="!canCreateDeck"
            :id="`${creationId}-blank-hint`"
            class="mt-2 text-supporting text-muted-foreground m-0"
          >
            {{ translate('workbench.noCreatePermission') }}
          </p>
        </section>
      </div>
    </template>

    <section class="library-wall recent-section space-y-10" aria-labelledby="library-title">
      <DeckOverview
        :key="revision"
        @filter-context="setFilterContext"
        @downloads="emit('navigate', 'downloads')"
        @open="(deckId, saveVersion) => emit('open', deckId, saveVersion)"
      >
        <template #heading="{ status, query }">
          <h2 id="library-title" class="workspace-section-title">
            {{
              status === 'trashed'
                ? translate('workbench.trashTitle')
                : status === 'archived'
                  ? translate('workbench.archiveTitle')
                  : query
                    ? translate('workbench.searchResults')
                    : translate('workbench.recentDecks')
            }}
          </h2>
        </template>
      </DeckOverview>
    </section>
  </WorkspacePage>
</template>
<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import {
  ArrowUpRight,
  ChevronUp,
  FilePlus2,
  FileText,
  FolderUp,
  Layers,
  LayoutTemplate,
  Plus,
  Sparkles,
} from '@lucide/vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import { onSpotlightLeave, onSpotlightMove, runStageTransition } from '@/lib/spotlight'
import { useLocale } from './messages'
import { useSession } from '../identity/session'
import WorkspacePage from '../ui/WorkspacePage.vue'
import DeckOverview from './DeckOverview.vue'
import GuestCapabilityMatrix from './GuestCapabilityMatrix.vue'
import GuestProductStage from './GuestProductStage.vue'
import PublicShowcaseOverview from './PublicShowcaseOverview.vue'
import TopicCreationForm from './TopicCreationForm.vue'
import type { PptistDocument } from '../editor/pptist-adapter'

defineProps<{ revision?: number }>()

const emit = defineEmits<{
  createBlank: [event: MouseEvent]
  chooseImport: [event: MouseEvent]
  navigate: [view: 'templates' | 'downloads']
  open: [deckId: string, saveVersion?: boolean]
  openLocal: [payload: { document: PptistDocument; title: string; trigger: HTMLElement | null }]
  requestLogin: [
    payload: { trigger: HTMLElement | null; intentSummary: string; preservedTopic: string },
  ]
}>()

const session = useSession()
const { locale, translate } = useLocale()
const isEn = computed(() => locale.value === 'en-US')
const canCreateDeck = computed(() => !!session.me?.personalActions.includes('deck.create'))

const creationId = useId()
const hubRoot = ref<HTMLElement | null>(null)

type GuestMode = 'topic' | 'import' | 'template'
const guestMode = ref<GuestMode>('topic')

const creationModes = computed(() => [
  { id: 'topic' as const, label: translate('workbench.modeTopic'), icon: Sparkles },
  { id: 'import' as const, label: translate('workbench.modeImport'), icon: FolderUp },
  { id: 'template' as const, label: translate('workbench.modeTemplate'), icon: LayoutTemplate },
])

const activeModeIndex = computed(() =>
  Math.max(
    0,
    creationModes.value.findIndex((item) => item.id === guestMode.value)
  )
)

const templateStarters = computed(() => [
  {
    id: 'cobalt',
    name: isEn.value ? 'Executive Cobalt Briefing' : '商务电光钴蓝 · 经营汇报',
    tag: isEn.value ? 'Strategy' : '高管复盘',
    canvasClass: 'bg-white text-slate-900',
    accentClass: 'bg-primary',
    barClass: 'bg-slate-800',
  },
  {
    id: 'obsidian',
    name: isEn.value ? 'Obsidian Keynote Stage' : '曜石发布会 · 架构与产品',
    tag: isEn.value ? 'Keynote' : '产品发布',
    canvasClass: 'bg-[#0f172a] text-white',
    accentClass: 'bg-sky-400',
    barClass: 'bg-slate-100',
  },
  {
    id: 'swiss',
    name: isEn.value ? 'Swiss Consulting Grid' : '瑞士咨询极简 · 客户提案',
    tag: isEn.value ? 'Advisory' : '商业提案',
    canvasClass: 'bg-[#f8fafc] text-slate-900',
    accentClass: 'bg-emerald-600',
    barClass: 'bg-slate-800',
  },
])

function switchGuestMode(next: GuestMode) {
  if (guestMode.value === next) return
  runStageTransition(() => {
    guestMode.value = next
  }, hubRoot.value)
}

function onModeKeydown(event: KeyboardEvent, index: number) {
  if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
  event.preventDefault()
  const delta = event.key === 'ArrowRight' ? 1 : -1
  const nextIndex = (index + delta + creationModes.value.length) % creationModes.value.length
  const next = creationModes.value[nextIndex]
  if (!next) return
  switchGuestMode(next.id)
  document.getElementById(`${creationId}-mode-tab-${next.id}`)?.focus()
}

const filtering = ref(false),
  creationExpanded = ref(true)
function setFilterContext(value: boolean) {
  filtering.value = value
  creationExpanded.value = !value
}
</script>
<style scoped>
.hub-mode-pill {
  position: absolute;
  inset-block: 4px;
  inset-inline-start: 4px;
  inline-size: calc((100% - 8px) / var(--mode-count));
  border-radius: 999px;
  background: var(--status-brand-bg);
  box-shadow: inset 0 0 0 1px var(--status-brand-border);
  translate: calc(var(--mode-index) * 100%) 0;
  transition: translate 320ms var(--ease-spring);
  pointer-events: none;
}

@media (prefers-reduced-motion: reduce) {
  .hub-mode-pill {
    transition: none;
  }
}

.creation-options {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(300px, 0.38fr);
  gap: clamp(25px, 2vw, 32px);
  margin-block-start: 1rem;
  align-items: stretch;
}
.manual-creation {
  display: flex;
  flex-direction: column;
}
.manual-action {
  min-block-size: 4.5rem;
}
@media (max-width: 1180px) {
  .creation-options {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
