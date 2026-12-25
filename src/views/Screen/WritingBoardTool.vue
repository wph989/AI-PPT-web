<template>
  <div class="writing-board-tool">
    <div class="writing-board-wrap"
      :style="{
        width: slideWidth + 'px',
        height: slideHeight + 'px',
      }"
    >
      <WritingBoard 
        ref="writingBoardRef" 
        :color="writingBoardColor" 
        :blackboard="blackboard" 
        :model="writingBoardModel"
        :penSize="penSize"
        :markSize="markSize"
        :rubberSize="rubberSize"
        :shapeSize="shapeSize"
        :shapeType="shapeType"
        @end="handleWritingEnd()"
      />
    </div>

    <MoveablePanel 
      class="tools-panel" 
      :width="556"
      :height="54"
      :left="left" 
      :top="top"
    >
      <div class="tools" role="group" :aria-label="isEn ? 'Slide annotation tools' : '放映画笔工具'" @mousedown.stop @keydown.esc.stop="closeWritingBoard()">
        <div class="tool-content">
          <Popover placement="top" trigger="manual" focus-content :value="sizePopoverType === 'pen'" @hide="dismissSizeOptions('pen')">
            <template #content>
              <div class="setting">
                <span>{{ isEn ? 'Stroke width' : '墨迹粗细' }}</span>
                <input v-model.number="penSize" type="range" min="4" max="10" step="2" class="size-slider" :aria-label="isEn ? 'Pen width' : '画笔粗细'" />
              </div>
            </template>
            <button ref="penButton" type="button" class="btn" :aria-label="isEn ? 'Pen' : '画笔'" :title="isEn ? 'Pen' : '画笔'" :aria-pressed="writingBoardModel === 'pen'" :aria-expanded="sizePopoverType === 'pen'" @click="changeModel('pen')">
              <i-icon-park-outline:write class="icon" aria-hidden="true" />
            </button>
          </Popover>
          <Popover placement="top" trigger="manual" focus-content :value="sizePopoverType === 'shape'" @hide="dismissSizeOptions('shape')">
            <template #content>
              <div class="setting shape">
                <div class="shapes">
                  <button type="button" class="btn" :aria-label="isEn ? 'Rectangle' : '矩形'" :aria-pressed="shapeType === 'rect'" @click="shapeType = 'rect'">
                    <i-icon-park-outline:square class="icon" aria-hidden="true" />
                  </button>
                  <button type="button" class="btn" :aria-label="isEn ? 'Circle' : '圆形'" :aria-pressed="shapeType === 'circle'" @click="shapeType = 'circle'">
                    <i-icon-park-outline:round class="icon" aria-hidden="true" />
                  </button>
                  <button type="button" class="btn" :aria-label="isEn ? 'Arrow' : '箭头'" :aria-pressed="shapeType === 'arrow'" @click="shapeType = 'arrow'">
                    <i-icon-park-outline:arrow-right class="icon" aria-hidden="true" />
                  </button>
                </div>
                <Divider type="vertical" />
                <span>{{ isEn ? 'Stroke width' : '墨迹粗细' }}</span>
                <input v-model.number="shapeSize" type="range" min="2" max="8" step="2" class="size-slider" :aria-label="isEn ? 'Shape stroke width' : '形状描边粗细'" />
              </div>
            </template>
            <button type="button" class="btn" :aria-label="isEn ? 'Shapes' : '形状'" :title="isEn ? 'Shapes' : '形状'" :aria-pressed="writingBoardModel === 'shape'" :aria-expanded="sizePopoverType === 'shape'" @click="changeModel('shape')">
              <i-icon-park-outline:graphic-design class="icon" aria-hidden="true" />
            </button>
          </Popover>
          <Popover placement="top" trigger="manual" focus-content :value="sizePopoverType === 'mark'" @hide="dismissSizeOptions('mark')">
            <template #content>
              <div class="setting">
                <span>{{ isEn ? 'Stroke width' : '墨迹粗细' }}</span>
                <input v-model.number="markSize" type="range" min="16" max="40" step="4" class="size-slider" :aria-label="isEn ? 'Highlighter width' : '荧光笔粗细'" />
              </div>
            </template>
            <button type="button" class="btn" :aria-label="isEn ? 'Highlighter' : '荧光笔'" :title="isEn ? 'Highlighter' : '荧光笔'" :aria-pressed="writingBoardModel === 'mark'" :aria-expanded="sizePopoverType === 'mark'" @click="changeModel('mark')">
              <i-icon-park-outline:high-light class="icon" aria-hidden="true" />
            </button>
          </Popover>
          <Popover placement="top" trigger="manual" focus-content :value="sizePopoverType === 'eraser'" @hide="dismissSizeOptions('eraser')">
            <template #content>
              <div class="setting">
                <span>{{ isEn ? 'Eraser size' : '橡皮大小' }}</span>
                <input v-model.number="rubberSize" type="range" min="20" max="200" step="20" class="size-slider" :aria-label="isEn ? 'Eraser size' : '橡皮大小'" />
              </div>
            </template>
            <button type="button" class="btn" :aria-label="isEn ? 'Eraser' : '橡皮擦'" :title="isEn ? 'Eraser' : '橡皮擦'" :aria-pressed="writingBoardModel === 'eraser'" :aria-expanded="sizePopoverType === 'eraser'" @click="changeModel('eraser')">
              <i-icon-park-outline:erase class="icon" aria-hidden="true" />
            </button>
          </Popover>
          <button type="button" class="btn" :aria-label="isEn ? 'Clear ink' : '清除墨迹'" :title="isEn ? 'Clear ink' : '清除墨迹'" @click="clearCanvas()">
            <i-icon-park-outline:clear class="icon" aria-hidden="true" />
          </button>
          <button type="button" class="btn" :aria-label="isEn ? 'Blackboard' : '黑板'" :title="isEn ? 'Blackboard' : '黑板'" :aria-pressed="blackboard" @click="blackboard = !blackboard">
            <i-icon-park-outline:fill class="icon" aria-hidden="true" />
          </button>
          <div class="colors">
            <button
              v-for="[color, zh, en] in writingBoardColors"
              :key="color"
              type="button"
              class="color"
              :aria-label="isEn ? en : zh"
              :title="isEn ? en : zh"
              :aria-pressed="color === writingBoardColor"
              :style="{ '--ink-swatch': color }"
              @click="changeColor(color)"
            />
          </div>
        </div>
        <button type="button" class="btn close" :aria-label="isEn ? 'Close drawing tools' : '关闭画笔'" :title="isEn ? 'Close drawing tools' : '关闭画笔'" @click="closeWritingBoard()">
          <i-icon-park-outline:close class="icon" aria-hidden="true" />
        </button>
      </div>
    </MoveablePanel>
  </div>
