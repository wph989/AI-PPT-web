<template>
  <div
    ref="host"
    class="template-cover"
    :style="coverStyle"
    :aria-label="`${template.name}的封面`"
    :aria-busy="loading"
  >
    <ProposalPreviewSlide
      v-if="view"
      :slide="view.slides[0]"
      :width="view.width"
      :height="view.height"
      @failed="fail()"
    />
    <div v-else class="cover-state">
      <AppIcon name="layout" />
      <span>{{ loading ? '正在读取封面…' : message }}</span>
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { Template } from '@aippt/protocol/types'
import useImport from '@/hooks/useImport'
import ProposalPreviewSlide from '../authoring/ProposalPreviewSlide.vue'
import { loadDocumentFonts } from '../editor/font-resources'
import type { PptistDocument } from '../editor/pptist-adapter'
import { useSession } from '../identity/session'
import { ApiError } from '../shared/api'
import { acquireCoverSlot } from '../shared/cover-queue'
import AppIcon from '../ui/AppIcon.vue'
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
const props = defineProps<{ template: Template; workspaceId?: string; canRead: boolean }>()
const session = useSession(),
  owner = session.me?.user.id
const { readPPTXFile } = useImport()
const host = ref<HTMLElement>(),
  view = shallowRef<PptistDocument>()
const coverStyle = computed(() =>
  view.value ? { aspectRatio: `${view.value.width} / ${view.value.height}` } : undefined
)
const loading = ref(false),
  message = ref('等待预览')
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
function fail(text = '封面暂不可用，请查看版本') {
  clear()
  message.value = text
}
async function load() {
  clear()
  const current = generation
  const valid = () =>
    active && current === generation && owner === session.me?.user.id && props.canRead
  if (!valid()) {
    message.value = '无权读取封面'
    return
  }
  loading.value = true
  const release = await acquireCoverSlot()
  try {
    // 排队期间卡片可能已经离开列表，或换了模板和范围。
    if (!valid()) return
    const published = props.template.publishedVersionId
    const draft = published ? null : await readTemplateVersion(props.template, props.workspaceId)
    if (!valid()) return
    const versionId = published ?? (draft?.parserSnapshot ? draft.id : null)
    try {
      if (!versionId) throw new Error('版本尚未解析')
      const bundle = await readTemplatePreviewBundle(versionId, props.workspaceId)
      if (!valid()) return
      const sample = bundle.samples.find((item) => item.kind === 'original')
      if (!sample) throw new Error('暂无封面')
      await loadDocumentFonts(
        sample.model,
        valid,
        (releaseFont) => {
          if (valid()) releases.push(releaseFont)
          else releaseFont()
        },
        props.workspaceId
      )
      if (valid()) view.value = templatePreviewView(sample.model)
    } catch (failure) {
      // 草稿版本要解析完成后才有预览样本：此前退回读取原件本身，封面不以解析或发布为前提。
      if (!draft || !valid()) throw failure
      const document = await readPPTXFile(await readTemplateFile(draft, props.workspaceId, valid))
      if (valid()) view.value = document
    }
  } catch (failure) {
    if (valid())
      fail(
        failure instanceof ApiError && [401, 403].includes(failure.status)
          ? '无权读取封面'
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
<style scoped>
.template-cover {
  width: 100%;
  aspect-ratio: 16 / 9;
  overflow: hidden;
  border-bottom: 1px solid #dbe3f1;
  background: #eef2fb;
}
.cover-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  height: 100%;
  padding: 20px;
  color: #52647d;
  font-size: 14px;
  text-align: center;
}
.cover-state > .app-icon {
  width: 32px;
  height: 32px;
  color: #3157d5;
}
</style>
