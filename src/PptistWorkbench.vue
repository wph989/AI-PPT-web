<template>
  <div
    ref="host"
    class="cloud-pptist"
    :inert="(disabled && !screening) || undefined"
    @contextmenu.capture="contextMenu"
    @contextmenu.prevent
  >
    <Screen v-if="screening && ready" />
    <Editor
      v-else-if="ready && (local ? slidesStore.slides.length : document.slides.length)"
      :toolbar-target="toolbarTarget"
      :ribbon-target="ribbonTarget"
      :disabled="disabled"
    />
    <div v-else-if="ready" class="empty-canvas-stage">
      <div class="empty-canvas-card">
        <strong>当前文稿尚无幻灯片页面</strong>
        <p>在右侧和 AI 创作助手聊聊你的想法，确认创作方案后即可生成页面。</p>
      </div>
    </div>
    <div ref="overlays" class="pptist-overlays"></div>
  </div>
</template>
<script setup lang="ts">
// 对象动画仅用于编辑时预览和放映，样式随工作台加载。
import 'animate.css'
import { inject, onMounted, onBeforeUnmount, ref, toRaw, watch, provide } from 'vue'
import { storeToRefs } from 'pinia'
import { useMainStore, useScreenStore, useSnapshotStore, useSlidesStore } from '@/store'
import useImport from '@/hooks/useImport'
import { usePptistDirectives } from '@/directive'
import type { PptistDocument } from './modules/editor/pptist-adapter'
import { clearPptistStorage } from './utils/database'
import { canvasActiveKey, cloudEditorKey, cloudOverlayKey } from './modules/editor/pptist-context'
import Editor from './views/Editor/index.vue'
import Screen from './views/Screen/index.vue'
const props = defineProps<{ document: PptistDocument; disabled?: boolean; local?: boolean; toolbarTarget?: string; ribbonTarget?: string; initialSlideId?: string }>()
const emit = defineEmits<{ ready: []; dirty: []; changed: []; save: []; unsupported: [message: string] }>()
usePptistDirectives()
provide(cloudEditorKey, !props.local)
const host = ref<HTMLElement>()
const overlays = ref<HTMLElement>()
// 原生dialog会使body其余区域inert；PPTist弹层必须放在同一对话框内才能交互。
provide(cloudOverlayKey, () => overlays.value ?? host.value ?? document.body)
const slidesStore = useSlidesStore()
const snapshotStore = useSnapshotStore()
const mainStore = useMainStore()
const { importPPTXFile } = useImport()
const { screening } = storeToRefs(useScreenStore())
const ready = ref(false)
watch(
  () => props.disabled,
  (disabled) => {
    mainStore.setDisableHotkeysState(!!disabled)
    if (disabled) {
      mainStore.setEditorareaFocus(false)
      mainStore.setThumbnailsFocus(false)
    }
  }
)
let pointerDown = false,
  active = true,
  dirty = false,
  timer: ReturnType<typeof setTimeout> | undefined
function cloneDocumentValue<T>(value: T): T {
  const raw = toRaw(value)
  try {
    return structuredClone(raw)
  } catch {
    return JSON.parse(JSON.stringify(raw)) as T
  }
}

