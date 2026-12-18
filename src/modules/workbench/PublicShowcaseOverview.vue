<template>
  <section class="public-showcase space-y-7" aria-labelledby="library-title">
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div class="space-y-1.5">
        <div class="flex items-baseline gap-3">
          <h2
            id="library-title"
            class="m-0 text-[1.5rem] sm:text-[1.6875rem] font-bold tracking-[-0.025em] text-foreground"
          >
            {{ translate('workbench.showcaseTitle') }}
          </h2>
          <span
            v-if="cards.length && !busy"
            class="rounded-full bg-card px-2.5 py-0.5 text-[0.75rem] font-semibold text-muted-foreground ring-1 ring-border tabular-nums"
          >
            {{ translate('decks.count', { count: cards.length }) }}
          </span>
        </div>
        <p class="text-[0.9375rem] text-muted-foreground m-0">
          {{ translate('workbench.showcaseSubtitle') }}
        </p>
      </div>
      <Button variant="ghost" size="sm" :disabled="busy" @click="load">
        <AppIcon name="refresh" />
        {{ translate('decks.refresh') }}
      </Button>
    </div>

    <div v-if="busy" class="space-y-3">
      <div class="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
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
      <p role="status" class="text-supporting text-muted-foreground m-0">
        {{ translate('workbench.showcaseLoading') }}
      </p>
    </div>

    <Alert v-else-if="error" tone="error">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <span>{{ error }}</span>
        <Button variant="outline" size="sm" @click="load">
          {{ translate('workbench.showcaseRetry') }}
        </Button>
      </div>
    </Alert>

    <EmptyState
      v-else-if="!cards.length"
      visual="tray"
      role="status"
      class="catalog-empty"
      :title="translate('workbench.showcaseEmpty')"
      :description="translate('workbench.showcaseStart')"
    />
    <ul
      v-else
      class="saas-stagger-grid grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 list-none m-0 p-0"
    >
      <li
        v-for="item in cards"
        :key="item.deck.id"
        class="resource-card spotlight-surface spring-lift group flex flex-col overflow-hidden rounded-2xl bg-card ring-1 ring-border/85 shadow-[0_6px_20px_-10px_rgb(12_17_29/8%)] hover:ring-primary/35 hover:shadow-[0_22px_44px_-16px_rgb(12_17_29/15%)]"
        @pointermove="onSpotlightMove"
        @pointerleave="onSpotlightLeave"
      >
        <!-- 多页叠卡扇形展开 + 指针横向划过即翻阅多页胶片（Pointer Scrubbing Filmstrip） -->
        <button
          type="button"
          class="deck-fan-stage relative w-full bg-[#e9eef6] px-4 pt-5 pb-3.5 text-left cursor-pointer overflow-hidden"
          :aria-label="`${item.deck.title} · ${translate('workbench.showcaseOpenLocal')}`"
          @pointermove="onScrubSlide($event, item)"
          @pointerleave="resetScrubSlide(item.deck.id)"
          @click="openLocal(item, $event.currentTarget as HTMLElement)"
        >
          <span class="deck-fan-sheet-back" aria-hidden="true" />
          <span class="deck-fan-sheet-mid" aria-hidden="true" />
          <div
            class="deck-paper-glint relative z-10 aspect-[16/9] w-full overflow-hidden rounded-md bg-white shadow-[0_10px_24px_-6px_rgb(12_17_29/18%)] ring-1 ring-black/5 transition-transform duration-300 ease-[var(--ease-apple)] group-hover:-translate-y-0.5"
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

          <!-- 多页悬停翻阅进度条指示（当示例包含多页幻灯片时，随指针横向位置高亮对应页码段） -->
          <div
            v-if="item.view.slides.length > 1"
            class="pointer-events-none absolute z-20 left-5.5 bottom-5 flex items-center gap-1 rounded-full bg-slate-900/72 backdrop-blur-xs px-2 py-1"
            aria-hidden="true"
          >
            <span
              v-for="(_, sIdx) in item.view.slides.slice(0, 6)"
              :key="sIdx"
              class="h-1 rounded-full transition-all duration-150"
              :class="scrubIndexOf(item) === sIdx ? 'w-4 bg-white' : 'w-1.5 bg-white/45'"
            />
          </div>

          <span
            class="pointer-events-none absolute z-20 right-5.5 bottom-5 rounded-full bg-slate-900/84 backdrop-blur-xs px-2.5 py-0.5 text-[0.6875rem] font-semibold text-white tabular-nums"
          >
            <template v-if="item.view.slides.length > 1 && scrubMap[item.deck.id] !== undefined">
              {{ scrubIndexOf(item) + 1 }} / {{ item.view.slides.length }} ·
            </template>
            {{ translate('workbench.showcasePages', { count: item.deck.slideCount }) }}
          </span>
        </button>

        <div class="resource-card-body flex flex-1 flex-col justify-between gap-4 p-5">
          <div class="space-y-1.5">
            <div class="flex items-center gap-2 min-w-0">
              <span
                class="shrink-0 rounded-full bg-[var(--status-brand-bg)] px-2.5 py-0.5 text-[0.6875rem] font-semibold text-[var(--status-brand-fg)]"
              >
                {{ item.deck.category }}
              </span>
              <h3
                class="m-0 text-[1rem] font-bold tracking-[-0.012em] leading-snug text-foreground line-clamp-1 group-hover:text-primary transition-colors"
              >
                {{ item.deck.title }}
              </h3>
            </div>
            <p class="m-0 text-[0.8125rem] leading-relaxed text-muted-foreground line-clamp-2">
              {{ item.deck.summary }}
            </p>
          </div>

          <div class="flex flex-wrap items-center gap-2 pt-1">
            <Button
              size="sm"
              variant="secondary"
              class="flex-1 font-semibold hover:bg-[var(--status-brand-bg)] hover:text-[var(--status-brand-fg)]"
              @click="openLocal(item, $event.currentTarget as HTMLElement)"
            >
              {{ translate('workbench.showcaseOpenLocal') }}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              class="text-[var(--text-secondary)] hover:text-primary"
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
</template>
<script setup lang="ts">
import { onBeforeUnmount, onMounted, reactive, ref, shallowRef } from 'vue'
import type { PublicShowcaseDeck, PublicShowcaseList } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { onSpotlightLeave, onSpotlightMove } from '@/lib/spotlight'
import ProposalPreviewSlide from '../authoring/ProposalPreviewSlide.vue'
import { toPptistDocument, type PptistDocument } from '../editor/pptist-adapter'
import { api } from '../shared/api'
import AppIcon from '../ui/AppIcon.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import { useLocale } from './messages'
import { pageTexts } from '../authoring/page-text'

