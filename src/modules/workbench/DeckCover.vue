<template>
  <div
    ref="host"
    class="deck-cover-preview relative w-full h-full grid place-items-center overflow-hidden bg-secondary/70 text-muted-foreground text-xs"
    :aria-busy="loading"
    :aria-label="`${title}的封面`"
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
      <span role="status">{{
        error || (loading ? '读取封面…' : empty ? '空白文稿' : '等待预览')
      }}</span>
    </div>
    <Button
      v-if="!view && error && canRead"
      variant="outline"
      size="sm"
      class="absolute left-2.5 bottom-2 z-10 bg-card/90 backdrop-blur-xs"
      @click.stop="load"
    >
      重试封面
    </Button>
    <span
      v-if="pageCount !== null"
      class="cover-page-count pointer-events-none absolute right-2.5 bottom-2 rounded-md bg-stone-900/75 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs tabular-nums"
    >
      {{ pageCount }} 页
    </span>
  </div>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { DocumentModel } from '@aippt/protocol/types'
import Button from '@/components/ui/Button.vue'
import { api } from '../shared/api'
import { useSession } from '../identity/session'
import { toPptistDocument, type PptistDocument } from '../editor/pptist-adapter'
import { loadDocumentResources, type DocumentResources } from '../editor/document-resources'
import ProposalPreviewSlide from '../authoring/ProposalPreviewSlide.vue'
import { acquireCoverSlot } from '../shared/cover-queue'

const props = defineProps<{ deckId: string; title: string; updatedAt: string }>()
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
    if (model.deckId !== props.deckId) throw new Error('封面文稿身份不一致')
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
    if (valid()) failed(failure instanceof Error ? failure.message : '封面读取失败')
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
    failed('无权读取封面')
  else if (visible) void load()
})

onBeforeUnmount(() => {
  active = false
  observer?.disconnect()
  clear()
})
</script>
