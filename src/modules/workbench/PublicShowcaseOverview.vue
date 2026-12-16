<template>
  <section class="public-showcase space-y-5" aria-labelledby="library-title">
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div class="space-y-1">
        <h2 id="library-title" class="workspace-section-title">
          {{ translate('workbench.showcaseTitle') }}
        </h2>
        <p class="text-sm text-muted-foreground">
          {{ translate('workbench.showcaseSubtitle') }}
        </p>
      </div>
      <Button variant="outline" size="sm" :disabled="busy" @click="load">
        <AppIcon name="refresh" />
        {{ translate('decks.refresh') }}
      </Button>
    </div>

    <p v-if="busy" role="status" class="text-sm text-muted-foreground">
      {{ translate('workbench.showcaseLoading') }}
    </p>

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
      :title="translate('workbench.showcaseEmpty')"
      :description="translate('workbench.showcaseStart')"
    />
    <ul v-else class="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
      <li
        v-for="item in cards"
        :key="item.deck.id"
        class="resource-card group flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-[var(--shadow-card)] transition-all duration-[180ms] ease-[var(--ease-apple)] hover:border-primary/40 hover:shadow-[var(--shadow-bento)]"
      >
        <button
          type="button"
          class="relative aspect-[16/9] w-full overflow-hidden border-b border-border bg-secondary text-left cursor-pointer"
          :aria-label="`${item.deck.title} · ${translate('workbench.showcaseOpenLocal')}`"
          @click="openLocal(item, $event.currentTarget as HTMLElement)"
        >
          <ProposalPreviewSlide
            v-if="item.view.slides[0]"
            :slide="item.view.slides[0]"
            :width="item.view.width"
            :height="item.view.height"
            :fit-height="true"
          />
          <span
            class="pointer-events-none absolute right-2.5 bottom-2 rounded-sm bg-[#1D1D1F]/76 px-2 py-0.5 text-supporting font-medium text-white backdrop-blur-sm tabular-nums"
          >
            {{ translate('workbench.showcasePages', { count: item.deck.slideCount }) }}
          </span>
        </button>

        <div class="resource-card-body flex flex-1 flex-col justify-between gap-3 p-4">
          <div class="space-y-1.5">
            <div class="flex items-center gap-2">
              <Badge tone="brand" effect="outline">{{ item.deck.category }}</Badge>
              <h3 class="text-[15px] font-semibold leading-snug text-foreground line-clamp-1">
                {{ item.deck.title }}
              </h3>
            </div>
            <p class="text-xs leading-relaxed text-muted-foreground line-clamp-2">
              {{ item.deck.summary }}
            </p>
          </div>

          <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-border/60">
            <Button
              size="sm"
              variant="outline"
              class="flex-1"
              @click="openLocal(item, $event.currentTarget as HTMLElement)"
            >
              {{ translate('workbench.showcaseOpenLocal') }}
            </Button>
            <Button
              variant="ghost"
              size="sm"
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
import { onBeforeUnmount, onMounted, shallowRef, ref } from 'vue'
import type { PublicShowcaseDeck, PublicShowcaseList } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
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
const busy = ref(false)
const error = ref('')
let active = true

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
