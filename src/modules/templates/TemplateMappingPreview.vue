<template>
  <aside class="mapping-preview" aria-label="当前布局实际预览">
    <h3>当前布局预览</h3>
    <p class="muted">选择槽位后，画面中会标出对应对象。</p>
    <p v-if="loading" role="status">正在读取真实布局…</p>
    <p v-if="error" role="status" class="error">{{ error }}</p>
    <div v-if="view && sample" class="preview-stage">
      <ProposalPreviewSlide
        :key="sample.sampleId"
        :slide="view.slides[0]"
        :width="view.width"
        :height="view.height"
      />
      <div v-if="highlight" class="slot-highlight" :style="highlight" aria-hidden="true"></div>
    </div>
    <p v-if="!loading && !sample && !error" class="muted">
      此布局尚无可读取的原件样本，请刷新解析结果。
    </p>
    <p v-if="objectId" class="muted">
      {{ highlight ? '已高亮所选槽位' : '此槽位未出现在当前原件样本中' }}
    </p>
  </aside>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { TemplatePreviewBundle } from '@aippt/protocol/types'
import { api } from '../shared/api'
import { useSession } from '../identity/session'
import { loadDocumentFonts } from '../editor/font-resources'
import ProposalPreviewSlide from '../authoring/ProposalPreviewSlide.vue'
import { templatePreviewView } from './template-preview-view'
import type { PptistDocument } from '../editor/pptist-adapter'
const props = defineProps<{
  versionId: string
  layoutId?: string
  objectId?: string
  workspaceId?: string
}>()
const session = useSession(),
  owner = session.me?.user.id
const bundle = shallowRef<TemplatePreviewBundle>(),
  view = shallowRef<PptistDocument>()
const loading = ref(false),
  error = ref('')
let active = true,
  generation = 0
const releases: Array<() => void> = []
const valid = () => active && session.me?.user.id === owner
const sample = computed(() =>
  bundle.value?.samples.find(
    (item) =>
      item.kind === 'original' && item.model.pages[0]?.layoutRef?.layoutId === props.layoutId
  )
)
const highlight = computed(() => {
  const model = sample.value?.model
  const element = model?.pages[0]?.elements.find(
    (item) => item.originRef?.placeholderRef === props.objectId
  )
  if (!element || !model || !props.objectId) return null
  const geometry = element.geometry
  return {
    left: `${(geometry.x / model.pageSize.width) * 100}%`,
    top: `${(geometry.y / model.pageSize.height) * 100}%`,
    width: `${(geometry.width / model.pageSize.width) * 100}%`,
    height: `${(geometry.height / model.pageSize.height) * 100}%`,
    transform: `rotate(${geometry.rotation}deg)`,
  }
})
watch(sample, async (current) => {
  const token = ++generation
  view.value = undefined
  releases.splice(0).forEach((release) => release())
  if (!current || !valid()) return
  try {
    await loadDocumentFonts(
      current.model,
      () => valid() && token === generation,
      (release) => releases.push(release),
      props.workspaceId
    )
    if (valid() && token === generation) view.value = templatePreviewView(current.model)
  } catch (failure) {
    if (valid() && token === generation)
      error.value = failure instanceof Error ? failure.message : '布局预览失败'
  }
})
onMounted(async () => {
  loading.value = true
  try {
    const response = await api.request<TemplatePreviewBundle>(
      `/template-versions/${props.versionId}/preview`,
      { schema: 'TemplatePreviewBundle', workspaceId: props.workspaceId }
    )
    if (valid()) bundle.value = response.data
  } catch (failure) {
    if (valid()) error.value = failure instanceof Error ? failure.message : '布局读取失败'
  } finally {
    if (valid()) loading.value = false
  }
})
onBeforeUnmount(() => {
  active = false
  generation++
  releases.splice(0).forEach((release) => release())
})
</script>
<style scoped>
.mapping-preview {
  position: sticky;
  top: 24px;
  align-self: start;
  min-width: 0;
  padding: 24px 0 24px 24px;
  border-left: 1px solid var(--ui-border);
}
.preview-stage {
  position: relative;
}
.slot-highlight {
  position: absolute;
  border: 3px solid var(--ui-brand);
  background: #3157d51a;
  pointer-events: none;
}
</style>
