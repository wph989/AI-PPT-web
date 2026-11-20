<template>
  <div class="canvas-tool">
    <div class="left-handler">
      <button type="button" class="handler-item" :disabled="!canUndo" :class="{ 'disable': !canUndo }" v-tooltip="'撤销（Ctrl + Z）'" @click="undo()">
        <i-icon-park-outline:back />
      </button>
      <button type="button" class="handler-item" :disabled="!canRedo" :class="{ 'disable': !canRedo }" v-tooltip="'重做（Ctrl + Y）'" @click="redo()">
        <i-icon-park-outline:next />
      </button>
      <div class="more" :inert="cloudEditor || undefined" :aria-disabled="cloudEditor" title="批注和辅助面板暂未开放云端保存">
        <Divider type="vertical" style="height: 20px;" />
        <Popover class="more-icon" trigger="click" v-model:value="moreVisible" :offset="10">
          <template #content>
            <PopoverMenuItem class="popover-menu-item" center @click="toggleNotesPanel(); moreVisible = false"><i-icon-park-outline:comment class="icon" />批注面板</PopoverMenuItem>
            <PopoverMenuItem class="popover-menu-item" center @click="toggleSelectPanel(); moreVisible = false"><i-icon-park-outline:move-one class="icon" />选择窗格</PopoverMenuItem>
            <PopoverMenuItem class="popover-menu-item" center @click="toggleSraechPanel(); moreVisible = false"><i-icon-park-outline:search class="icon" />查找替换</PopoverMenuItem>
          </template>
          <button type="button" class="handler-item" aria-label="更多画布工具">
            <i-icon-park-outline:more />
          </button>
        </Popover>
        <button type="button" class="handler-item" :class="{ 'active': showNotesPanel }" v-tooltip="'批注面板'" @click="toggleNotesPanel()">
          <i-icon-park-outline:comment />
        </button>
        <button type="button" class="handler-item" :class="{ 'active': showSelectPanel }" v-tooltip="'选择窗格'" @click="toggleSelectPanel()">
          <i-icon-park-outline:move-one />
        </button>
        <button type="button" class="handler-item" :class="{ 'active': showSearchPanel }" v-tooltip="'查找/替换（Ctrl + F）'" @click="toggleSraechPanel()">
          <i-icon-park-outline:search />
        </button>
      </div>
    </div>

    <div class="add-element-handler">
      <div class="insert-handler-item group-btn" :class="{ 'active': creatingElement?.type === 'text' }" v-tooltip="'插入文字'">
        <div class="group-btn-main" role="button" tabindex="0" aria-label="插入文本框" @keydown.enter.prevent="drawText()" @keydown.space.prevent="drawText()" @click="drawText()"><i-icon-park-outline:font-size class="icon" /> <span class="text">文本框</span></div>
        
        <Popover trigger="click" v-model:value="textTypeSelectVisible" style="height: 100%;" :offset="10">
          <template #content>
            <PopoverMenuItem center @click="() => { drawText(); textTypeSelectVisible = false }"><i-icon-park-outline:text-rotation-none class="icon" /> 横向文本框</PopoverMenuItem>
            <PopoverMenuItem center @click="() => { drawText(true); textTypeSelectVisible = false }"><i-icon-park-outline:text-rotation-down class="icon" /> 竖向文本框</PopoverMenuItem>
          </template>
          <span class="arrow"><i-icon-park-outline:down /></span>
        </Popover>
      </div>
      <div class="insert-handler-item group-btn" :class="{ 'active': creatingCustomShape || creatingElement?.type === 'shape' }" v-tooltip="'插入形状'">
        <Popover trigger="manual" style="height: 100%;" v-model:value="shapePoolVisible" :offset="10">
          <template #content>
            <ShapePool @select="shape => drawShape(shape)" @close="closeShapePool" />
          </template>
          <button ref="shapeTrigger" type="button" class="group-btn-main" aria-label="插入形状" :aria-expanded="shapePoolVisible" @click="shapePoolVisible = !shapePoolVisible" @keydown.esc.stop.prevent="closeShapePool"><i-icon-park-outline:graphic-design class="icon" /> <span class="text">形状</span></button>
        </Popover>
        
        <Popover trigger="manual" v-model:value="shapeMenuVisible" style="height: 100%;" :offset="10">
          <template #content>
            <div class="shape-actions" role="group" aria-label="形状工具" @keydown.esc.stop.prevent="closeShapeMenu">
              <button type="button" @click="shapeMenuVisible = false; shapePoolVisible = true"><i-icon-park-outline:graphic-design class="icon" />预设形状</button>
              <button type="button" @click="() => { svgPathEditorVisible = true; shapeMenuVisible = false }"><i-icon-park-outline:connection class="icon" />路径绘制</button>
              <button type="button" @click="() => { drawCustomShape(); shapeMenuVisible = false }"><i-icon-park-outline:writing-fluently class="icon" />自由绘制</button>
            </div>
          </template>
          <button ref="shapeMoreTrigger" type="button" class="arrow" aria-label="更多形状工具" :aria-expanded="shapeMenuVisible" @click="shapeMenuVisible = !shapeMenuVisible" @keydown.esc.stop.prevent="closeShapeMenu"><i-icon-park-outline:down /></button>
        </Popover>
      </div>
      <div class="insert-handler-item group-btn" v-tooltip="'插入图片'" :inert="cloudEditor || undefined" :aria-disabled="cloudEditor" title="请在会话的配图面板选择图片并插入页面">
        <FileInput style="height: 100%;" @change="files => insertImageElement(files)">
          <div class="group-btn-main"><i-icon-park-outline:picture class="icon" /> <span class="text">图片</span></div>
        </FileInput>
        
        <Popover trigger="click" v-model:value="imageMenuVisible" style="height: 100%;" :offset="10">
          <template #content>
            <FileInput @change="files => { insertImageElement(files); imageMenuVisible = false }">
              <PopoverMenuItem center><i-icon-park-outline:upload class="icon" /> 上传图片</PopoverMenuItem>
            </FileInput>
            <PopoverMenuItem center @click="openImageLibPanel(); imageMenuVisible = false"><i-icon-park-outline:picture class="icon" /> 在线图库</PopoverMenuItem>
          </template>
          <span class="arrow"><i-icon-park-outline:down /></span>
        </Popover>
      </div>
      <Popover trigger="manual" v-model:value="linePoolVisible" :offset="10">
        <template #content>
          <LinePool ref="linePool" @select="line => drawLine(line)" @close="closeLinePool" />
        </template>
        <button ref="lineTrigger" type="button" class="insert-handler-item" :class="{ 'active': creatingElement?.type === 'line' }" aria-label="插入线条" :aria-expanded="linePoolVisible" @click="linePoolVisible = !linePoolVisible" @keydown.esc.stop.prevent="closeLinePool" v-tooltip="'插入线条'">
          <i-icon-park-outline:connection class="icon" /> <span class="text">线条</span>
        </button>
      </Popover>
      <Popover trigger="click" v-model:value="chartPoolVisible" :offset="10" :focus-content="true">
        <template #content>
          <ChartPool @select="chart => { createChartElement(chart); chartPoolVisible = false }" />
        </template>
        <button type="button" class="insert-handler-item" aria-label="插入图表" :aria-expanded="chartPoolVisible" v-tooltip="'插入图表'">
          <i-icon-park-outline:chart-proportion class="icon" /> <span class="text">图表</span>
        </button>
      </Popover>
      <Popover trigger="manual" v-model:value="tableGeneratorVisible" :offset="10">
        <template #content>
          <TableGenerator
            ref="tableGenerator"
            @close="closeTableGenerator"
            @insert="({ row, col }) => { createTableElement(row, col); tableGeneratorVisible = false; focusDrawingCanvas() }"
          />
        </template>
        <button ref="tableTrigger" type="button" class="insert-handler-item" aria-label="插入表格" :aria-expanded="tableGeneratorVisible" @click="tableGeneratorVisible = !tableGeneratorVisible" @keydown.esc.stop.prevent="closeTableGenerator" v-tooltip="'插入表格'">
          <i-icon-park-outline:insert-table class="icon" /> <span class="text">表格</span>
        </button>
      </Popover>
      <div class="insert-handler-item" v-tooltip="'插入公式'" @click="latexEditorVisible = true" :inert="cloudEditor || undefined" :aria-disabled="cloudEditor" title="公式暂未开放云端保存">
        <i-icon-park-outline:formula class="icon" /> <span class="text">公式</span>
      </div>
      <Popover trigger="click" v-model:value="mediaInputVisible" :offset="10" :inert="cloudEditor || undefined" :aria-disabled="cloudEditor" title="音视频暂未开放云端保存">
        <template #content>
          <MediaInput 
            @close="mediaInputVisible = false"
            @insertVideo="({ src, ext }) => { createVideoElement(src, ext); mediaInputVisible = false }"
            @insertAudio="({ src, ext }) => { createAudioElement(src, ext); mediaInputVisible = false }"
          />
        </template>
        <div class="insert-handler-item" v-tooltip="'插入音视频'">
          <i-icon-park-outline:video-two class="icon" /> <span class="text">音视频</span>
        </div>
      </Popover>
      <button type="button" class="insert-handler-item" :class="{ 'active': showSymbolPanel }" v-tooltip="'插入符号'" @click="toggleSymbolPanel()">
        <i-icon-park-outline:symbol class="icon" /> <span class="text">符号</span>
      </button>
    </div>

    <Teleport :to="zoomTarget || 'body'" :disabled="!zoomTarget" defer>
    <div class="right-handler" :inert="disabled || undefined">
      <button type="button" class="handler-item viewport-size" v-tooltip="'画布缩小（Ctrl + -）'" @click="scaleCanvas('-')">
        <i-icon-park-outline:minus />
      </button>
      <Popover trigger="click" v-model:value="canvasScaleVisible">
        <template #content>
          <PopoverMenuItem
            center
            v-for="item in canvasScalePresetList" 
            :key="item" 
            @click="applyCanvasPresetScale(item)"
          >{{item}}%</PopoverMenuItem>
          <PopoverMenuItem center @click="resetCanvas(); canvasScaleVisible = false">适应屏幕</PopoverMenuItem>
        </template>
        <span class="text" role="button" tabindex="0" aria-label="画布缩放" @keydown.enter.prevent="canvasScaleVisible = !canvasScaleVisible" @keydown.space.prevent="canvasScaleVisible = !canvasScaleVisible">{{ canvasScalePercentage }}</span>
      </Popover>
      <button type="button" class="handler-item viewport-size" v-tooltip="'画布放大（Ctrl + =）'" @click="scaleCanvas('+')">
        <i-icon-park-outline:plus />
      </button>
      <button type="button" class="handler-item viewport-size-adaptation" v-tooltip="'适应屏幕（Ctrl + 0）'" @click="resetCanvas()">
        <i-icon-park-outline:full-screen />
      </button>
    </div>

    </Teleport>
    <Modal
      v-model:visible="latexEditorVisible" 
      :width="880"
    >
      <LaTeXEditor 
        @close="latexEditorVisible = false"
        @update="data => { createLatexElement(data); latexEditorVisible = false }"
      />
    </Modal>

    <Modal
      v-model:visible="svgPathEditorVisible"
      :width="800"
      title="路径绘制"
      :content-style="{ maxWidth: 'calc(100vw - 64px)', maxHeight: 'calc(100vh - 64px)', overflow: 'auto' }"
      @closed="closeSvgPathEditor"
    >
      <SVGPathEditor
        @close="closeSvgPathEditor"
        @insert="path => insertSvgPath(path)"
      />
    </Modal>
  </div>
