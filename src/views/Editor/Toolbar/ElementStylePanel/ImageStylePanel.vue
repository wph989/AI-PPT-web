<template>
  <div class="image-style-panel">
    <div 
      class="origin-image"
      :style="{ backgroundImage: `url(${handleImageElement.src})` }"
    ></div>

    <ElementFlip />

    <ButtonGroup class="row" passive>
      <Button first style="width: calc(100% - 32px);" @click="clipImage()"><i-icon-park-outline:tailoring /> 裁剪图片</Button>
      <Popover trigger="click" v-model:value="clipPanelVisible" style="width: 32px;" :focus-content="true">
        <template #content>
          <div class="clip">
            <div class="title" v-if="!cloudEditor">按形状：</div>
            <div class="shape-clip" v-if="!cloudEditor">
              <div 
                class="shape-clip-item" 
                v-for="(item, key) in shapeClipPathOptions" 
                :key="key"
                @click="presetImageClip(key as string)"
              >
                <div class="shape" :style="{ clipPath: item.style }"></div>
              </div>
            </div>

            <template v-for="typeItem in ratioClipOptions" :key="typeItem.label">
              <div class="title" v-if="typeItem.label">按{{typeItem.label}}：</div>
              <ButtonGroup class="row">
                <Button 
                  style="flex: 1;"
                  v-for="item in typeItem.children"
                  :key="item.key"
                  @click="presetImageClip('rect', item.ratio)"
                >{{item.key}}</Button>
              </ButtonGroup>
            </template>
          </div>
        </template>
        <Button last class="popover-btn" aria-label="裁剪比例"><i-icon-park-outline:down /></Button>
      </Popover>
    </ButtonGroup>
    
    <p v-if="mainStore.clipingImageElementId === handleElementId" class="clip-hint">方向键移动裁剪框，Shift + 方向键调整大小，Enter 确认，Esc 取消。</p>

    <div class="row" v-if="!cloudEditor">
      <div style="width: 40%;">圆角半径：</div>
      <NumberInput 
        :value="handleImageElement.radius || 0" 
        @update:value="value => updateImage({ radius: value })" 
        style="width: 60%;" 
      />
    </div>

    <Divider />
    <template v-if="!cloudEditor">
      <ElementColorMask />
      <Divider />
      <ElementFilter />
    </template>
    <div v-else class="row">
      <span style="width: 40%;">不透明度：</span>
      <NumberInput label="图片不透明度（%）" style="width: 60%;" :min="0" :max="100"
        :value="parseFloat(handleImageElement.filters?.opacity || '100%')"
        @update:value="value => updateImage({ filters: { opacity: `${value}%` } })" />
    </div>
    <Divider />
    <ElementOutline />
    <Divider />
    <ElementShadow />
    <Divider />
    
    <template v-if="cloudEditor">
      <label class="image-alt-label">图片替代文本
        <textarea :value="handleImageElement.name || ''" maxlength="2000" rows="3"
          @change="event => updateImage({ name: (event.target as HTMLTextAreaElement).value })" />
      </label>
      <Button class="full-width-btn" @click="imageTools?.(handleImageElement.id)"><i-icon-park-outline:transform /> 替换图片</Button>
    </template>
    <FileInput v-else @change="files => replaceImage(files)">
      <Button class="full-width-btn"><i-icon-park-outline:transform /> 替换图片</Button>
    </FileInput>
    <Button class="full-width-btn" @click="resetImage()"><i-icon-park-outline:undo /> 重置样式</Button>
    <Button v-if="!cloudEditor" class="full-width-btn" @click="setBackgroundImage()"><i-icon-park-outline:theme /> 设为背景</Button>
  </div>
</template>

<script lang="ts" setup>
import { type Ref, ref, inject } from 'vue'
import { cloudEditorKey, cloudImageToolsKey } from '@/modules/editor/pptist-context'
import { storeToRefs } from 'pinia'
import { useMainStore, useSlidesStore } from '@/store'
import type { PPTImageElement, SlideBackground } from '@/types/slides'
import { CLIPPATHS } from '@/configs/imageClip'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'
import useImageHandler from '@/hooks/useImageHandler'

