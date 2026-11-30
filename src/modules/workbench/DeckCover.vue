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
    <span v-if="pageCount !== null" class="cover-page-count">{{ pageCount }} 页</span>
  </div>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { DocumentModel } from '@aippt/protocol/types'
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
  // 页数角标由封面自己呈现：交给列表的话，每读完一张封面整张列表都要重渲染一次。
  pageCount = ref<number | null>(null)
const canRead = computed(
  () => ownerId === session.me?.user.id && !!session.me?.personalActions.includes('deck.read')
)
let observer: IntersectionObserver | undefined,
  active = true,
  visible = false,
  generation = 0
/** 眼前这张封面用到的字体和图片。 */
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
    // 排队期间卡片可能已经离开列表或换了文稿。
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
    // 读取期间卡片已经离开列表或换了文稿：这批资源没人用了。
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
  // 只读取进入或临近视口的卡片，不在列表加载时同时拉取全部文稿和私有素材。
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
// 逐项比较：会话被重新读取但账号和读取权限没变时，已生成的封面不必重新请求。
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
/* 相对于外层封面区域定位，落在右下角。 */
.cover-page-count {
  position: absolute;
  right: 10px;
  bottom: 9px;
  padding: 2px 6px;
  border-radius: 4px;
  color: #fff;
  background: #263547d9;
  font-size: 12px;
}
</style>