</template>

<script lang="ts" setup>
import { computed, ref, inject, nextTick, watch } from 'vue'
import { cloudEditorKey, cloudHistoryKey } from '@/modules/editor/pptist-context'
import { storeToRefs } from 'pinia'
import { useMainStore, useSlidesStore, useSnapshotStore } from '@/store'
import { getImageDataURL } from '@/utils/image'
import type { ShapePoolItem } from '@/configs/shapes'
import type { LinePoolItem } from '@/configs/lines'
import type { PPTShapeElement } from '@/types/slides'
import useScaleCanvas from '@/hooks/useScaleCanvas'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'
import useCreateElement from '@/hooks/useCreateElement'

import ShapePool from './ShapePool.vue'
import LinePool from './LinePool.vue'
import ChartPool from './ChartPool.vue'
import TableGenerator from './TableGenerator.vue'
import MediaInput from './MediaInput.vue'
import SVGPathEditor from './SVGPathEditor.vue'
import LaTeXEditor from '@/components/LaTeXEditor/index.vue'
import FileInput from '@/components/FileInput.vue'
import Modal from '@/components/Modal.vue'
import Divider from '@/components/Divider.vue'
import Popover from '@/components/Popover.vue'
import PopoverMenuItem from '@/components/PopoverMenuItem.vue'

