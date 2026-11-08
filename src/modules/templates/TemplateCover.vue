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
      @failed="fail"
    />
    <div v-else class="cover-state">
      <svg
        aria-hidden="true"
        width="32"
        height="32"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <path d="M7 9h10M7 13h10M7 17h6" />
      </svg>
      <span>{{ loading ? '正在读取封面…' : message }}</span>
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { Template, TemplatePreviewBundle } from '@aippt/protocol/types'
import { api } from '../shared/api'
import { useSession } from '../identity/session'
import { loadDocumentFonts } from '../editor/font-resources'
import type { PptistDocument } from '../editor/pptist-adapter'
import ProposalPreviewSlide from '../authoring/ProposalPreviewSlide.vue'
import { templatePreviewView } from './template-preview-view'
import useImport from '@/hooks/useImport'
import { readTemplateFile, readTemplateVersion } from './template-content'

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
function fail() {
  clear()
  loading.value = false
  message.value = '封面暂不可用，请查看版本'
}
async function load() {
  clear()
  const current = generation,
    version = props.template.publishedVersionId
  const valid = () =>
    active && current === generation && owner === session.me?.user.id && props.canRead
  if (!valid()) {
    message.value = '无权读取封面'
    return
  }
  if (!version) {
    loading.value = true
    try {
      const draft = await readTemplateVersion(props.template, props.workspaceId)
      if (!valid()) return
      const file = await readTemplateFile(draft, props.workspaceId, valid)
      const document = await readPPTXFile(file)
      if (valid()) view.value = document
    } catch {
      if (valid()) fail()
    } finally {
      if (active && current === generation) loading.value = false
    }
    return
  }
  loading.value = true
  try {
    const { data } = await api.request<TemplatePreviewBundle>(
      `/template-versions/${version}/preview`,
      {
        schema: 'TemplatePreviewBundle',
        workspaceId: props.workspaceId,
      }
    )
    if (!valid()) return
    if (data.templateVersionId !== version) throw new Error('模板版本不一致')
    const sample = data.samples.find((item) => item.kind === 'original')
    if (!sample) throw new Error('暂无封面')
    await loadDocumentFonts(
      sample.model,
      valid,
      (release) => {
        if (valid()) releases.push(release)
        else release()
      },
      props.workspaceId
    )
    if (valid()) view.value = templatePreviewView(sample.model)
  } catch {
    if (valid()) fail()
  } finally {
    // 旧请求结束时不能清掉新请求的加载状态，否则切换范围后会短暂显示错误占位。
    if (active && current === generation) loading.value = false
  }
}
onMounted(() => {
  // 可增长目录只为进入视口的卡片读取真实模板，避免一次下载整页的私有字体和样本。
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
  () => [
    props.template.publishedVersionId,
    props.template.revision,
    props.workspaceId,
    props.canRead,
    session.me?.user.id,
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
  background: #eef2fb;
  border-bottom: 1px solid #dbe3f1;
}
.cover-state {
  height: 100%;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: 10px;
  padding: 20px;
  color: #52647d;
  font-size: 14px;
  text-align: center;
}
.cover-state > svg {
  color: #3157d5;
}
</style>
