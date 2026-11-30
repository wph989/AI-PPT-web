<template>
  <section class="readonly-document" aria-label="只读文稿预览">
    <nav aria-label="只读页面导航">
      <button
        v-for="(slide, position) in view.slides"
        :key="slide.id"
        type="button"
        :aria-pressed="index === position"
        @click="index = position"
      >
        第 {{ position + 1 }} 页
      </button>
    </nav>
    <div class="readonly-page">
      <p role="status">生成、暂停或恢复期间正文只读，仍可在右侧继续对话。</p>
      <ProposalPreviewSlide
        v-if="view.slides[index]"
        :slide="view.slides[index]"
        :width="view.width"
        :height="view.height"
      />
      <p v-else>正文尚无页面，已保存页面会随任务进度更新。</p>
    </div>
  </section>
</template>
<script setup lang="ts">
import ProposalPreviewSlide from '../authoring/ProposalPreviewSlide.vue'
import type { PptistDocument } from './pptist-adapter'

/** 正文只读期间的预览：左侧逐页导航，右侧显示选中的那一页。占用画布的位置，不加载编辑画布。 */
defineProps<{ view: PptistDocument }>()
/** 正在看的页序号（从 0 开始）。 */
const index = defineModel<number>('index', { required: true })
</script>
<style scoped>
.readonly-document {
  grid-column: 1;
  grid-row: 3;
  display: grid;
  grid-template-columns: 178px minmax(0, 1fr);
  min-width: 0;
  min-height: 0;
  height: 100%;
  overflow-y: auto;
  background: #f4f6fb;
}
.readonly-document nav {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 18px;
  background: #fff;
  border-right: 1px solid #dbe3f1;
}
.readonly-page {
  min-width: 0;
  padding: 32px;
}
</style>
