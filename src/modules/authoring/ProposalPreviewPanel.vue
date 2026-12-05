<template>
  <section class="space-y-3" :aria-label="translate('整组页面修改预览')">
    <Button variant="outline" size="sm" :disabled="loading || disabled" @click="load">
      {{
        loading
          ? translate('正在准备预览…')
          : preview
            ? translate('重新核对页面预览')
            : translate('预览所有修改页面')
      }}
    </Button>
    <Alert v-if="error" tone="error">{{ error }}</Alert>
    <template v-if="preview && view">
      <template v-if="preview.structure">
        <p class="text-xs font-medium text-foreground" role="status">
          {{
            translate('preview.structure', {
              before: preview.structure.beforeSlideOrder.length,
              after: preview.structure.afterSlideOrder.length,
              removed: preview.structure.removedPages.length,
            })
          }}
        </p>
        <p v-if="preview.structure.removedPages.length" class="text-xs text-destructive">
          {{ translate('删除范围：')
          }}{{
            preview.structure.removedPages.map(({ page }) => originalLabel(page.slideId)).join('、')
          }}
        </p>
        <p class="text-xs text-muted-foreground">
          {{ translate('应用后顺序：')
          }}{{
            preview.structure.afterSlideOrder.map(originalLabel).join(' → ') ||
            translate('文稿将没有页面')
          }}
        </p>
      </template>
      <p v-else class="text-xs text-muted-foreground">
        {{ translate('preview.count', { count: view.slides.length }) }}
      </p>
      <div class="preview-pages">
        <figure
          v-for="(slide, index) in view.slides"
          :key="slide.id"
          class="space-y-2 rounded-xl border border-border bg-secondary p-2.5"
        >
          <figcaption
            class="text-xs font-medium"
            :class="entries[index].deleted ? 'text-destructive' : 'text-foreground'"
          >
            {{
              entries[index].deleted
                ? translate('将删除 · {value1}', { value1: originalLabel(slide.id) })
                : candidateLabel(slide.id, index)
            }}
          </figcaption>
          <ProposalPreviewSlide
            :slide="slide"
            :width="view.width"
            :height="view.height"
            @ready="renderedSlide"
            @failed="previewFailed"
          />
          <Accordion
            v-if="
              entries[index].page.notes ||
              (entries[index].deleted && sourceBindings(entries[index].page).length)
            "
          >
            <AccordionItem
              v-if="entries[index].page.notes"
              :title="
                entries[index].deleted ? translate('原页演讲备注') : translate('候选演讲备注')
              "
              value="notes"
            >
              <p class="text-xs whitespace-pre-wrap text-muted-foreground">
                {{ entries[index].page.notes }}
              </p>
            </AccordionItem>
            <AccordionItem
              v-if="entries[index].deleted && sourceBindings(entries[index].page).length"
              :title="
                translate('将随本页删除的来源绑定（{value1} 条）', {
                  value1: sourceBindings(entries[index].page).length,
                })
              "
              value="bindings"
            >
              <ul class="space-y-1 text-xs text-muted-foreground">
                <li v-for="binding in sourceBindings(entries[index].page)" :key="binding.bindingId">
                  {{ binding.locator || translate('未标注位置') }}
                </li>
              </ul>
            </AccordionItem>
          </Accordion>
        </figure>
      </div>
    </template>
  </section>
</template>
<script setup lang="ts">
import { translate } from './messages'

import Accordion from '@/components/ui/Accordion.vue'
import AccordionItem from '@/components/ui/AccordionItem.vue'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'

import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import type { DocumentModel, DocumentPage, Proposal, ProposalPreview } from '@aippt/protocol/types'
import { api } from '../shared/api'
import { toPptistDocument, type PptistDocument } from '../editor/pptist-adapter'
import { loadDocumentResources, type DocumentResources } from '../editor/document-resources'
import ProposalPreviewSlide from './ProposalPreviewSlide.vue'

