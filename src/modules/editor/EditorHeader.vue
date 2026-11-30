<template>
  <header class="editor-heading">
    <button
      class="editor-brand"
      type="button"
      :disabled="!!model.backReason"
      :title="model.backReason || undefined"
      aria-label="返回文稿列表"
      @click="emit('back')"
    >
      <AppIcon name="back" /><strong>页序</strong>
    </button>
    <div class="editor-title">
      <!-- 焦点在标题上时按 Esc 离开编辑器；画布里的 Esc 仍然只是取消选择。 -->
      <h2 id="editor-title" :title="model.title" tabindex="-1" @keydown.esc.prevent="emit('back')">
        {{ model.title || '文稿编辑' }}
      </h2>
      <p role="status">{{ model.status }}</p>
    </div>
    <div class="editor-actions">
      <div class="row-actions" role="group" aria-label="文稿保存">
        <ElButton
          :disabled="!!model.saveReason"
          :title="model.saveReason || undefined"
          native-type="button"
          type="primary"
          @click="emit('save', false)"
        >
          {{ model.pending ? '核对并继续保存' : '保存正文' }}
        </ElButton>
        <ElButton
          ref="versionButton"
          :disabled="!!model.versionReason"
          :title="model.versionReason || undefined"
          native-type="button"
          @click="emit('save', true)"
        >
          {{ model.versionPending ? '核对原历史保存' : '保存历史版本' }}
        </ElButton>
      </div>
      <div class="row-actions" role="group" aria-label="演示与工具">
        <!-- 放映画面由画布渲染：画布不可操作时不开放，避免只进入全屏却没有放映。 -->
        <ElButton
          :disabled="!!model.playReason"
          :title="model.playReason || '从当前页开始放映'"
          native-type="button"
          @click="emit('play')"
        >
          播放
        </ElButton>
        <ElButton
          id="editor-assistant-trigger"
          aria-label="✧ AI 助手"
          :aria-pressed="panelOpen && activePanel === 'AI助手'"
          native-type="button"
          @click="emit('panel', 'AI助手')"
        >
          <AppIcon name="magic" />AI 助手
        </ElButton>
        <ElButton
          :aria-pressed="panelOpen && activePanel === '资料'"
          native-type="button"
          @click="emit('panel', '资料')"
        >
          资料
        </ElButton>
        <ElButton
          :disabled="!!model.exportReason"
          :title="model.exportReason || '选择已保存版本，生成或下载 PPTX'"
          native-type="button"
          @click="emit('export', $event.currentTarget as HTMLElement)"
        >
          导出 PPTX
        </ElButton>
        <!-- 有检查权限时始终占位：正文有未确认编辑只置灰并说明，页头按钮不随每次输入增减。 -->
        <ElButton
          v-if="model.quality"
          :disabled="!!model.quality.reason"
          :title="model.quality.reason || '检查当前已保存版本的叙事、术语、证据与全稿一致性'"
          native-type="button"
          @click="emit('qualityCheck', $event.currentTarget as HTMLElement)"
        >
          内容检查
        </ElButton>
      </div>
    </div>
  </header>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import { ElButton } from 'element-plus'
import AppIcon from '../ui/AppIcon.vue'

type SidePanel = 'AI助手' | '对象' | '资料'

/** 编辑器页头：返回、文稿标题和保存状态、保存、演示与工具入口。只呈现并发出动作，不持有编辑状态。 */
defineProps<{
  model: {
    title: string
    /** 标题下方的一行保存状态。 */
    status: string
    /** 正文有待服务器确认的编辑：保存改为先核对原请求。 */
    pending: boolean
    /** 历史版本的原保存请求尚待核对。 */
    versionPending: boolean
    // 各入口现在不能用的原因；可用时为空。
    backReason: string
    saveReason: string
    versionReason: string
    playReason: string
    exportReason: string
    /** 内容检查入口；没有检查权限时不提供。 */
    quality: { reason: string } | null
  }
  /** 右侧辅助面板是否展开，以及展开的是哪一个：对应的入口显示为按下。 */
  panelOpen?: boolean
  activePanel?: SidePanel
}>()
const emit = defineEmits<{
  back: []
  /** history 为真表示保存历史版本。 */
  save: [history: boolean]
  play: []
  panel: [name: SidePanel]
  export: [trigger: HTMLElement]
  qualityCheck: [trigger: HTMLElement]
}>()
const versionButton = ref<InstanceType<typeof ElButton>>()
defineExpose({
  focusSaveVersion: () => (versionButton.value?.$el as HTMLElement | undefined)?.focus(),
})
</script>
<style scoped>
.editor-heading {
  grid-column: 1 / -1;
  grid-row: 1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  min-height: 64px;
  padding: 10px 20px;
  border-bottom: 1px solid #dbe3f1;
  background: #fff;
}
.editor-brand {
  flex-shrink: 0;
  border: 0;
  background: transparent;
  font-size: 18px;
  white-space: nowrap;
}
.editor-title {
  min-width: 0;
  flex: 1;
}
.editor-title h2 {
  margin: 0;
  overflow: hidden;
  font-size: 18px;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.editor-title p {
  margin: 0;
  font-size: 13px;
  color: #52647d;
}
.editor-actions {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 16px;
}
.editor-actions > .row-actions + .row-actions {
  /* 区分保存与演示工具，让高频正文保存更容易定位。 */
  border-left: 1px solid #dbe3f1;
  padding-left: 16px;
}
.editor-actions .row-actions {
  justify-content: flex-end;
}
</style>
