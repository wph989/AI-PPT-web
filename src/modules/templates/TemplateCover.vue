<template>
  <div
    ref="host"
    class="w-full aspect-[16/9] overflow-hidden border-b border-border bg-secondary"
    :style="coverStyle"
    :aria-label="translate('templates.detail.coverLabel', { name: template.name })"
    :aria-busy="loading"
  >
    <ProposalPreviewSlide
      v-if="view"
      :slide="view.slides[0]"
      :width="view.width"
      :height="view.height"
      @failed="fail()"
    />
    <div
      v-else
      class="flex h-full flex-col items-center justify-center gap-2 p-4 text-center text-xs text-muted-foreground"
    >
      <LayoutTemplate class="size-7 text-muted-foreground/75" aria-hidden="true" />
      <span>{{ loading ? translate('templates.detail.loadingCover') : message }}</span>
    </div>
  </div>
</template>
<script setup lang="ts">
import { translate } from './messages'

import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { Template } from '@aippt/protocol/types'
import useImport from '@/hooks/useImport'
import ProposalPreviewSlide from '../authoring/ProposalPreviewSlide.vue'
import { loadDocumentFonts } from '../editor/font-resources'
import type { PptistDocument } from '../editor/pptist-adapter'
import { useSession } from '../identity/session'
import { ApiError } from '../shared/api'
import { acquireCoverSlot } from '../shared/cover-queue'
import { LayoutTemplate } from '@lucide/vue'
import {
  readTemplateFile,
  readTemplatePreviewBundle,
  readTemplateVersion,
} from './template-content'
import { templatePreviewView } from './template-preview-view'

/**
 * 模板卡片的封面：取发布版（没有发布版时取最新版本）的第一张原件样本。
 * 只为进入视口的卡片读取，并与文稿封面共用同时读取的数量上限。
 */
const props = defineProps<{
  template: Template
  workspaceId?: string
  canRead: boolean
  guest?: boolean
}>()
const session = useSession(),
  owner = session.me?.user.id
const { readPPTXFile } = useImport()
const host = ref<HTMLElement>(),
  view = shallowRef<PptistDocument>()
const coverStyle = computed(() =>
  view.value ? { aspectRatio: `${view.value.width} / ${view.value.height}` } : undefined
)
const loading = ref(false),
  message = ref(translate('templates.detail.awaitingPreview'))
let observer: IntersectionObserver | undefined,
  active = true,
  generation = 0,
  visible = false
const releases: (() => void)[] = []
function clear() {
  generation++
  loading.value = false
  view.value = undefined
  releases.splice(0).forEach((release) => release())
}
function fail(text = translate('templates.detail.coverUnavailable')) {
  clear()
  message.value = text
}
async function load() {
  clear()
  const current = generation
  const valid = () =>
    active &&
    current === generation &&
    (!!props.guest || (owner === session.me?.user.id && props.canRead))
  if (!valid()) {
    message.value = translate('templates.detail.coverDenied')
    return
  }
  loading.value = true
  const release = await acquireCoverSlot()
  try {
    // 排队期间卡片可能已经离开列表，或换了模板和范围。
    if (!valid()) return
    const published = props.template.publishedVersionId
    const draft =
      props.guest || published ? null : await readTemplateVersion(props.template, props.workspaceId)
    if (!valid()) return
    const versionId = published ?? (draft?.parserSnapshot ? draft.id : null)
    try {
      if (!versionId) throw new Error(translate('templates.detail.notParsed'))
      const bundle = await readTemplatePreviewBundle(versionId, props.workspaceId, !!props.guest)
      if (!valid()) return
      const sample = bundle.samples.find((item) => item.kind === 'original')
      if (!sample) throw new Error(translate('templates.detail.noCover'))
      await loadDocumentFonts(
        sample.model,
        valid,
        (releaseFont) => {
          if (valid()) releases.push(releaseFont)
          else releaseFont()
        },
        props.workspaceId
      )
      const preview = templatePreviewView(sample.model)
      // 空模板没有首张幻灯片，按封面不可用处理，避免把空对象传给原生渲染器。
      if (!preview.slides.length) throw new Error(translate('templates.detail.noCover'))
      if (valid()) view.value = preview
    } catch (failure) {
      // 草稿版本要解析完成后才有预览样本：此前退回读取原件本身，封面不以解析或发布为前提。
      if (!draft || !valid()) throw failure
      const document = await readPPTXFile(await readTemplateFile(draft, props.workspaceId, valid))
      if (!document.slides.length)
        throw new Error(translate('templates.detail.noCover'), { cause: failure })
      if (valid()) view.value = document
    }
  } catch (failure) {
    if (valid())
      fail(
        failure instanceof ApiError && [401, 403].includes(failure.status)
          ? translate('templates.detail.coverDenied')
          : undefined
      )
  } finally {
    release()
    // 旧请求结束时不能清掉新请求的加载状态，否则切换范围后会短暂显示错误占位。
    if (active && current === generation) loading.value = false
  }
}
onMounted(() => {
  // 只为进入视口的卡片读取真实模板，避免一次下载整页的私有字体和样本。
  observer = new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) {
      visible = true
      observer?.disconnect()
      void load()
    }
  })
  observer.observe(host.value!)
})
// 逐项比较：列表刷新会换新的模板对象，只有版本、范围、权限或账号真的变了才重新生成封面。
watch(
  [
    () => props.template.publishedVersionId,
    () => props.template.revision,
    () => props.workspaceId,
    () => props.canRead,
    () => session.me?.user.id,
  ],
  () => {
    clear()
    if (visible) void load()
  }
)
onBeforeUnmount(() => {
  active = false
  observer?.disconnect()
  clear()
})
</script>
