<template>
  <section
    class="workbench-home workspace-frame py-6 sm:py-8 space-y-8"
    aria-labelledby="workbench-title"
  >
    <!-- 顶部清爽工作区标题栏 -->
    <header class="flex flex-wrap items-center justify-between gap-4">
      <div class="space-y-1">
        <div class="flex flex-wrap items-center gap-2.5">
          <h1
            id="workbench-title"
            tabindex="-1"
            class="workspace-title m-0 focus:not(:focus-visible):outline-none"
          >
            {{
              session.me
                ? translate(creationExpanded ? 'workbench.createTitle' : 'workbench.library')
                : translate('workbench.createTitle')
            }}
          </h1>
          <Badge v-if="!session.me" tone="brand">
            {{ translate('guest.openBadge') }}
          </Badge>
          <Badge v-else-if="currentWorkspace" tone="brand">
            {{ currentWorkspace.name }}
          </Badge>
        </div>
        <p v-if="!session.me || creationExpanded" class="m-0 text-control text-muted-foreground">
          {{
            isEn
              ? 'Draft from prompts & RAG knowledge bases, or launch the 16:9 canvas studio directly.'
              : '通过自然语言与知识库溯源生成大纲及幻灯片，或直接开启 16:9 在线画布精修导出。'
          }}
        </p>
      </div>

      <div v-if="session.me && filtering" class="flex items-center gap-2">
        <Button
          :variant="creationExpanded ? 'outline' : 'default'"
          size="sm"
          :aria-expanded="creationExpanded"
          :aria-controls="creationId"
          @click="creationExpanded = !creationExpanded"
        >
          <ChevronUp v-if="creationExpanded" class="size-3.5" aria-hidden="true" />
          <Plus v-else class="size-3.5" aria-hidden="true" />
          {{ translate(creationExpanded ? 'workbench.hideCreation' : 'workbench.showCreation') }}
        </Button>
      </div>
    </header>

    <!-- 核心创作指挥舱：AI 指令输入框 + Gamma 式四宫格快速启动矩阵 -->
    <div v-show="!session.me || creationExpanded" :id="creationId" class="space-y-4">
      <Card
        class="creation-composer-card rounded-2xl border-border/90 bg-card shadow-[var(--shadow-raised)] focus-within:border-[var(--accent-teal)] focus-within:ring-[3px] focus-within:ring-[var(--accent-teal)]/12 transition-[border-color,box-shadow]"
      >
        <TopicCreationForm
          @open="emit('open', $event)"
          @browse-templates="emit('navigate', 'templates')"
          @request-login="emit('requestLogin', $event)"
        />
      </Card>

      <!-- 四宫格快速入口矩阵 -->
      <div
        class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
        role="region"
        :aria-label="translate('workbench.directEdit')"
      >
        <!-- 入口 1：空白 16:9 画布 -->
        <button
          type="button"
          class="saas-surface-card spring-lift group flex items-center gap-3.5 px-4 py-3.5 text-left enabled:cursor-pointer disabled:cursor-not-allowed disabled:bg-[var(--disabled-bg)] disabled:text-[var(--disabled-text)]"
          :disabled="!!session.me && !canCreateDeck"
          :aria-labelledby="`${creationId}-blank-label`"
          :aria-describedby="
            session.me && !canCreateDeck
              ? `${creationId}-blank-desc ${creationId}-blank-hint`
              : `${creationId}-blank-desc`
          "
          @click="emit('createBlank', $event)"
        >
          <span
            class="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-secondary text-foreground transition-colors group-enabled:group-hover:bg-primary group-enabled:group-hover:text-primary-foreground"
            aria-hidden="true"
          >
            <FilePlus2 class="size-4" />
          </span>
          <span class="min-w-0 flex-1">
            <span
              :id="`${creationId}-blank-label`"
              class="block truncate text-control font-semibold text-foreground"
            >
              {{ translate('workbench.blankDeck') }}
            </span>
            <span
              :id="`${creationId}-blank-desc`"
              class="mt-0.5 block truncate text-[12px] text-muted-foreground"
            >
              {{
                !session.me
                  ? isEn
                    ? 'Instant 16:9 Local Studio'
                    : '免登录直达 16:9 本地画布'
                  : translate('workbench.blankDeckDesc')
              }}
            </span>
          </span>
          <ArrowUpRight
            class="size-4 shrink-0 text-muted-foreground transition-transform group-enabled:group-hover:translate-x-0.5 group-enabled:group-hover:-translate-y-0.5 group-enabled:group-hover:text-foreground"
            aria-hidden="true"
          />
        </button>

        <!-- 入口 2：导入本地 PPTX -->
        <button
          type="button"
          class="saas-surface-card spring-lift group flex cursor-pointer items-center gap-3.5 px-4 py-3.5 text-left"
          :aria-labelledby="`${creationId}-import-label`"
          :aria-describedby="`${creationId}-import-desc`"
          @click="emit('chooseImport', $event)"
        >
          <span
            class="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-secondary text-foreground transition-colors group-hover:bg-primary group-hover:text-primary-foreground"
            aria-hidden="true"
          >
            <FolderUp class="size-4" />
          </span>
          <span class="min-w-0 flex-1">
            <span
              :id="`${creationId}-import-label`"
              class="block truncate text-control font-semibold text-foreground"
            >
              {{ translate('workbench.importPptx') }}
            </span>
            <span
              :id="`${creationId}-import-desc`"
              class="mt-0.5 block truncate text-[12px] text-muted-foreground"
            >
              {{ translate('workbench.importPptxDesc') }}
            </span>
          </span>
          <ArrowUpRight
            class="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground"
            aria-hidden="true"
          />
        </button>

        <!-- 入口 3：资料切片与溯源 -->
        <button
          type="button"
          class="saas-surface-card spring-lift group flex cursor-pointer items-center gap-3.5 px-4 py-3.5 text-left"
          @click="emit('navigate', 'knowledge')"
        >
          <span
            class="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-teal-soft)] text-[var(--accent-teal-fg)] transition-colors group-hover:bg-[var(--accent-teal)] group-hover:text-white"
            aria-hidden="true"
          >
            <BookOpen class="size-4" />
          </span>
          <span class="min-w-0 flex-1">
            <span class="block truncate text-control font-semibold text-foreground">
              {{ isEn ? 'RAG Document Studio' : '资料切片与溯源' }}
            </span>
            <span class="mt-0.5 block truncate text-[12px] text-muted-foreground">
              {{ isEn ? 'PDF / Word / MD indexing & RAG' : '管理 PDF / Word 切片与检索测试' }}
            </span>
          </span>
          <ArrowUpRight
            class="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground"
            aria-hidden="true"
          />
        </button>

        <!-- 入口 4：品牌母版画廊 -->
        <button
          type="button"
          class="saas-surface-card spring-lift group flex cursor-pointer items-center gap-3.5 px-4 py-3.5 text-left"
          @click="emit('navigate', 'templates')"
        >
          <span
            class="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-secondary text-foreground transition-colors group-hover:bg-primary group-hover:text-primary-foreground"
            aria-hidden="true"
          >
            <LayoutTemplate class="size-4" />
          </span>
          <span class="min-w-0 flex-1">
            <span class="block truncate text-control font-semibold text-foreground">
              {{ isEn ? 'Brand Template Gallery' : '品牌母版画廊' }}
            </span>
            <span class="mt-0.5 block truncate text-[12px] text-muted-foreground">
              {{ isEn ? '16:9 corporate layouts & slots' : '浏览与导入 16:9 标准版式槽位' }}
            </span>
          </span>
          <ArrowUpRight
            class="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground"
            aria-hidden="true"
          />
        </button>
        <p
          v-if="session.me && !canCreateDeck"
          :id="`${creationId}-blank-hint`"
          class="col-span-full m-0 text-supporting text-muted-foreground"
        >
          {{ translate('workbench.noCreatePermission') }}
        </p>
      </div>
    </div>

    <!-- 已登录：文稿资产库；未登录：清爽单屏精选公开母版速览（无冗长营销页） -->
    <section
      v-if="session.me"
      class="library-wall recent-section pt-2"
      aria-labelledby="library-title"
    >
      <DeckOverview
        :key="revision"
        @filter-context="setFilterContext"
        @downloads="emit('navigate', 'downloads')"
        @open="(deckId, saveVersion) => emit('open', deckId, saveVersion)"
      >
        <template #heading="{ status, query }">
          <h2 id="library-title" class="workspace-section-title m-0">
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

    <section
      v-else
      class="public-showcase space-y-5 border-t border-border/80 pt-6"
      aria-labelledby="library-title"
    >
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div class="flex items-center gap-2.5">
            <h2 id="library-title" class="workspace-section-title m-0">
              {{ translate('workbench.showcaseTitle') }}
            </h2>
            <Badge v-if="showcaseCards.length && !showcaseBusy" tone="neutral">
              {{ translate('decks.count', { count: showcaseCards.length }) }}
            </Badge>
          </div>
          <p class="m-0 mt-0.5 text-supporting text-muted-foreground">
            {{ translate('workbench.showcaseSubtitle') }}
          </p>
        </div>
        <Button variant="ghost" size="sm" :disabled="showcaseBusy" @click="loadShowcase">
          <RefreshCw class="size-3.5" aria-hidden="true" />
          {{ translate('decks.refresh') }}
        </Button>
      </div>

      <div v-if="showcaseBusy" class="space-y-3">
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div
            v-for="n in 3"
            :key="n"
            class="rounded-xl border border-border bg-card p-3.5 space-y-3"
          >
            <Skeleton class="aspect-video w-full rounded-lg" />
            <Skeleton class="h-4 w-2/3" />
            <Skeleton class="h-3 w-full" />
          </div>
        </div>
        <p role="status" class="m-0 text-supporting text-muted-foreground">
          {{ translate('workbench.showcaseLoading') }}
        </p>
      </div>

      <Alert v-else-if="showcaseError" tone="error">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <span>{{ showcaseError }}</span>
          <Button variant="outline" size="sm" @click="loadShowcase">
            {{ translate('workbench.showcaseRetry') }}
          </Button>
        </div>
      </Alert>

      <EmptyState
        v-else-if="!showcaseCards.length"
        visual="tray"
        role="status"
        class="catalog-empty"
        :title="translate('workbench.showcaseEmpty')"
        :description="translate('workbench.showcaseStart')"
      />

      <ul
        v-else
        class="saas-stagger-grid grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 list-none m-0 p-0"
      >
        <li
          v-for="item in showcaseCards"
          :key="item.deck.id"
          class="saas-surface-card spring-lift group flex flex-col overflow-hidden"
        >
          <button
            type="button"
            class="relative w-full cursor-pointer overflow-hidden border-b border-border/75 bg-[var(--surface-stage)] p-3.5 text-left"
            :aria-label="`${item.deck.title} · ${translate('workbench.showcaseOpenLocal')}`"
            @pointermove="onScrubSlide($event, item)"
            @pointerleave="resetScrubSlide(item.deck.id)"
            @click="openShowcaseLocal(item, $event.currentTarget as HTMLElement)"
          >
            <div
              class="aspect-[16/9] w-full overflow-hidden rounded-lg bg-white shadow-[var(--shadow-paper)] ring-1 ring-black/6 transition-transform duration-200 group-hover:-translate-y-0.5"
            >
              <ProposalPreviewSlide
                v-if="currentSlideOf(item)"
                :key="`${item.deck.id}-${scrubIndexOf(item)}`"
                :slide="currentSlideOf(item)!"
                :width="item.view.width"
                :height="item.view.height"
                :fit-height="true"
              />
            </div>

            <div
              v-if="item.view.slides.length > 1"
              class="pointer-events-none absolute left-5 bottom-5 flex items-center gap-1 rounded-full bg-neutral-900/75 px-2 py-1 backdrop-blur-xs"
              aria-hidden="true"
            >
              <span
                v-for="(_, sIdx) in item.view.slides.slice(0, 6)"
                :key="sIdx"
                class="h-1 rounded-full transition-all duration-150"
                :class="scrubIndexOf(item) === sIdx ? 'w-3.5 bg-white' : 'w-1.5 bg-white/45'"
              />
            </div>

            <span
              class="pointer-events-none absolute right-5 bottom-5 rounded-full bg-neutral-900/82 px-2.5 py-0.5 text-[11px] font-medium text-white tabular-nums backdrop-blur-xs"
            >
              {{ item.view.slides.length }}P
            </span>
          </button>

          <div class="flex flex-1 flex-col justify-between gap-3 p-4">
            <div class="space-y-1.5">
              <div class="flex items-center justify-between gap-2">
                <h3 class="m-0 line-clamp-1 text-control font-semibold text-foreground">
                  {{ item.deck.title }}
                </h3>
                <Badge tone="neutral" class="shrink-0">{{ item.deck.category }}</Badge>
              </div>
              <p class="m-0 line-clamp-2 text-[12.5px] leading-relaxed text-muted-foreground">
                {{ item.deck.summary }}
              </p>
            </div>

            <div class="flex flex-wrap items-center gap-2 pt-1">
              <Button
                size="sm"
                variant="secondary"
                class="flex-1 font-semibold"
                @click="openShowcaseLocal(item, $event.currentTarget as HTMLElement)"
              >
                {{ translate('workbench.showcaseOpenLocal') }}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                class="text-[var(--text-secondary)] hover:text-foreground"
                @click="
                  emit('requestLogin', {
                    trigger: $event.currentTarget as HTMLElement,
                    intentSummary: `登录后可基于“${item.deck.title}”结构发起 AI 创作并保存至云端。`,
                    preservedTopic: showcaseTopic(item.deck),
                  })
                "
              >
                {{ translate('workbench.showcaseUseAi') }}
              </Button>
            </div>
          </div>
        </li>
      </ul>
    </section>
  </section>
