<template>
  <section class="proposal-preview" aria-label="整组页面修改预览">
    <ElButton :disabled="loading || disabled" @click="load" native-type="button">
      {{ loading ? '正在准备预览…' : preview ? '重新核对页面预览' : '预览所有修改页面' }}
    </ElButton>
    <p v-if="error" role="alert" class="error">{{ error }}</p>
    <template v-if="preview && view">
      <p class="muted">共 {{ view.slides.length }} 页，将作为一次操作全部应用。</p>
      <figure v-for="(slide, index) in view.slides" :key="slide.id">
        <ProposalPreviewSlide
          :slide="slide"
          :width="view.width"
          :height="view.height"
          @ready="renderedSlide"
          @failed="previewFailed"
        />
        <figcaption>候选页面 {{ index + 1 }}</figcaption>
        <details v-if="preview.pages[index].page.notes">
          <summary>候选演讲备注</summary>
          <p class="proposal-notes">{{ preview.pages[index].page.notes }}</p>
        </details>
      </figure>
    </template>
  </section>
</template>
<script setup lang="ts">
import { ElButton } from 'element-plus'

import { onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import type { DocumentModel, Proposal, ProposalPreview } from '@aippt/protocol/types'
import { api } from '../shared/api'
import { toPptistDocument, type PptistDocument } from '../editor/pptist-adapter'
import { loadEditorImages } from '../editor/image-resources'
import { loadDocumentFonts } from '../editor/font-resources'
import ProposalPreviewSlide from './ProposalPreviewSlide.vue'

const props = defineProps<{ proposal: Proposal; disabled: boolean }>()
const emit = defineEmits<{
  ready: [preview: { candidateSha256: string; etag: string } | null]
}>()
const loading = ref(false),
  error = ref('')
const preview = shallowRef<ProposalPreview | null>(null),
  view = shallowRef<PptistDocument | null>(null)
let proposalEtag: string | null = null
let generation = 0
const urls = new Set<string>()
const fonts = new Set<() => void>()
function clear() {
  generation++
  rendered.clear()
  preview.value = null
  view.value = null
  proposalEtag = null
  loading.value = false
  for (const url of urls) URL.revokeObjectURL(url)
  urls.clear()
  for (const release of fonts) release()
  fonts.clear()
  emit('ready', null)
}
async function load() {
  if (loading.value || props.disabled) return
  clear()
  const current = generation
  const valid = () => current === generation && !props.disabled
  loading.value = true
  error.value = ''
  try {
    const { data, etag } = await api.request<Proposal>(
      `/messages/${props.proposal.messageId}/proposal`,
      {
        schema: 'Proposal',
      }
    )
    if (!valid()) return
    if (data.status !== 'awaiting_confirmation' || !data.preview)
      throw new Error('提案目标已经变化，请重新生成修改提案。')
    if (!etag) throw new Error('提案缺少版本标识，请重新读取后再确认。')
    // 预览摘要与其GET返回的ETag一同交接，防止确认时使用列表版本或后来读取的候选。
    proposalEtag = etag
    const {
      pageSize,
      theme,
      templateRef,
      resourceManifest,
      fontManifest,
      masterBindings,
      layoutBindings,
    } = data.preview.environment
    const model: DocumentModel = {
      schemaVersion: 1,
      deckId: data.deckId,
      contentRevision: data.basis.contentRevision,
      structureRevision: data.basis.structureRevision ?? 0,
      environmentRevision: data.basis.environmentRevision ?? 0,
      pageSize,
      theme,
      templateRef,
      resourceManifest,
      fontManifest,
      masterBindings,
      layoutBindings,
      slideOrder: data.preview.pages.map(({ page }) => page.slideId),
      pages: data.preview.pages.map(({ page }) => page),
    }
    await loadDocumentFonts(model, valid, (release) => fonts.add(release))
    const images = await loadEditorImages(model, valid, (url) => urls.add(url))
    if (!valid()) return
    view.value = toPptistDocument(model, images)
    preview.value = data.preview
    // 实际预览全部挂载并等待字体/图片完成后才开放确认；失败不能只展示补丁JSON冒充实画面。
  } catch (failure) {
    if (valid()) error.value = failure instanceof Error ? failure.message : '页面预览准备失败。'
  } finally {
    if (current === generation) loading.value = false
  }
}
const rendered = new Set<string>()
function previewFailed(message: string) {
  error.value = message
  emit('ready', null)
}
function renderedSlide(slideId: string) {
  if (error.value) return
  rendered.add(slideId)
  if (
    preview.value &&
    view.value &&
    proposalEtag &&
    view.value.slides.every((slide) => rendered.has(slide.id))
  )
    emit('ready', { candidateSha256: preview.value.candidateSha256, etag: proposalEtag })
}
watch(
  () => [props.proposal.revision, props.disabled],
  () => {
    rendered.clear()
    clear()
  }
)
onBeforeUnmount(clear)
</script>
<style scoped>
.proposal-preview {
  margin-top: 12px;
}
figure {
  margin: 16px 0;
}
figcaption {
  margin-top: 8px;
  color: #52647d;
}
.proposal-notes {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
