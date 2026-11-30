<template>
  <section class="editor-startup" aria-label="在线编辑器准备状态">
    <header>
      <button type="button" aria-label="返回文稿列表" @click="$emit('close')">
        <AppIcon name="back" /><strong>页序</strong>
      </button>
      <h2 id="editor-title">{{ initialSnapshot?.deck.title || '文稿编辑' }}</h2>
    </header>
    <div class="startup-ribbon" aria-hidden="true">
      <span v-for="tab in ['开始', '插入', '排列']" :key="tab">{{ tab }}</span>
    </div>
    <div class="startup-canvas" :aria-busy="!failed && !error">
      <div>
        <p :role="failed || error ? 'alert' : 'status'">
          {{ error ? '在线编辑器加载失败，请重新加载。' : message || '正在准备在线编辑器…' }}
        </p>
        <ElButton v-if="error" native-type="button" @click="reload">重新加载</ElButton>
        <ElButton v-else-if="failed" native-type="button" @click="$emit('retry')">
          重新读取
        </ElButton>
      </div>
    </div>
    <footer>{{ failed || error ? '编辑器尚未就绪' : '正文、草稿与编辑工具正在准备' }}</footer>
  </section>
</template>
<script setup lang="ts">
import { ElButton } from 'element-plus'
import type { WorkspaceSnapshot } from '@aippt/protocol/types'
import AppIcon from '../ui/AppIcon.vue'

/**
 * 编辑器就绪之前占住它的位置：编辑模块还在下载、文稿还在读取，或其中一样失败了。
 * 版式与正式编辑器的页头、功能区、画布和状态栏对齐，就绪时画面不跳动。
 */
defineProps<{
  initialSnapshot?: WorkspaceSnapshot
  /** 编辑模块加载失败（由异步组件传入）：只能重新加载页面。 */
  error?: Error
  /** 文稿读取失败：可以原地重新读取。 */
  failed?: boolean
  message?: string
}>()
defineEmits<{ close: []; retry: [] }>()
function reload() {
  window.location.reload()
}
</script>
<style scoped>
.editor-startup {
  /* 与最终工作区共用网格位置，模块抵达时不挤压右侧对话，也不留下空白画布。 */
  display: contents;
}
header {
  grid-area: 1 / 1 / 2 / -1;
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 10px 20px;
  background: #fff;
  border-bottom: 1px solid #dbe3f1;
}
header button {
  flex-shrink: 0;
  border: 0;
  background: transparent;
  font-size: 18px;
  white-space: nowrap;
}
h2 {
  margin: 0;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 18px;
}
.startup-ribbon {
  /* 与正式功能区同高（页签 36px、工具区 80px 加分隔线），页签位置也对齐：就绪时画布不会下移。 */
  grid-area: 2 / 1 / 3 / -1;
  display: flex;
  align-items: flex-start;
  gap: 6px;
  height: 117px;
  padding: 0 20px;
  border-bottom: 1px solid #dbe3f1;
  background: #fff;
  color: #52647d;
}
.startup-ribbon span {
  padding: 0 20px;
  line-height: 36px;
}
.startup-canvas {
  grid-area: 3 / 1;
  display: grid;
  place-items: center;
  padding: 32px;
  background: #edf0f6;
  color: #52647d;
  text-align: center;
}
footer {
  grid-area: 4 / 1 / 5 / -1;
  padding: 4px 18px;
  border-top: 1px solid #dbe3f1;
  background: #fff;
  color: #52647d;
  font-size: 13px;
}
</style>