</template>
<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  shallowRef,
  useId,
  watch,
} from 'vue'
import {
  ArrowUpRight,
  BookOpen,
  ChevronUp,
  FilePlus2,
  FolderUp,
  LayoutTemplate,
  Plus,
  RefreshCw,
} from '@lucide/vue'
import type { PublicShowcaseDeck, PublicShowcaseList } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import ProposalPreviewSlide from '../authoring/ProposalPreviewSlide.vue'
import { pageTexts } from '../authoring/page-text'
import { toPptistDocument, type PptistDocument } from '../editor/pptist-adapter'
import { useSession } from '../identity/session'
import { api } from '../shared/api'
import type { View } from '../shared/page-location'
import { useWorkspaceScope } from '../shell/workspace-scope'
import DeckOverview from './DeckOverview.vue'
import { useLocale } from './messages'
import TopicCreationForm from './TopicCreationForm.vue'

interface ShowcaseCard {
  deck: PublicShowcaseDeck
  view: PptistDocument
}

defineProps<{ revision?: number }>()

const emit = defineEmits<{
  createBlank: [event: MouseEvent]
  chooseImport: [event: MouseEvent]
  navigate: [view: View]
  open: [deckId: string, saveVersion?: boolean]
  openLocal: [payload: { document: PptistDocument; title: string; trigger: HTMLElement | null }]
  requestLogin: [
    payload: { trigger: HTMLElement | null; intentSummary: string; preservedTopic: string },
  ]
}>()