</template>

<script lang="ts" setup>
import { computed, onMounted, onUnmounted, ref, watch, useTemplateRef } from 'vue'
import { storeToRefs } from 'pinia'
import { useSlidesStore } from '@/store'
import { db, capturePptistStorage } from '@/utils/database'
import { useAudienceChannel } from './audience-channel'
import { useLocale } from '@/modules/i18n'

import WritingBoard from '@/components/WritingBoard.vue'
import MoveablePanel from '@/components/MoveablePanel.vue'
import Popover from '@/components/Popover.vue'
import Divider from '@/components/Divider.vue'

const writingBoardColors = [
  ['#000000', '黑色', 'Black'],
  ['#ffffff', '白色', 'White'],
  ['#1e497b', '深蓝', 'Navy'],
  ['#4e81bb', '蓝色', 'Blue'],
  ['#e2534d', '红色', 'Red'],
  ['#9aba60', '绿色', 'Green'],
  ['#8165a0', '紫色', 'Purple'],
  ['#47acc5', '青色', 'Cyan'],
  ['#f9974c', '橙色', 'Orange'],
  ['#ffff3a', '黄色', 'Yellow'],
] as const

type WritingBoardModel = 'pen' | 'mark' | 'eraser' | 'shape'

withDefaults(defineProps<{
  slideWidth: number
  slideHeight: number
  left?: number
  top?: number
}>(), {
  left: -5,
  top: -5,
})

const emit = defineEmits<{
  (event: 'close'): void
}>()

const { currentSlide } = storeToRefs(useSlidesStore())
const { locale } = useLocale()
const isEn = computed(() => locale.value === 'en-US')
const penButton = useTemplateRef<HTMLButtonElement>('penButton')
onMounted(() => penButton.value?.focus({ preventScroll: true }))

const writingBoardRef = useTemplateRef<InstanceType<typeof WritingBoard>>('writingBoardRef')
const writingBoardColor = ref('#e2534d')
const writingBoardModel = ref<WritingBoardModel>('pen')
const blackboard = ref(false)
const sizePopoverType = ref<'' | WritingBoardModel>('')
const shapeType = ref<'rect' | 'circle' | 'arrow'>('rect')

const penSize = ref(6)
const markSize = ref(24)
const rubberSize = ref(80)
const shapeSize = ref(4)

const changeModel = (model: WritingBoardModel) => {
  writingBoardModel.value = model
  sizePopoverType.value = sizePopoverType.value === model ? '' : model
}

// 旧工具的退出动画结束时，用户可能已经打开另一项设置。
const dismissSizeOptions = (model: WritingBoardModel) => {
  if (sizePopoverType.value === model) sizePopoverType.value = ''
}