import ElementOutline from '../common/ElementOutline.vue'
import ElementShadow from '../common/ElementShadow.vue'
import ElementFlip from '../common/ElementFlip.vue'
import ElementFilter from '../common/ElementFilter.vue'
import ElementColorMask from '../common/ElementColorMask.vue'
import FileInput from '@/components/FileInput.vue'
import Divider from '@/components/Divider.vue'
import Button from '@/components/Button.vue'
import ButtonGroup from '@/components/ButtonGroup.vue'
import Popover from '@/components/Popover.vue'
import NumberInput from '@/components/NumberInput.vue'

const cloudEditor = inject(cloudEditorKey, false)
const imageTools = inject(cloudImageToolsKey, undefined)
const shapeClipPathOptions = CLIPPATHS
const ratioClipOptions = [
  {
    label: '纵横比（正方形）',
    children: [
      { key: '1:1', ratio: 1 / 1 },
    ],
  },
  {
    label: '纵横比（纵向）',
    children: [
      { key: '2:3', ratio: 3 / 2 },
      { key: '3:4', ratio: 4 / 3 },
      { key: '3:5', ratio: 5 / 3 },
      { key: '4:5', ratio: 5 / 4 },
    ],
  },
  {
    label: '纵横比（横向）',
    children: [
      { key: '3:2', ratio: 2 / 3 },
      { key: '4:3', ratio: 3 / 4 },
      { key: '5:3', ratio: 3 / 5 },
      { key: '5:4', ratio: 4 / 5 },
    ],
  },
  {
    children: [
      { key: '16:9', ratio: 9 / 16 },
      { key: '16:10', ratio: 10 / 16 },
    ],
  },
]

const mainStore = useMainStore()
const slidesStore = useSlidesStore()
const { handleElement, handleElementId } = storeToRefs(mainStore)
const { currentSlide } = storeToRefs(slidesStore)

const handleImageElement = handleElement as Ref<PPTImageElement>

const clipPanelVisible = ref(false)

const { addHistorySnapshot } = useHistorySnapshot()
const { replaceImage } = useImageHandler()

// 打开自由裁剪
const clipImage = () => {
  mainStore.setClipingImageElementId(handleElementId.value)
  clipPanelVisible.value = false
}

// 获取原始图片的位置大小
const getImageElementDataBeforeClip = () => {
  const _handleElement = handleElement.value as PPTImageElement

  // 图片当前的位置大小和裁剪范围
  const imgWidth = _handleElement.width
  const imgHeight = _handleElement.height
  const imgLeft = _handleElement.left
  const imgTop = _handleElement.top
  const originClipRange: [[number, number], [number, number]] = _handleElement.clip ? _handleElement.clip.range : [[0, 0], [100, 100]]

  const originWidth = imgWidth / ((originClipRange[1][0] - originClipRange[0][0]) / 100)
  const originHeight = imgHeight / ((originClipRange[1][1] - originClipRange[0][1]) / 100)
  const originLeft = imgLeft - originWidth * (originClipRange[0][0] / 100)
  const originTop = imgTop - originHeight * (originClipRange[0][1] / 100)

  return {
    originClipRange,
    originWidth,
    originHeight,
    originLeft,
    originTop,
  }
}

const updateImage = (props: Partial<PPTImageElement>) => {
  if (!handleElement.value) return
  slidesStore.updateElement({ id: handleElementId.value, props })
  addHistorySnapshot()
}