defineProps<{ zoomTarget?: string; disabled?: boolean }>()

const mainStore = useMainStore()
const cloudEditor = inject(cloudEditorKey, false)
const slidesStore = useSlidesStore()
const { creatingElement, creatingCustomShape, showSelectPanel, showSearchPanel, showNotesPanel, showSymbolPanel } = storeToRefs(mainStore)
const nativeHistory = storeToRefs(useSnapshotStore())
const cloudHistory = inject(cloudHistoryKey, null)
const canUndo = computed(() => cloudHistory?.canUndo.value ?? nativeHistory.canUndo.value)
const canRedo = computed(() => cloudHistory?.canRedo.value ?? nativeHistory.canRedo.value)
const { theme, viewportRatio, viewportSize } = storeToRefs(slidesStore)

const { redo, undo } = useHistorySnapshot()

const {
  scaleCanvas,
  setCanvasScalePercentage,
  resetCanvas,
  canvasScalePercentage,
} = useScaleCanvas()

const canvasScalePresetList = [200, 150, 125, 100, 75, 50]
const canvasScaleVisible = ref(false)

const applyCanvasPresetScale = (value: number) => {
  setCanvasScalePercentage(value)
  canvasScaleVisible.value = false
}

const {
  createImageElement,
  createChartElement,
  createTableElement,
  createLatexElement,
  createVideoElement,
  createAudioElement,
  createShapeElement,
} = useCreateElement()