function showcaseTopic(deck: PublicShowcaseDeck) {
  const outline = [...pageTexts(deck.document).values()]
    .map((text) => text.trim().split('\n')[0]?.slice(0, 100))
    .filter(Boolean)
  return [`请参考《${deck.title}》的结构，帮我撰写一份主题演示文稿`, ...outline]
    .join('\n')
    .slice(0, 20000)
}

interface ShowcaseCard {
  deck: PublicShowcaseDeck
  view: PptistDocument
}

const emit = defineEmits<{
  openLocal: [payload: { document: PptistDocument; title: string; trigger: HTMLElement | null }]
  requestLogin: [
    payload: { trigger: HTMLElement | null; intentSummary: string; preservedTopic: string },
  ]
}>()

const { translate } = useLocale()
const cards = shallowRef<ShowcaseCard[]>([])
const scrubMap = reactive<Record<string, number | undefined>>({})
const busy = ref(false)
const error = ref('')
let active = true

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

async function load() {
  busy.value = true
  error.value = ''
  try {
    const { data } = await api.request<PublicShowcaseList>('/public/showcase', {
      schema: 'PublicShowcaseList',
    })
    if (!active) return
    cards.value = data.items.map((deck) => ({
      deck,
      view: toPptistDocument(deck.document),
    }))
  } catch (failure) {
    if (active)
      error.value =
        failure instanceof Error ? failure.message : translate('workbench.showcaseRetry')
  } finally {
    if (active) busy.value = false
  }
}

function openLocal(item: ShowcaseCard, trigger: HTMLElement | null) {
  emit('openLocal', {
    document: JSON.parse(JSON.stringify(item.view)) as PptistDocument,
    title: item.deck.title,
    trigger,
  })
}

onMounted(() => void load())
onBeforeUnmount(() => {
  active = false
})
</script>