// 清除画布上的墨迹
const clearCanvas = () => {
  writingBoardRef.value!.clearCanvas()
  broadcastWritingBoard('')
}

// 修改画笔颜色，如果当前处于橡皮状态则先切换到画笔状态
const changeColor = (color: string) => {
  if (writingBoardModel.value === 'eraser') writingBoardModel.value = 'pen'
  writingBoardColor.value = color
}

// 观众视图同步频道
const syncChannel = new BroadcastChannel(useAudienceChannel())

const broadcastWritingBoard = (dataURL: string) => {
  syncChannel.postMessage({ type: 'WRITING_BOARD_UPDATE', dataURL, blackboard: blackboard.value })
}

syncChannel.onmessage = ({ data }) => {
  if (data.type === 'REQUEST_WRITING_BOARD') {
    const dataURL = writingBoardRef.value?.getImageDataURL() || ''
    broadcastWritingBoard(dataURL)
  }
}

onUnmounted(() => {
  syncChannel.postMessage({ type: 'WRITING_BOARD_CLOSE' })
  syncChannel.close()
})

// 关闭写字板
const closeWritingBoard = () => {
  syncChannel.postMessage({ type: 'WRITING_BOARD_CLOSE' })
  emit('close')
}

// 打开画笔工具或切换页面时，将数据库中存储的墨迹绘制到画布上
watch(
  currentSlide,
  () => {
    const storage = capturePptistStorage()
    const slideId = currentSlide.value.id
    db.writingBoardImgs.get(slideId).then((currentImg) => {
      if (!storage.isCurrent() || currentSlide.value.id !== slideId || !writingBoardRef.value)
        return
      const dataURL = currentImg?.dataURL || ''
      writingBoardRef.value.setImageDataURL(dataURL)
      broadcastWritingBoard(dataURL)
    })
  },
  { immediate: true }
)

// 黑板模式切换时同步
watch(blackboard, () => {
  const dataURL = writingBoardRef.value?.getImageDataURL() || ''
  broadcastWritingBoard(dataURL)
})

// 每次绘制完成后将绘制完的图片更新到数据库
const handleWritingEnd = () => {
  const dataURL = writingBoardRef.value!.getImageDataURL()
  if (!dataURL) return

  broadcastWritingBoard(dataURL)

  // ID就是主键，直接原子覆盖，避免读回旧记录后拿整个对象作更新键或并发重复插入。
  void db.writingBoardImgs.put({ id: currentSlide.value.id, dataURL })
}
</script>

<style lang="scss" scoped>
.writing-board-tool {
  font-size: 12px;
  z-index: 10;
  @include absolute-0();

  .writing-board-wrap {
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
  }

  .tools {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .tool-content {
    display: flex;
    align-items: center;
    gap: 3px;
  }
  .btn {
    width: 30px;
    height: 30px;
    display: grid;
    place-items: center;
    border-radius: 6px;
    cursor: pointer;

    &:hover, &[aria-pressed='true'] {
      background: var(--secondary);
      color: var(--accent-teal-fg);
    }
    &.close {
      margin-inline-start: auto;
    }
  }
  .icon {
    font-size: 18px;
  }
  .colors {
    display: flex;
    gap: 2px;
    margin-inline-start: 5px;
    padding-inline-start: 5px;
    border-inline-start: 1px solid var(--border);
  }
  .color {
    width: 24px;
    height: 26px;
    display: grid;
    place-items: center;
    border-radius: 5px;
    cursor: pointer;

    &::before {
      content: '';
      width: 16px;
      height: 16px;
      border: 1px solid var(--input);
      border-radius: 50%;
      background: var(--ink-swatch);
    }

    &:hover, &[aria-pressed='true'] {
      background: var(--secondary);
    }

    &[aria-pressed='true']::before {
      outline: 1px solid var(--foreground);
      outline-offset: 2px;
    }
  }
}
.tools-panel {
  border-color: var(--border);
  border-radius: 12px;
  background: var(--card);
  color: var(--foreground);
}
.setting {
  width: 220px;
  display: flex;
  align-items: center;
  gap: 8px;
  user-select: none;
  font-size: 12px;

  &.shape {
    width: 320px;
  }

  .shapes {
    display: flex;
    align-items: center;

    .btn {
      width: 28px;
      height: 28px;
      border-radius: 6px;
      cursor: pointer;

      &:hover, &[aria-pressed='true'] {
        color: var(--accent-teal-fg);
        background: var(--secondary);
      }
    }
  }

  .size-slider {
    min-width: 0;
    flex: 1;
    accent-color: var(--primary);
  }
}
</style>
