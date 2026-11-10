<template>
  <section class="editor-startup" aria-label="在线编辑器准备状态">
    <header>
      <button aria-label="返回文稿列表" @click="$emit('close')">
        <svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M19 12H5m5-5-5 5 5 5" />
        </svg>
        <strong>页序</strong>
      </button>
      <h2 id="editor-title">{{ initialSnapshot?.deck.title || '文稿编辑' }}</h2>
    </header>
    <div class="startup-ribbon" aria-hidden="true">
      <span v-for="tab in ['开始', '插入', '设计', '视图']" :key="tab">{{ tab }}</span>
    </div>
    <div class="startup-canvas" :aria-busy="!failed && !error">
      <div>
        <p :role="failed || error ? 'alert' : 'status'">
          {{ error ? '在线编辑器加载失败，请重新加载。' : message || '正在准备在线编辑器…' }}
        </p>
        <button v-if="error" @click="reload">重新加载</button>
        <button v-else-if="failed" @click="$emit('retry')">重新读取</button>
      </div>
    </div>
    <footer>{{ failed || error ? '编辑器尚未就绪' : '正文、草稿与编辑工具正在准备' }}</footer>
  </section>
</template>
<script setup lang="ts">
import type { WorkspaceSnapshot } from '@aippt/protocol/types'
defineProps<{
  initialSnapshot?: WorkspaceSnapshot
  error?: Error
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
  gap: 24px;
  padding: 10px 24px;
  background: #fff;
  border-bottom: 1px solid #dbe3f1;
}
header button {
  border: 0;
  font-size: 18px;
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
  grid-area: 2 / 1 / 3 / -1;
  display: flex;
  align-items: flex-start;
  gap: 32px;
  padding: 16px 32px;
  border-bottom: 1px solid #dbe3f1;
  background: #fff;
  color: #52647d;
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