const insertImageElement = (files: FileList) => {
  const imageFile = files[0]
  if (!imageFile) return
  getImageDataURL(imageFile).then(dataURL => createImageElement(dataURL))
}

const shapePoolVisible = ref(false)
const shapeTrigger = ref<HTMLButtonElement>()
const shapeMoreTrigger = ref<HTMLButtonElement>()
function closeShapePool() {
  shapePoolVisible.value = false
  shapeTrigger.value?.focus()
}
function closeShapeMenu() {
  shapeMenuVisible.value = false
  shapeMoreTrigger.value?.focus()
}
async function focusDrawingCanvas() {
  // 工具栏被传送到功能区后，必须回到当前画布，避免输入继续落在弹层按钮上。
  await nextTick()
  document.querySelector<HTMLElement>('.pptist-editor .center-body.canvas')?.focus()
}
const linePoolVisible = ref(false)
const lineTrigger = ref<HTMLButtonElement>()
const linePool = ref<{ focusFirst: () => void }>()
watch(linePoolVisible, async visible => {
  if (!visible) return
  // 快速关闭再打开时内容可能未卸载，不能只依赖选项组件的首次mounted。
  await nextTick()
  linePool.value?.focusFirst()
})
function closeLinePool() {
  linePoolVisible.value = false
  lineTrigger.value?.focus()
}
const chartPoolVisible = ref(false)
const tableGeneratorVisible = ref(false)
const tableTrigger = ref<HTMLButtonElement>()
const tableGenerator = ref<{ focusFirst: () => void }>()
watch(tableGeneratorVisible, async visible => {
  if (!visible) return
  await nextTick()
  tableGenerator.value?.focusFirst()
})
function closeTableGenerator() {
  tableGeneratorVisible.value = false
  tableTrigger.value?.focus()
}
const mediaInputVisible = ref(false)
const latexEditorVisible = ref(false)
const svgPathEditorVisible = ref(false)
const textTypeSelectVisible = ref(false)
const shapeMenuVisible = ref(false)
const imageMenuVisible = ref(false)
const moreVisible = ref(false)

// 绘制文字范围
const drawText = (vertical = false) => {
  mainStore.setCreatingElement({
    type: 'text',
    vertical,
  })
}

// 绘制形状范围
const drawShape = (shape: ShapePoolItem) => {
  mainStore.setCreatingElement({
    type: 'shape',
    data: shape,
  })
  shapePoolVisible.value = false
  focusDrawingCanvas()
}
// 绘制自定义任意多边形
const drawCustomShape = () => {
  mainStore.setCreatingElement(null)
  mainStore.setCreatingCustomShapeState(true)
  shapePoolVisible.value = false
  focusDrawingCanvas()
}
function closeSvgPathEditor() {
  svgPathEditorVisible.value = false
  shapeMoreTrigger.value?.focus()
}
// 根据路径插入形状
const insertSvgPath = (path: string) => {
  const width = 400
  const height = 400
  const isClosedPath = /z\s*$/i.test(path)
  const position = {
    width,
    height,
    left: (viewportSize.value - width) / 2,
    top: (viewportSize.value * viewportRatio.value - height) / 2,
  }
  const supplement: Partial<PPTShapeElement> = isClosedPath
    ? { fill: theme.value.themeColors[0] }
    : {
      fill: 'rgba(0, 0, 0, 0)',
      outline: {
        width: 2,
        color: theme.value.themeColors[0],
        style: 'solid',
      },
    }

  createShapeElement(position, {
    path,
    viewBox: [width, height],
  }, supplement)
  svgPathEditorVisible.value = false
  focusDrawingCanvas()
}

// 绘制线条路径
const drawLine = (line: LinePoolItem) => {
  mainStore.setCreatingElement({
    type: 'line',
    data: line,
  })
  linePoolVisible.value = false
  focusDrawingCanvas()
}

