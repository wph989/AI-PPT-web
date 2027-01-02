<template>
  <ProposalPreviewSlide
    v-if="view && !error"
    class="readonly-slide"
    :slide="view.slides[0]"
    :width="view.width"
    :height="view.height"
    :aria-label="label"
    fit-height
    @ready="emit('ready')"
    @failed="error = translate('页面预览准备失败。')"
  />
  <div v-else-if="error" class="space-y-3 text-center">
    <p role="alert" class="text-sm text-foreground">{{ error }}</p>
    <Button variant="outline" size="sm" @click="retry++">{{ translate('重试页面预览') }}</Button>
  </div>
  <p v-else role="status" class="text-sm text-muted-foreground">{{ translate('正在准备预览…') }}</p>
</template>

<script setup lang="ts">
import { ref, shallowRef, watch } from 'vue'
import type { DocumentModel } from '@aippt/protocol/types'
import Button from '@/components/ui/Button.vue'
import { loadDocumentResources, type DocumentResources } from '../editor/document-resources'
import { toPptistDocument, type PptistDocument } from '../editor/pptist-adapter'
import ProposalPreviewSlide from './ProposalPreviewSlide.vue'
import { translate } from './messages'

const props = defineProps<{
  model: DocumentModel
  slideId: string
  label: string
  workspaceId?: string
}>()
const emit = defineEmits<{ ready: [] }>()
const view = shallowRef<PptistDocument>()
const error = ref('')
const retry = ref(0)

// 只读取当前页的图片，不初始化可写画布。翻页、撤权或离开时释放已授权的资源。
watch(
  [() => props.model, () => props.slideId, () => props.workspaceId, retry],
  async ([model, slideId], _, onCleanup) => {
    let active = true
    let resources: DocumentResources | undefined
    onCleanup(() => {
      active = false
      resources?.release()
    })
    view.value = undefined
    error.value = ''
    try {
      const page = model.pages.find((item) => item.slideId === slideId)
      if (!page) throw new Error(translate('未找到该页，请刷新文稿后重试。'))
      const current = { ...model, pages: [page], slideOrder: [slideId] }
      resources = await loadDocumentResources(current, () => active, {
        workspaceId: props.workspaceId,
      })
      if (!active) return resources.release()
      view.value = toPptistDocument(current, resources.images)
    } catch (failure) {
      resources?.release()
      if (active)
        error.value = failure instanceof Error ? failure.message : translate('页面预览准备失败。')
    }
  },
  { immediate: true }
)
</script>

<style scoped>
/* 留白沿用舞台底色，只有按文稿比例缩放的实际页面显示纸张背景。 */
.readonly-slide.proposal-slide {
  background: transparent;
  border: 0;
}
</style>