const session = useSession()
const { currentWorkspace } = useWorkspaceScope()
const { locale, translate } = useLocale()
const isEn = computed(() => locale.value === 'en-US')
const canCreateDeck = computed(() => !!session.me?.personalActions.includes('deck.create'))

const creationId = useId()

const showcaseCards = shallowRef<ShowcaseCard[]>([])
const scrubMap = reactive<Record<string, number | undefined>>({})
const showcaseBusy = ref(false)
const showcaseError = ref('')
let active = true

function showcaseTopic(deck: PublicShowcaseDeck) {
  const outline = [...pageTexts(deck.document).values()]
    .map((text) => text.trim().split('\n')[0]?.slice(0, 100))
    .filter(Boolean)
  return [`请参考《${deck.title}》的结构，帮我撰写一份主题演示文稿`, ...outline]
    .join('\n')
    .slice(0, 20000)
}

function scrubIndexOf(item: ShowcaseCard) {
  const total = item.view.slides.length
  if (total <= 1) return 0
  const idx = scrubMap[item.deck.id] ?? 0
  return Math.max(0, Math.min(total - 1, idx))
}

function currentSlideOf(item: ShowcaseCard) {
  return item.view.slides[scrubIndexOf(item)] ?? item.view.slides[0]
}

function onScrubSlide(event: PointerEvent, item: ShowcaseCard) {
  const count = Math.min(item.view.slides.length, 6)
  if (count <= 1) return
  const target = event.currentTarget
  if (!(target instanceof HTMLElement)) return
  const rect = target.getBoundingClientRect()
  if (rect.width <= 0) return
  const ratio = Math.max(0, Math.min(0.999, (event.clientX - rect.left) / rect.width))
  const nextIdx = Math.floor(ratio * count)
  if (scrubMap[item.deck.id] !== nextIdx) {
    scrubMap[item.deck.id] = nextIdx
  }
}

