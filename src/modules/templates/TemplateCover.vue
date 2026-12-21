<template>
  <div
    ref="host"
    :class="
      framed
        ? 'w-full aspect-[16/9] overflow-hidden bg-white'
        : 'w-full aspect-[16/9] overflow-hidden border-b border-border bg-secondary'
    "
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
      :class="[
        'relative flex h-full w-full flex-col justify-between overflow-hidden p-4 select-none',
        fallbackPalette.canvas,
      ]"
    >
      <div
        :class="[
          'pointer-events-none absolute -top-10 -right-10 size-32 rounded-full blur-2xl',
          fallbackPalette.orb,
        ]"
        aria-hidden="true"
      />
      <!-- Top Master Header Bar -->
      <div class="relative z-10 flex items-center justify-between gap-2">
        <span
          :class="[
            'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-wide',
            fallbackPalette.pill,
          ]"
        >
          {{ template.catalogMetadata?.purpose || '16:9 MASTER' }}
        </span>
        <span :class="['font-mono text-[9.5px] opacity-75', fallbackPalette.muted]">
          {{ loading ? translate('templates.detail.loadingCover') : message }}
        </span>
      </div>

      <!-- Center Miniature Slide Wireframe -->
      <div class="relative z-10 my-auto space-y-2 pt-1" aria-hidden="true">
        <div :class="['text-[13px] font-bold tracking-tight line-clamp-1', fallbackPalette.title]">
          {{ template.name }}
        </div>
        <div class="grid grid-cols-3 gap-2 pt-0.5">
          <div :class="['col-span-2 rounded-lg border p-2 space-y-1.5', fallbackPalette.card]">
            <div :class="['h-1.5 w-16 rounded-full', fallbackPalette.accentBar]" />
            <div :class="['h-1.5 w-24 rounded-full opacity-45', fallbackPalette.lineBar]" />
            <div class="flex items-end gap-1 pt-1">
              <span :class="['h-3 w-2 rounded-xs opacity-55', fallbackPalette.accentBar]" />
              <span :class="['h-4.5 w-2 rounded-xs opacity-75', fallbackPalette.accentBar]" />
              <span :class="['h-6 w-2 rounded-xs', fallbackPalette.accentBar]" />
              <span :class="['h-5 w-2 rounded-xs opacity-85', fallbackPalette.accentBar]" />
            </div>
          </div>
          <div
            :class="['rounded-lg border p-2 flex flex-col justify-between', fallbackPalette.card]"
          >
            <LayoutTemplate :class="['size-3.5', fallbackPalette.icon]" aria-hidden="true" />
            <div class="space-y-1">
              <div :class="['h-1.5 w-full rounded-full opacity-55', fallbackPalette.lineBar]" />
              <div :class="['h-1.5 w-2/3 rounded-full opacity-35', fallbackPalette.lineBar]" />
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
import { translate } from './messages'

import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { Template } from '@aippt/protocol/types'
import { readPPTXFile } from '@/hooks/useImport'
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
  framed?: boolean
}>()
const session = useSession(),
  owner = session.me?.user.id
const host = ref<HTMLElement>(),
  view = shallowRef<PptistDocument>()
const coverStyle = computed(() =>
  view.value ? { aspectRatio: `${view.value.width} / ${view.value.height}` } : undefined
)
const fallbackPalette = computed(() => {
  const hint = `${props.template.name} ${props.template.catalogMetadata?.style ?? ''}`
  if (/黑|暗|dark|曜石/i.test(hint)) {
    return {
      canvas: 'bg-gradient-to-br from-slate-950 via-slate-900 to-cyan-950',
      orb: 'bg-teal-400/25',
      pill: 'bg-teal-400/18 text-teal-200 border border-teal-400/30',
      title: 'text-slate-50',
      muted: 'text-slate-400',
      card: 'border-white/10 bg-white/6',
      accentBar: 'bg-teal-400',
      lineBar: 'bg-slate-300',
      icon: 'text-teal-300',
    }
  }
  if (/蓝|晴空|sky|路演/i.test(hint)) {
    return {
      canvas:
        'bg-gradient-to-br from-sky-50 via-white to-cyan-50/90 dark:from-slate-900 dark:via-sky-950/60 dark:to-slate-900',
      orb: 'bg-sky-400/25',
      pill: 'bg-sky-600/12 text-sky-700 border border-sky-600/20 dark:text-sky-300',
      title: 'text-slate-900 dark:text-slate-50',
      muted: 'text-slate-500 dark:text-slate-400',
      card: 'border-sky-200/80 bg-white/85 dark:border-sky-500/20 dark:bg-slate-900/75',
      accentBar: 'bg-sky-600 dark:bg-sky-400',
      lineBar: 'bg-slate-400',
      icon: 'text-sky-600 dark:text-sky-300',
    }
  }
  return {
    canvas:
      'bg-gradient-to-br from-teal-50/90 via-white to-emerald-50/75 dark:from-slate-900 dark:via-teal-950/60 dark:to-slate-900',
    orb: 'bg-teal-400/25',
    pill: 'bg-teal-700/12 text-teal-800 border border-teal-700/20 dark:text-teal-300',
    title: 'text-slate-900 dark:text-slate-50',
    muted: 'text-slate-500 dark:text-slate-400',
    card: 'border-teal-200/80 bg-white/85 dark:border-teal-500/20 dark:bg-slate-900/75',
    accentBar: 'bg-teal-600 dark:bg-teal-400',
    lineBar: 'bg-slate-400',
    icon: 'text-teal-700 dark:text-teal-300',
  }
})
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
