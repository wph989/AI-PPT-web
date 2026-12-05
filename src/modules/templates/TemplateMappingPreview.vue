<template>
  <aside
    class="mapping-preview sticky top-6 min-w-0 space-y-3 border-l border-border py-2 pl-6 pr-px"
    :aria-label="translate('templates.detail.layoutPreviewRegion')"
  >
    <div>
      <h3 class="text-sm font-semibold text-foreground">
        {{ translate('templates.detail.layoutPreview') }}
      </h3>
    </div>
    <p v-if="loading" class="text-sm text-muted-foreground" role="status">
      {{ translate('templates.detail.loadingLayout') }}
    </p>
    <div v-if="error" class="space-y-2">
      <Alert tone="error">{{ error }}</Alert>
      <Button variant="outline" size="sm" :disabled="loading" @click="load">{{
        translate('templates.detail.reload')
      }}</Button>
    </div>
    <div
      v-if="view && sample"
      class="preview-stage relative overflow-hidden rounded-xl ring-1 ring-border bg-card"
    >
      <ProposalPreviewSlide
        :key="sample.sampleId"
        :slide="view.slides[0]"
        :width="view.width"
        :height="view.height"
      />
      <div
        v-if="highlight"
        class="slot-highlight pointer-events-none absolute border-2 border-primary bg-primary/15"
        :style="highlight"
        aria-hidden="true"
      />
    </div>
    <p v-if="!loading && !sample && !error" class="text-xs text-muted-foreground">
      {{ translate('templates.detail.layoutSampleMissing') }}
    </p>
    <p v-if="objectId" class="text-xs text-muted-foreground">
      {{
        highlight
          ? translate('templates.detail.slotHighlighted')
          : translate('templates.detail.slotNotInPreview')
      }}
    </p>
  </aside>
</template>
<script setup lang="ts">
import { translate } from './messages'

import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { TemplatePreviewBundle } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import ProposalPreviewSlide from '../authoring/ProposalPreviewSlide.vue'
import { loadDocumentFonts } from '../editor/font-resources'
import type { PptistDocument } from '../editor/pptist-adapter'
import { useSession } from '../identity/session'
import { ApiError } from '../shared/api'
import { readTemplatePreviewBundle } from './template-content'
import { templatePreviewView } from './template-preview-view'

/** 布局确认时的对照画面：显示当前布局的原件样本，并标出所选槽位的位置。 */
const props = defineProps<{
  versionId: string
  layoutId?: string
  objectId?: string
  workspaceId?: string
}>()
const emit = defineEmits<{
  /** 当前账号已读不到这个版本的预览。 */
  denied: []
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
  const { geometry } = element
  return {
    left: `${(geometry.x / model.pageSize.width) * 100}%`,
    top: `${(geometry.y / model.pageSize.height) * 100}%`,
    width: `${(geometry.width / model.pageSize.width) * 100}%`,
    height: `${(geometry.height / model.pageSize.height) * 100}%`,
    transform: `rotate(${geometry.rotation}deg)`,
  }
})
function failed(failure: unknown, fallback: string) {
  // 预览 404 表示这个版本还没有可用画面，不等于访问被撤销。
  if (failure instanceof ApiError && (failure.status === 401 || failure.status === 403))
    emit('denied')
  error.value = failure instanceof Error ? failure.message : fallback
}
/** 换布局时重新准备画面；字体按样本加载，换走的样本随即释放。 */
async function render(current = sample.value) {
  const token = ++generation
  view.value = undefined
  releases.splice(0).forEach((release) => release())
  if (!current || !valid()) return
  error.value = ''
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
      failed(failure, translate('templates.detail.layoutPreviewFailed'))
  }
}
watch(sample, (current) => void render(current))
async function load() {
  if (loading.value) return
  loading.value = true
  error.value = ''
  try {
    const data = await readTemplatePreviewBundle(props.versionId, props.workspaceId)
    if (!valid()) return
    // 样本没有变化时侦听不会触发：重试读到同一份预览包时也要重新准备画面。
    const before = sample.value
    bundle.value = data
    if (sample.value === before) await render()
  } catch (failure) {
    if (valid()) failed(failure, translate('templates.detail.layoutReadFailed'))
  } finally {
    if (valid()) loading.value = false
  }
}
onMounted(load)
onBeforeUnmount(() => {
  active = false
  generation++
  releases.splice(0).forEach((release) => release())
})
</script>