// 预设裁剪
const presetImageClip = (shape: string, ratio = 0) => {
  const _handleElement = handleElement.value as PPTImageElement

  const {
    originClipRange,
    originWidth,
    originHeight,
    originLeft,
    originTop,
  } = getImageElementDataBeforeClip()
  
  // 纵横比裁剪（形状固定为矩形）
  if (ratio) {
    const imageRatio = originHeight / originWidth

    const min = 0
    const max = 100
    let range: [[number, number], [number, number]]

    if (imageRatio > ratio) {
      const distance = ((1 - ratio / imageRatio) / 2) * 100
      range = [[min, distance], [max, max - distance]]
    }
    else {
      const distance = ((1 - imageRatio / ratio) / 2) * 100
      range = [[distance, min], [max - distance, max]]
    }
    updateImage({
      clip: { ..._handleElement.clip, shape, range },
      left: originLeft + originWidth * (range[0][0] / 100),
      top: originTop + originHeight * (range[0][1] / 100),
      width: originWidth * (range[1][0] - range[0][0]) / 100,
      height: originHeight * (range[1][1] - range[0][1]) / 100,
    })
  }
  // 形状裁剪（保持当前裁剪范围）
  else {
    const clipData = { ..._handleElement.clip, shape, range: originClipRange }
    let props: Partial<PPTImageElement> = { clip: clipData }
    if (shape === 'rect' && !cloudEditor) props = { clip: clipData, radius: 0 }
    updateImage(props)
  }
  clipImage()
}

// 重置图片：清除全部样式
const resetImage = () => {
  const _handleElement = handleElement.value as PPTImageElement

  if (_handleElement.clip) {
    const {
      originWidth,
      originHeight,
      originLeft,
      originTop,
    } = getImageElementDataBeforeClip()

    // 重置的几何与外观作为一次原生历史动作提交，避免撤销只恢复半个样式。
    slidesStore.updateElement({ id: handleElementId.value, props: {
      left: originLeft,
      top: originTop,
      width: originWidth,
      height: originHeight,
    } })
  }

  slidesStore.removeElementProps({
    id: handleElementId.value,
    // 云端只清除已有完整保存映射的外观，保留资产身份、来源与替代文本。
    propName: cloudEditor ? ['clip', 'outline', 'flipH', 'flipV', 'shadow', 'filters'] : ['clip', 'outline', 'flipH', 'flipV', 'shadow', 'filters', 'colorMask', 'radius'],
  })
  addHistorySnapshot()
}

// 将图片设置为背景
const setBackgroundImage = () => {
  const _handleElement = handleElement.value as PPTImageElement

  const background: SlideBackground = {
    ...currentSlide.value.background,
    type: 'image',
    image: {
      src: _handleElement.src,
      size: 'cover'
    },
  }
  slidesStore.updateSlide({ background })
  addHistorySnapshot()
}
</script>

<style lang="scss" scoped>
.row {
  width: 100%;
  display: flex;
  align-items: center;
  margin-bottom: 10px;
}
.switch-wrapper {
  text-align: right;
}
.origin-image {
  height: 100px;
  background-size: contain;
  background-repeat: no-repeat;
  background-position: center;
  background-color: $lightGray;
  margin-bottom: 10px;
}
.full-width-btn {
  width: 100%;
  margin-bottom: 10px;
}
.image-alt-label {
  display: grid;
  gap: 8px;
  margin-bottom: 16px;
  textarea { width: 100%; box-sizing: border-box; resize: vertical; font: inherit; }
}

.clip {
  width: 250px;
  font-size: 15px;

  .title {
    margin-bottom: 5px;
  }
}
.clip-hint {
  font-size: 13px;
  line-height: 1.6;
}
.shape-clip {
  margin-bottom: 10px;

  @include flex-grid-layout();
}
.shape-clip-item {
  display: flex;
  justify-content: center;
  align-items: center;
  cursor: pointer;

  @include flex-grid-layout-children(5, 16%);

  &:hover .shape {
    background-color: #ccc;
  }

  .shape {
    width: 40px;
    height: 40px;
    background-color: #e1e1e1;
  }
}
.popover-btn {
  width: 100%;
  padding: 0 3px;
}
</style>
