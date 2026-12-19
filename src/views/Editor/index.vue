<template>
  <div class="pptist-editor" :class="{ 'office-layout': toolbarTarget }">
    <div class="layout-content">
      <aside class="layout-content-left">
        <nav v-if="toolbarTarget" class="page-navigation-tabs" aria-label="页面导航视图">
          <button :aria-pressed="navigation === 'slides'" @click="navigation = 'slides'">幻灯片</button>
          <button :aria-pressed="navigation === 'outline'" @click="navigation = 'outline'">大纲</button>
        </nav>
        <Thumbnails v-show="navigation === 'slides'" class="thumbnail-pane" />
        <ol v-if="toolbarTarget && navigation === 'outline'" class="page-outline">
          <li v-for="(slide, index) in slides" :key="slide.id">
            <button :aria-current="slideIndex === index ? 'page' : undefined" @click="slidesStore.updateSlideIndex(index)">
              <small>第 {{ index + 1 }} 页</small>
              {{ slide.elements.map(element => element.type === 'text' ? htmlToText(element.content) : element.type === 'shape' && element.text ? htmlToText(element.text.content) : '').filter(Boolean).join(' / ') || '此页暂无文字' }}
            </button>
          </li>
        </ol>
      </aside>
      <div class="layout-content-center">
        <Teleport :to="ribbonTarget || 'body'" :disabled="!ribbonTarget" defer>
          <CanvasTool class="center-top" :inert="disabled || undefined" :disabled="disabled" :zoom-target="ribbonTarget ? '#editor-zoom-tools' : undefined" />
        </Teleport>
        <Canvas class="center-body" :style="{ height: `calc(100% - ${remarkHeight + (ribbonTarget ? 0 : 40)}px)` }" />
        <Remark
          :id="ribbonTarget ? 'editor-remarks' : undefined"
          class="center-bottom" 
          v-model:height="remarkHeight" 
          :style="{ height: `${remarkHeight}px` }"
        />
      </div>
      <Teleport :to="toolbarTarget || 'body'" :disabled="!toolbarTarget" defer>
        <Toolbar class="layout-content-right" :class="{ 'office-properties': toolbarTarget }" :inert="disabled || undefined" />
      </Teleport>
    </div>
  </div>

  <Teleport v-if="ribbonTarget" to="#editor-note-tools" defer>
    <button type="button" class="remark-toggle" :aria-expanded="remarkHeight > 40" aria-controls="editor-remarks" @click="toggleRemark()">
      {{ remarkHeight > 40 ? '收起备注' : '展开备注' }}
    </button>
  </Teleport>
  <SelectPanel v-if="showSelectPanel" />
  <SearchPanel v-if="showSearchPanel" />
  <NotesPanel v-if="showNotesPanel" />
  <SymbolPanel v-if="showSymbolPanel" />
  <ChartDataEditorDialog />
  <LatexEditorDialog />
</template>

<script lang="ts" setup>
import { ref } from 'vue'
import { storeToRefs } from 'pinia'
import { useMainStore, useSlidesStore } from '@/store'
import { htmlToText } from '@/utils/common'
import useGlobalHotkey from '@/hooks/useGlobalHotkey'
import usePasteEvent from '@/hooks/usePasteEvent'

// 创作、模板和图片检索共用业务工作区，避免编辑器再维护一套演示服务入口。
import Canvas from './Canvas/index.vue'
import CanvasTool from './CanvasTool/index.vue'
import Thumbnails from './Thumbnails/index.vue'
import Toolbar from './Toolbar/index.vue'
import Remark from './Remark/index.vue'
import ChartDataEditorDialog from './ChartDataEditorDialog.vue'
import LatexEditorDialog from './LatexEditorDialog.vue'
import SelectPanel from './SelectPanel.vue'
import SearchPanel from './SearchPanel.vue'
import NotesPanel from './NotesPanel.vue'
import SymbolPanel from './SymbolPanel.vue'

defineProps<{ toolbarTarget?: string; ribbonTarget?: string; disabled?: boolean }>()
const navigation = ref('slides')
const slidesStore = useSlidesStore()
const { slides, slideIndex } = storeToRefs(slidesStore)

const mainStore = useMainStore()
const {
  showSelectPanel,
  showSearchPanel,
  showNotesPanel,
  showSymbolPanel,
} = storeToRefs(mainStore)

const remarkHeight = ref(40)
const expandedRemarkHeight = ref(160)
// 收起只改变可见高度，备注编辑器及内容保持挂载，重新展开沿用用户调整值。
function toggleRemark() {
  if (remarkHeight.value > 40) {
    expandedRemarkHeight.value = remarkHeight.value
    remarkHeight.value = 40
  }
  else remarkHeight.value = expandedRemarkHeight.value
}

useGlobalHotkey()
usePasteEvent()
</script>

<style lang="scss" scoped>
.remark-toggle {
  border: 0;
  border-radius: 6px;
  padding: 3px 8px;
  background: transparent;
  color: var(--text-secondary);
  font-size: 15px;
  cursor: pointer;
  &:hover { background: var(--surface-secondary); }
  &:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
}
.pptist-editor {
  height: 100%;
}
.layout-content {
  height: 100%;
  display: flex;
}
.layout-content-left {
  width: 160px;
  height: 100%;
  flex-shrink: 0;
}
.layout-content-center {
  width: calc(100% - 160px - 260px);

  .center-top {
    height: 40px;
  }
}
.layout-content-right {
  width: 260px;
  height: 100%;
}
.office-layout .layout-content-left {
  width: 192px;
  display: flex;
  flex-direction: column;
  background: var(--surface-panel, var(--card));
  border-right: 1px solid var(--border);
}
.thumbnail-pane { height: 100%; }
.office-layout .thumbnail-pane { flex: 1; min-height: 0; height: auto; }
.page-navigation-tabs {
  display: flex;
  gap: 4px;
  padding: 5px;
  height: 40px;
  flex-shrink: 0;
  border-bottom: 1px solid var(--border);
  background: var(--surface-panel, var(--card));
}
.page-navigation-tabs button {
  flex: 1;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--text-secondary);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
}
.page-navigation-tabs button:hover {
  color: var(--foreground);
  background: var(--accent);
}
.page-navigation-tabs button[aria-pressed='true'] {
  color: var(--status-brand-fg);
  background: var(--status-brand-bg);
  font-weight: 600;
}
.page-outline { list-style: none; padding: 10px; overflow: auto; margin: 0; }
.page-outline button {
  width: 100%;
  padding: 9px 11px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--card);
  color: var(--foreground);
  font-size: 12px;
  line-height: 1.5;
  text-align: left;
  margin-bottom: 8px;
  cursor: pointer;
  overflow-wrap: anywhere;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
.page-outline button[aria-current='page'] {
  border-color: var(--status-brand-border);
  box-shadow: 0 0 0 2px var(--status-brand-bg);
}
.page-outline small { display: block; margin-bottom: 4px; color: var(--muted-foreground); }
.office-layout .layout-content-center {
  flex: 1;
  min-width: 0;
}
.office-layout :deep(.canvas), .office-layout :deep(.remark) {
  background-color: var(--editor-stage);
}
.office-layout :deep(.remark) {
  background-color: var(--card);
  border-top-color: var(--border);
}
/* 属性面板迁入产品右侧标签页，不能再常驻一列挤占画布。 */
.office-properties {
  width: 100%;
}
</style>
