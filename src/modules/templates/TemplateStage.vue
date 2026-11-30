<template>
  <section
    class="template-stage"
    aria-label="模板逐页预览"
    @keydown.left.prevent="select(index - 1)"
    @keydown.right.prevent="select(index + 1)"
  >
    <nav class="template-thumbnails" aria-label="模板页面">
      <ElButton
        v-for="(slide, pageIndex) in view.slides"
        :key="slide.id"
        native-type="button"
        :aria-label="`预览第 ${pageIndex + 1} 页`"
        :aria-pressed="index === pageIndex"
        @click="select(pageIndex)"
      >
        <ProposalPreviewSlide :slide="slide" :width="view.width" :height="view.height" />
        <span>第 {{ pageIndex + 1 }} 页</span>
      </ElButton>
    </nav>
    <div class="template-preview-area">
      <div
        class="template-preview-canvas"
        :style="{ width: `min(100%, calc((100cqh - 68px) * ${view.width / view.height}))` }"
      >
        <ProposalPreviewSlide
          :key="view.slides[index].id"
          :slide="view.slides[index]"
          :width="view.width"
          :height="view.height"
        />
      </div>
      <nav class="template-page-controls" aria-label="预览翻页">
        <ElButton native-type="button" :disabled="index === 0" @click="select(index - 1)">
          上一页
        </ElButton>
        <span>{{ index + 1 }} / {{ view.slides.length }}</span>
        <ElButton
          native-type="button"
          :disabled="index === view.slides.length - 1"
          @click="select(index + 1)"
        >
          下一页
        </ElButton>
      </nav>
    </div>
  </section>
</template>
<script setup lang="ts">
import { ref, watch } from 'vue'
import { ElButton } from 'element-plus'
import ProposalPreviewSlide from '../authoring/ProposalPreviewSlide.vue'
import type { PptistDocument } from '../editor/pptist-adapter'

/** 模板的只读逐页预览：左侧缩略图，右侧当前页，左右方向键翻页。 */
const props = defineProps<{ view: PptistDocument }>()
const index = ref(0)
function select(value: number) {
  if (value >= 0 && value < props.view.slides.length) index.value = value
}
// 换了一份内容（重新读取）后从第一页看起。
watch(
  () => props.view,
  () => {
    index.value = 0
  }
)
</script>
<style scoped>
.template-stage {
  display: grid;
  grid-template-columns: 208px minmax(0, 1fr);
  flex: 1;
  min-height: 0;
}
.template-thumbnails {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 20px 16px;
  overflow-y: auto;
  border-right: 1px solid #dbe3f1;
  background: #f7f9fc;
}
.template-thumbnails > button {
  display: block;
  flex-shrink: 0;
  width: 100%;
  height: auto;
  margin-left: 0;
  padding: 6px;
  border: 2px solid transparent;
  background: transparent;
}
.template-thumbnails > button[aria-pressed='true'] {
  border-color: #3157d5;
  background: #eaf0ff;
}
.template-thumbnails > button :deep(> span) {
  /* Element Plus 默认横向包装会收窄原生预览，必须给缩略图完整的按钮内容宽度。 */
  display: block;
  width: 100%;
}
.template-thumbnails > button :deep(> span > span) {
  display: block;
  margin-top: 8px;
  font-size: 13px;
}
.template-preview-area {
  /* 按预览区域剩余高度缩放，给翻页控件留位；提示和4:3页面也不会挤入底部状态栏。 */
  container-type: size;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 24px;
  padding: 32px;
  overflow-y: auto;
  background: #eef2f7;
}
.template-preview-canvas {
  flex-shrink: 0;
}
.template-page-controls {
  display: flex;
  align-items: center;
  gap: 24px;
}
.template-page-controls span {
  font-size: 15px;
  font-variant-numeric: tabular-nums;
}
button:focus-visible {
  outline: 2px solid #3157d5;
  outline-offset: 3px;
}
</style>
