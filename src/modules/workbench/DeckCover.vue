<template>
  <div ref="host" class="deck-cover-preview" :aria-busy="loading" :aria-label="`${title}的封面`">
    <ProposalPreviewSlide
      v-if="view"
      :slide="view.slides[0]"
      :width="view.width"
      :height="view.height"
      :fit-height="true"
      @failed="failed"
    />
    <div v-else class="cover-state">
      <span role="status">{{
        error || (loading ? '读取封面…' : empty ? '空白文稿' : '等待预览')
      }}</span>
      <button v-if="error && canRead" type="button" @click.stop="load">重试封面</button>
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { DocumentModel } from '@aippt/protocol/types'
import { api } from '../shared/api'
import { useSession } from '../identity/session'
import { toPptistDocument, type PptistDocument } from '../editor/pptist-adapter'
import { loadDocumentFonts } from '../editor/font-resources'
import { loadEditorImages } from '../editor/image-resources'
import ProposalPreviewSlide from '../authoring/ProposalPreviewSlide.vue'
const props = defineProps<{ deckId: string; title: string; updatedAt: string }>()
const emit = defineEmits<{ loaded: [pageCount: number] }>()
const session = useSession(),
  ownerId = session.me?.user.id
const host = ref<HTMLElement>(),
  view = shallowRef<PptistDocument | null>(null)
const loading = ref(false),
  error = ref(''),
  empty = ref(false)
const canRead = computed(
  () => ownerId === session.me?.user.id && !!session.me?.personalActions.includes('deck.read')
)
let observer: IntersectionObserver | undefined,
  active = true,
  visible = false,
  generation = 0
const urls = new Set<string>(),
  fonts = new Set<() => void>()
function clear() {
  generation++
  view.value = null
  urls.forEach((url) => URL.revokeObjectURL(url))
  urls.clear()
  fonts.forEach((release) => release())
  fonts.clear()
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
  try {
    const { data: model } = await api.request<DocumentModel>(`/decks/${props.deckId}/cover`, {
      schema: 'DocumentModel',
    })
    if (!valid()) return
    if (model.deckId !== props.deckId) throw new Error('封面文稿身份不一致')
    const first = model.pages.find((page) => page.slideId === model.slideOrder[0])
    emit('loaded', model.slideOrder.length)
    if (!first) {
      empty.value = true
      return
    }
    const cover = { ...model, pages: [first], slideOrder: [first.slideId] }
    await loadDocumentFonts(cover, valid, (release) => {
      if (valid()) fonts.add(release)
      else release()
    })
    const images = await loadEditorImages(cover, valid, (url) => {
      if (valid()) urls.add(url)
      else URL.revokeObjectURL(url)
    })
    if (valid()) view.value = toPptistDocument(cover, images)
  } catch (failure) {
    if (valid()) failed(failure instanceof Error ? failure.message : '封面读取失败')
  } finally {
    if (current === generation) loading.value = false
  }
}
onMounted(() => {
  // 只读取进入视口的卡片，不在列表加载时同时拉取全部文稿和私有素材。
  observer = new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) {
      visible = true
      observer?.disconnect()
      void load()
    }
  })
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
watch(
  () => [session.me?.user.id, session.me?.personalActions.includes('deck.read')],
  () => {
    if (ownerId !== session.me?.user.id || !session.me?.personalActions.includes('deck.read'))
      failed('无权读取封面')
    else if (visible) void load()
  }
)
onBeforeUnmount(() => {
  active = false
  observer?.disconnect()
  clear()
})
</script>
<style scoped>
.deck-cover-preview {
  width: 100%;
  min-height: 43px;
  display: grid;
  place-items: center;
  color: #52647d;
  background: #eef2f8;
  font-size: 13px;
  overflow: hidden;
}
.cover-state {
  display: grid;
  gap: 8px;
  justify-items: center;
  max-width: 100%;
  padding: 12px;
  overflow-wrap: anywhere;
  text-align: center;
}
.cover-state button {
  min-height: 32px;
  padding: 4px 10px;
  font-size: 13px;
}
</style>
