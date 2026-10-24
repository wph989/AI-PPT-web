<template>
  <div class="pptist-editor" :class="{ 'office-layout': toolbarTarget }">
    <EditorHeader class="layout-header" />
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

  <SelectPanel v-if="showSelectPanel" />
  <SearchPanel v-if="showSearchPanel" />
  <NotesPanel v-if="showNotesPanel" />
  <MarkupPanel v-if="showMarkupPanel" />
  <SymbolPanel v-if="showSymbolPanel" />
  <ImageLibPanel v-if="showImageLibPanel" />
  <ChartDataEditorDialog />
  <LatexEditorDialog />

  <Modal
    :visible="!!dialogForExport" 
    :width="680"
    @closed="closeExportDialog()"
  >
    <ExportDialog />
  </Modal>

  <Modal
    :visible="!!showAIPPTDialog" 
    :width="720"
    :closeOnClickMask="false"
    :closeOnEsc="false"
    closeButton
    :wrapStyle="{ opacity: showAIPPTDialog === 'running' ? 0 : 1 }"
    @closed="closeAIPPTDialog()"
  >
    <AIPPTDialog />
  </Modal>
</template>

<script lang="ts" setup>
import { ref } from 'vue'
import { storeToRefs } from 'pinia'
import { useMainStore, useSlidesStore } from '@/store'
import { htmlToText } from '@/utils/common'
import useGlobalHotkey from '@/hooks/useGlobalHotkey'
import usePasteEvent from '@/hooks/usePasteEvent'

import EditorHeader from './EditorHeader/index.vue'
import Canvas from './Canvas/index.vue'
import CanvasTool from './CanvasTool/index.vue'
import Thumbnails from './Thumbnails/index.vue'
import Toolbar from './Toolbar/index.vue'
import Remark from './Remark/index.vue'
import ChartDataEditorDialog from './ChartDataEditorDialog.vue'
import LatexEditorDialog from './LatexEditorDialog.vue'
import ExportDialog from './ExportDialog/index.vue'
import SelectPanel from './SelectPanel.vue'
import SearchPanel from './SearchPanel.vue'
import NotesPanel from './NotesPanel.vue'
import SymbolPanel from './SymbolPanel.vue'
import MarkupPanel from './MarkupPanel.vue'
import ImageLibPanel from './ImageLibPanel.vue'
import AIPPTDialog from './AIPPTDialog.vue'
import Modal from '@/components/Modal.vue'

const props = defineProps<{ toolbarTarget?: string; ribbonTarget?: string; disabled?: boolean }>()
const navigation = ref('slides')
const slidesStore = useSlidesStore()
const { slides, slideIndex } = storeToRefs(slidesStore)

const mainStore = useMainStore()
const {
  dialogForExport,
  showSelectPanel,
  showSearchPanel,
  showNotesPanel,
  showSymbolPanel,
  showMarkupPanel,
  showImageLibPanel,
  showAIPPTDialog,
} = storeToRefs(mainStore)

const closeExportDialog = () => mainStore.setDialogForExport('')
const closeAIPPTDialog = () => mainStore.setAIPPTDialogState(false)

const remarkHeight = ref(props.ribbonTarget ? 80 : 40)

useGlobalHotkey()
usePasteEvent()
</script>

<style lang="scss" scoped>
.pptist-editor {
  height: 100%;
}
.layout-header {
  height: 40px;
}
.layout-content {
  height: calc(100% - 40px);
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
  width: 178px;
  display: flex;
  flex-direction: column;
  background: #fff;
}
.thumbnail-pane { height: 100%; }
.office-layout .thumbnail-pane { flex: 1; min-height: 0; height: auto; }
.page-navigation-tabs { display: flex; height: 44px; flex-shrink: 0; border-bottom: 1px solid $borderColor; }
.page-navigation-tabs button { flex: 1; border: 0; border-radius: 0; background: #fff; color: #52647d; cursor: pointer; }
.page-navigation-tabs button[aria-pressed='true'] { color: #3157d5; box-shadow: inset 0 -2px #3157d5; }
.page-outline { list-style: none; padding: 12px; overflow: auto; }
.page-outline button { width: 100%; padding: 12px; border: 1px solid $borderColor; border-radius: 6px; background: #fff; text-align: left; margin-bottom: 10px; overflow-wrap: anywhere; }
.page-outline button[aria-current='page'] { border-color: #3157d5; }
.page-outline small { display: block; margin-bottom: 8px; color: #64748b; }
.office-layout .layout-content-center {
  flex: 1;
  min-width: 0;
}
.office-layout :deep(.canvas), .office-layout :deep(.remark) {
  background-color: #edf0f6;
}
/* 属性面板迁入产品右侧标签页，不能再常驻一列挤占画布。 */
.office-properties {
  width: 100%;
}
</style>