// 在子组件挂载前建立完整页面/主题/尺寸，避免PPTist将空store作为首次正文或初始化演示数据。
slidesStore.setViewportSize(props.document.width)
slidesStore.setViewportRatio(props.document.height / props.document.width)
slidesStore.setTheme(cloneDocumentValue(props.document.theme))
slidesStore.setSlides(cloneDocumentValue(props.document.slides))
// 后台采用或受控撤销刷新画面时保留正在查看的页面，避免每次操作跳回第一页。
slidesStore.updateSlideIndex(Math.max(0, props.document.slides.findIndex(slide => slide.id === props.initialSlideId)))
function capture(): PptistDocument {
  return JSON.parse(
    JSON.stringify({
      width: slidesStore.viewportSize,
      height: slidesStore.viewportSize * slidesStore.viewportRatio,
      theme: slidesStore.theme,
      slides: slidesStore.slides,
    })
  )
}
function notify() {
  clearTimeout(timer)
  if (!dirty || pointerDown || !ready.value) return
  dirty = false
  emit('changed')
}
watch(
  () => [
    slidesStore.slides,
    slidesStore.theme,
    slidesStore.viewportSize,
    slidesStore.viewportRatio,
  ],
  () => {
    dirty = true
    // 立即通知未保存状态，撤销入口不能在防抖落盘前误用上一笔云端操作。
    if (ready.value) emit('dirty')
    clearTimeout(timer)
    timer = setTimeout(notify, 600)
  },
  { deep: true }
)
function down() {
  pointerDown = true
}
function up() {
  pointerDown = false
  if (dirty) {
    clearTimeout(timer)
    timer = setTimeout(notify, 300)
  }
}
// 画布内只使用PPTist自己的菜单，浏览器菜单在工作台根节点统一屏蔽；业务页面保留浏览器菜单。
function contextMenu(event: MouseEvent) {
  // 单元格菜单已具备稳定身份和受控保存；仅开放这个原生范围，避免其他菜单绕过业务入口。
  const target = event.target instanceof Element ? event.target : null
  if (props.local || (screening.value && target?.closest('.pptist-screen'))) return
  if (!props.disabled && target?.closest('.editable-table [data-cell-index]') && !target.closest('.editable-element-table.lock')) return
  event.preventDefault()
  event.stopPropagation()
}
const canvasActive = inject(canvasActiveKey, null)
function keys(event: KeyboardEvent) {
  if (canvasActive?.value === false) return
  if ((event.ctrlKey || event.metaKey) && ['s', 'p'].includes(event.key.toLowerCase())) {
    // 云端保存与正式导出须经过确切版本，不能让上游快捷键打开活动store的本地导出。
    event.preventDefault()
    event.stopImmediatePropagation()
    if (event.key.toLowerCase() === 's') {
      const focused = document.activeElement as HTMLElement | null
      focused?.blur()
      emit('save')
    }
  }
}
onMounted(async () => {
  // 原生撤销只在本次打开中有效，不能读出上次账号/文稿留下的PPTist动作栈。
  if (!active) return
  try {
    await clearPptistStorage()
    if (!active) return
    await snapshotStore.initSnapshotDatabase()
  } catch {
    if (active) emit('unsupported', '编辑器本地存储不可用，撤销历史已降级为当前会话状态。')
    if (!props.local) return
  }
  if (!active) return
  ready.value = true
  emit('ready')
  mainStore.setDisableHotkeysState(!!props.disabled)
  window.addEventListener('keydown', keys, true)
  window.addEventListener('mousedown', down, true)
  window.addEventListener('mouseup', up, true)
})
onBeforeUnmount(() => {
  active = false
  // 退出时移除完整快照和笔迹；即使清理失败，下次打开也必须再次清理后才显示编辑器。
  void clearPptistStorage().catch(() => undefined)
  clearTimeout(timer)
  mainStore.setDisableHotkeysState(true)
  mainStore.setActiveElementIdList([])
  slidesStore.setSlides([])
  screening.value = false
  window.removeEventListener('keydown', keys, true)
  window.removeEventListener('mousedown', down, true)
  window.removeEventListener('mouseup', up, true)
})
// 外部修改后的PPTX仍由PPTist原生解析并写入当前画布，业务层只负责随后保存差异。
defineExpose({
  capture,
  locate(pageId: string, objectIds: string[]) {
    const index = slidesStore.slides.findIndex(slide => slide.id === pageId)
    if (index < 0) return false
    slidesStore.updateSlideIndex(index)
    mainStore.setActiveElementIdList(objectIds)
    // 延迟定位只更新页码和选区，保留用户已经转入的输入框焦点。
    if (!document.activeElement?.matches('input, textarea, select, [contenteditable="true"]')) {
      host.value?.querySelector<HTMLElement>('.canvas')?.focus()
    }
    return true
  },
  importPptx(file: File) {
    return importPPTXFile(file, { cover: true })
  },
})
</script>
<style scoped>
.cloud-pptist {
  height: 100%;
  min-height: 0;
}
.empty-canvas-stage {
  height: 100%;
  display: grid;
  place-items: center;
  padding: 32px;
  background: var(--editor-stage);
}
.empty-canvas-card {
  max-width: 420px;
  padding: 28px 32px;
  border-radius: 16px;
  border: 1px dashed var(--border);
  background: var(--card);
  text-align: center;
  color: var(--muted-foreground);
  font-size: 13px;
  line-height: 1.65;
}
.empty-canvas-card strong {
  display: block;
  margin-bottom: 6px;
  color: var(--foreground);
  font-size: 15px;
  font-weight: 600;
}
/* 产品层接管入口及保存状态，PPTist仍负责全部画布、工具栏、缩略图和撤销交互。 */
.cloud-pptist :deep([aria-disabled='true']) {
  opacity: 0.45;
  cursor: not-allowed;
}
</style>