// 打开选择面板
const toggleSelectPanel = () => {
  mainStore.setSelectPanelState(!showSelectPanel.value)
}

// 打开搜索替换面板
const toggleSraechPanel = () => {
  mainStore.setSearchPanelState(!showSearchPanel.value)
}

// 打开批注面板
const toggleNotesPanel = () => {
  mainStore.setNotesPanelState(!showNotesPanel.value)
}

// 打开符号面板
const toggleSymbolPanel = () => {
  mainStore.setSymbolPanelState(!showSymbolPanel.value)
}

// 打开图库面板
const openImageLibPanel = () => {
  mainStore.setImageLibPanelState(true)
}
</script>

<style lang="scss" scoped>
button.handler-item, button.insert-handler-item { border: 0; background: transparent; color: inherit; padding: 0 6px; min-height: 28px; border-radius: 3px; }
button.group-btn-main, button.arrow { border: 0; background: transparent; color: inherit; font: inherit; cursor: pointer; }
button.group-btn-main:focus-visible, button.arrow:focus-visible { outline: 2px solid $themeColor; outline-offset: -2px; }
.shape-actions {
  display: grid;
  gap: 2px;
  button { display: flex; align-items: center; gap: 8px; min-height: 36px; padding: 6px 12px; border: 0; border-radius: 4px; background: transparent; color: #344054; font: inherit; text-align: left; cursor: pointer; }
  button:hover:not(:disabled) { background: #f2f4f7; }
  button:focus-visible { outline: 2px solid $themeColor; outline-offset: -2px; }
  button:disabled { color: #98a2b3; cursor: not-allowed; }
}
.canvas-tool {
  position: relative;
  border-bottom: 1px solid $borderColor;
  background-color: #fff;
  display: flex;
  justify-content: space-between;
  padding: 0 10px;
  font-size: 13px;
  user-select: none;
}
.left-handler, .more {
  display: flex;
  align-items: center;
}
.more-icon {
  display: none;
}
.popover-menu-item {
  display: flex;
  padding: 8px 10px;

  &.center {
    justify-content: center;
  }

  .icon {
    font-size: 18px;
    margin-right: 8px;
  }
}
.add-element-handler {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  display: flex;

  & > div {
    flex-shrink: 0;
  }

  .insert-handler-item {
    height: 30px;
    font-size: 14px;
    margin: 0 2px;
    padding: 0 10px;
    display: flex;
    justify-content: center;
    align-items: center;
    border-radius: $borderRadius;
    overflow: hidden;
    cursor: pointer;

    &:not(.group-btn):hover {
      background-color: #f1f1f1;
    }

    &.active {
      background-color: #f1f1f1;
    }

    .icon {
      margin-right: 4px;
    }

    &.group-btn {
      margin-right: 6px;
      padding: 0;

      &:hover {
        background-color: #f3f3f3;
      }

      .group-btn-main {
        height: 100%;
        display: flex;
        justify-content: center;
        align-items: center;
        padding: 0 5px;

        &:hover {
          background-color: #e9e9e9;
        }
      }

      .arrow {
        height: 100%;
        display: flex;
        justify-content: center;
        align-items: center;
        font-size: 12px;
        padding: 0 1px;
  
        &:hover {
          background-color: #e9e9e9;
        }
      }
    }
  }
}
.handler-item {
  height: 30px;
  font-size: 14px;
  margin: 0 2px;
  display: flex;
  justify-content: center;
  align-items: center;
  border-radius: $borderRadius;
  overflow: hidden;
  cursor: pointer;

  &.disable {
    opacity: .5;
  }
}
.left-handler, .right-handler {
  .handler-item {
    padding: 0 8px;

    &.active,
    &:not(.disable):hover {
      background-color: #f1f1f1;
    }
  }
}
.right-handler {
  display: flex;
  align-items: center;

  .text {
    display: inline-block;
    width: 40px;
    text-align: center;
    cursor: pointer;
  }

  .viewport-size {
    font-size: 13px;
  }
}

@media screen and (width <= 1600px) {
  .add-element-handler {
    .insert-handler-item {
      .icon {
        margin-right: 0;
      }
      .text {
        display: none;
      }
    }
  }
}
@media screen and (width <= 1366px) {
  .add-element-handler {
    .insert-handler-item {
      padding: 0 6px;
    }
  }
}
@media screen and (width <= 1200px) {
  .right-handler .text {
    display: none;
  }
  .more > .handler-item {
    display: none;
  }
  .more-icon {
    display: block;
  }
}
@media screen and (width <= 1000px) {
  .left-handler, .right-handler {
    display: none;
  }
}
</style>