const props = defineProps<{ proposal: Proposal; disabled: boolean }>()
const emit = defineEmits<{
  ready: [preview: { candidateSha256: string; etag: string } | null]
}>()
const loading = ref(false),
  error = ref('')
const preview = shallowRef<ProposalPreview | null>(null),
  view = shallowRef<PptistDocument | null>(null)
// 被删除原页只用于核对，不能把它们作为应用后的候选正文交回服务器。
const entries = computed(() => [
  ...(preview.value?.structure?.removedPages ?? []).map(({ page }) => ({ page, deleted: true })),
  ...(preview.value?.pages ?? []).map(({ page }) => ({ page, deleted: false })),
])
function originalLabel(slideId: string) {
  const index = preview.value?.structure?.beforeSlideOrder.indexOf(slideId) ?? -1
  return index < 0 ? translate('新增页') : translate('原第 {value1} 页', { value1: index + 1 })
}
function candidateLabel(slideId: string, index: number) {
  const structure = preview.value?.structure
  return structure
    ? translate('应用后第 {value1} 页（{value2}）', {
        value1: structure.afterSlideOrder.indexOf(slideId) + 1,
        value2: originalLabel(slideId),
      })
    : translate('候选页面 {value1}', { value1: index + 1 })
}
function sourceBindings(page: DocumentPage) {
  const collect = (element: DocumentPage['elements'][number]): DocumentPage['sourceBindings'] => [
    ...element.sourceBindings,
    ...(element.kind === 'group' ? element.content.children.flatMap(collect) : []),
  ]
  return [
    ...new Map(
      [...page.sourceBindings, ...page.elements.flatMap(collect)].map((binding) => [
        binding.bindingId,
        binding,
      ])
    ).values(),
  ]
}
let proposalEtag: string | null = null
let generation = 0
/** 眼前这份预览用到的字体和图片。 */
let resources: DocumentResources | undefined
function clear() {
  generation++
  rendered.clear()
  preview.value = null
  view.value = null
  proposalEtag = null
  loading.value = false
  resources?.release()
  resources = undefined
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
      throw new Error(translate('提案目标已经变化，请重新生成修改提案。'))
    if (!etag) throw new Error(translate('提案缺少版本标识，请重新读取后再确认。'))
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
    const previewPages = [
      ...(data.preview.structure?.removedPages ?? []),
      ...data.preview.pages,
    ].map(({ page }) => page)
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
      slideOrder: previewPages.map((page) => page.slideId),
      pages: previewPages,
    }
    const loaded = await loadDocumentResources(model, valid)
    if (!valid()) {
      loaded.release()
      return
    }
    resources = loaded
    view.value = toPptistDocument(model, loaded.images)
    preview.value = data.preview
    // 实际预览全部挂载并等待字体/图片完成后才开放确认；失败不能只展示补丁JSON冒充实画面。
  } catch (failure) {
    if (valid())
      error.value = failure instanceof Error ? failure.message : translate('页面预览准备失败。')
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
// 逐项比较：提案列表每次刷新都会换新对象，只有修订或可用状态真的变了才作废已加载的预览。
watch([() => props.proposal.revision, () => props.disabled], clear)
onBeforeUnmount(clear)
</script>
<style scoped>
.proposal-preview {
  margin-top: 12px;
}
figure {
  margin: 0;
  min-width: 0;
}
.preview-pages {
  /* 两页候选可并列核对；限制单页放大，避免宽屏中一张预览吞掉整个会话高度。 */
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr));
  gap: 20px;
  max-width: 1080px;
  margin: 16px 0;
}
figcaption {
  margin-bottom: 8px;
  color: var(--foreground);
  font-weight: 600;
}
.deleted-range {
  color: var(--destructive);
}
.structure-summary,
.order-summary,
.deleted-range,
li {
  overflow-wrap: anywhere;
}
.proposal-notes {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