function resetScrubSlide(deckId: string) {
  delete scrubMap[deckId]
}

async function loadShowcase() {
  if (session.me) return
  showcaseBusy.value = true
  showcaseError.value = ''
  try {
    const { data } = await api.request<PublicShowcaseList>('/public/showcase', {
      schema: 'PublicShowcaseList',
    })
    if (!active) return
    showcaseCards.value = data.items.map((deck) => ({
      deck,
      view: toPptistDocument(deck.document),
    }))
  } catch (failure) {
    if (active)
      showcaseError.value =
        failure instanceof Error ? failure.message : translate('workbench.showcaseRetry')
  } finally {
    if (active) showcaseBusy.value = false
  }
}

function openShowcaseLocal(item: ShowcaseCard, trigger: HTMLElement | null) {
  emit('openLocal', {
    document: JSON.parse(JSON.stringify(item.view)) as PptistDocument,
    title: item.deck.title,
    trigger,
  })
}

watch(
  () => !!session.me,
  (signedIn) => {
    if (!signedIn && !showcaseCards.value.length && !showcaseBusy.value) {
      void loadShowcase()
    }
  }
)

onMounted(() => {
  if (!session.me) void loadShowcase()
})

onBeforeUnmount(() => {
  active = false
})

const filtering = ref(false),
  creationExpanded = ref(true)
function setFilterContext(value: boolean) {
  filtering.value = value
  creationExpanded.value = !value
}

async function focusPrompt() {
  creationExpanded.value = true
  await nextTick()
  document.getElementById('creation-topic')?.focus()
}

defineExpose({ focusPrompt })
</script>
