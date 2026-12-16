<template>
  <div
    ref="host"
    class="deck-cover-preview relative w-full h-full grid place-items-center overflow-hidden bg-secondary text-muted-foreground text-supporting"
    :class="{ 'blank-cover': empty && !loading && !error }"
    :aria-busy="loading"
    :data-cover-slide-id="view?.slides[0]?.id"
    :aria-label="`${title} ${translate('workbench.deckCover')}`"
  >
    <ProposalPreviewSlide
      v-if="view"
      :slide="view.slides[0]"
      :width="view.width"
      :height="view.height"
      :fit-height="true"
      @failed="failed"
    />
    <div
      v-else
      class="cover-state grid justify-items-center gap-2 p-3 text-center max-w-full break-words"
    >
      <span v-if="empty && !loading && !error" aria-hidden="true" class="blank-page" />
      <span role="status">{{
        error ||
        (loading
          ? translate('workbench.readingCover')
          : empty
            ? translate('workbench.emptyDeck')
            : translate('workbench.waitingPreview'))
      }}</span>
    </div>
    <Button
      v-if="!view && error && canRead"
      variant="outline"
      size="sm"
      class="absolute left-2.5 bottom-2 z-10 bg-card/92 backdrop-blur-sm"
      @click.stop="load"
    >
      {{ translate('workbench.retryCover') }}
    </Button>
    <span
      v-if="pageCount !== null"
      class="cover-page-count pointer-events-none absolute right-2.5 bottom-2 rounded-sm bg-[#1D1D1F]/76 px-2 py-0.5 text-supporting font-medium text-white backdrop-blur-sm tabular-nums"
    >
      {{ pageCount }} {{ translate('workbench.pageCount') }}
    </span>
  </div>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { DocumentModel } from '@aippt/protocol/types'
import Button from '@/components/ui/Button.vue'
import { useLocale } from './messages'
import { api } from '../shared/api'
import { useSession } from '../identity/session'
import { toPptistDocument, type PptistDocument } from '../editor/pptist-adapter'
import { loadDocumentResources, type DocumentResources } from '../editor/document-resources'
import ProposalPreviewSlide from '../authoring/ProposalPreviewSlide.vue'
import { acquireCoverSlot } from '../shared/cover-queue'

const props = defineProps<{ deckId: string; title: string; updatedAt: string }>()
const { translate } = useLocale()
const session = useSession(),
  ownerId = session.me?.user.id
const host = ref<HTMLElement>(),
  view = shallowRef<PptistDocument | null>(null)
const loading = ref(false),
  error = ref(''),
  empty = ref(false),
  pageCount = ref<number | null>(null)
const canRead = computed(
  () => ownerId === session.me?.user.id && !!session.me?.personalActions.includes('deck.read')
)
let observer: IntersectionObserver | undefined,
  active = true,
  visible = false,
  generation = 0
let resources: DocumentResources | undefined

function clear() {
  generation++
  view.value = null
  pageCount.value = null
  resources?.release()
  resources = undefined
}
function failed(message: string) {
  clear()
  loading.value = false
  error.value = message
}
async function load() {
  if (!canRead.value || loading.value) return
  clear()
  error.value = ''
  empty.value = false
  loading.value = true
  const current = generation
  const valid = () =>
    active &&
    current === generation &&
    ownerId === session.me?.user.id &&
    !!session.me?.personalActions.includes('deck.read')
  const release = await acquireCoverSlot()
  try {
    if (!valid()) return
    const { data: model } = await api.request<DocumentModel>(`/decks/${props.deckId}/cover`, {
      schema: 'DocumentModel',
    })
    if (!valid()) return
    if (model.deckId !== props.deckId) throw new Error(translate('workbench.coverIdentityMismatch'))
    const first = model.pages.find((page) => page.slideId === model.slideOrder[0])
    pageCount.value = model.slideOrder.length
    if (!first) {
      empty.value = true
      return
    }
    const cover = { ...model, pages: [first], slideOrder: [first.slideId] }
    const loaded = await loadDocumentResources(cover, valid)
    if (!valid()) {
      loaded.release()
      return
    }
    resources = loaded
    view.value = toPptistDocument(cover, loaded.images)
  } catch (failure) {
    if (valid())
      failed(failure instanceof Error ? failure.message : translate('workbench.coverReadFailed'))
  } finally {
    release()
    if (current === generation) loading.value = false
  }
}

onMounted(() => {
  observer = new IntersectionObserver(
    ([entry]) => {
      if (entry.isIntersecting) {
        visible = true
        observer?.disconnect()
        void load()
      }
    },
    { rootMargin: '240px 0px' }
  )
  observer.observe(host.value!)
})

watch(
  () => [props.deckId, props.updatedAt],
  () => {
    clear()
    loading.value = false
    if (visible) void load()
  }
)

watch([() => session.me?.user.id, () => session.me?.personalActions.includes('deck.read')], () => {
  if (ownerId !== session.me?.user.id || !session.me?.personalActions.includes('deck.read'))
    failed(translate('workbench.coverPermissionDenied'))
  else if (visible) void load()
})

onBeforeUnmount(() => {
  active = false
  observer?.disconnect()
  clear()
})
</script>
<style scoped>
.blank-cover {
  background:
    radial-gradient(var(--paper-dot) 0.8px, transparent 1px) 0 0 / 13px 13px,
    var(--paper-base);
  box-shadow: inset 0 0 0 1px var(--paper-outline);
}
.blank-page {
  width: 54px;
  aspect-ratio: 16 / 9;
  border: 1px solid var(--status-brand-border);
  border-radius: 4px;
  background: linear-gradient(225deg, var(--brand-fold) 7px, #fff 7.5px);
  box-shadow:
    -4px 3px 0 var(--paper-fold),
    -7px 6px 0 var(--brand-fold),
    -3px 8px 12px rgb(28 68 49 / 14%);
  transform: translateY(-3px) rotate(-6deg);
}
</style>
