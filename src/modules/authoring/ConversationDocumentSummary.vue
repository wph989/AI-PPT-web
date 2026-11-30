<template>
  <SurfaceCard
    as="aside"
    :class="['document-summary', { docked: editorOpen }]"
    aria-label="当前文稿"
  >
    <h2>当前文稿</h2>
    <p class="muted">
      {{ model.slideOrder.length }} 页 · 内容修订 {{ model.contentRevision }} ·
      {{ editable ? '可编辑' : '正文只读' }}
    </p>
    <div v-if="!editorOpen" class="row-actions context-actions">
      <ElButton
        v-if="canEditDocument"
        :disabled="sendingLocked || !editable"
        @click="emit('changeTemplate', $event.currentTarget as HTMLElement)"
      >
        更换模板
      </ElButton>
      <ElButton :disabled="loading" @click="emit('refresh')">刷新会话</ElButton>
    </div>
    <ElTabs v-model="activeTab" class="context-tabs" aria-label="文稿资料定位"
      ><ElTabPane label="页面概览" name="pages" /><ElTabPane
        label="简报与大纲"
        name="brief" /><ElTabPane label="资料来源" name="sources"
    /></ElTabs>
    <!-- 每个任务一份草稿面板：换任务时重建，上一轮的转换结果和待核对请求不会串到新任务。 -->
    <PageDraftPanel
      v-if="
        task?.capability === 'agent.execute' &&
        taskWorkspaceId !== undefined &&
        (task.progress.pageProgress || task.waitReason === 'frontend_conversion')
      "
      :key="task.id"
      :deck-id="deckId"
      :task="task"
      :workspace-id="taskWorkspaceId ?? undefined"
    />
    <!-- 页签之间用 v-show 切换：未保存的简报、大纲草稿和来源选择在切走后仍然保留。 -->
    <div v-show="activeTab === 'brief'" class="context-section">
      <BriefOutlinePanel
        :deck-id="deckId"
        :readonly="!editable"
        :revision="snapshot.deck.revision"
        @changed="emit('refresh')"
      />
    </div>
    <details v-show="activeTab === 'pages'" class="context-section page-overview" open>
      <summary>页面概览 · {{ model.slideOrder.length }} 页</summary>
      <ol class="page-list">
        <li v-for="(id, index) in model.slideOrder" :key="id">
          <strong>第 {{ index + 1 }} 页</strong>
          <p>{{ pageSummaries.get(id) || '当前页没有文本内容' }}</p>
        </li>
      </ol>
      <p v-if="!model.slideOrder.length" class="muted">正文尚无页面。</p>
    </details>
    <div v-show="activeTab === 'sources'" class="context-section">
      <!-- 知识库选择抽屉打开期间卸下这里的来源面板，同一份来源设置不会有两处同时编辑。 -->
      <SourcePolicyPanel
        v-if="!knowledgePickerOpen"
        :deck-id="deckId"
        :image-target="imageTarget"
        @changed="emit('refresh')"
      />
      <CitationPanel
        v-if="sourcesShown"
        :deck-id="deckId"
        :revision="snapshot.deck.revision"
        :workspace-id="taskWorkspaceId ?? undefined"
      />
    </div>
  </SurfaceCard>
</template>
<script setup lang="ts">
import { computed, defineAsyncComponent } from 'vue'
import { ElButton, ElTabPane, ElTabs } from 'element-plus'
import type { Task, WorkspaceSnapshot } from '@aippt/protocol/types'
import SurfaceCard from '../ui/SurfaceCard.vue'
import BriefOutlinePanel from './BriefOutlinePanel.vue'
import { pageTexts } from './page-text'

// 草稿转换与渲染只在实际页面任务中加载，普通问答不承担编辑器渲染依赖。
const PageDraftPanel = defineAsyncComponent(() => import('./PageDraftPanel.vue'))
const SourcePolicyPanel = defineAsyncComponent(() => import('../knowledge/SourcePolicyPanel.vue'))
const CitationPanel = defineAsyncComponent(() => import('../knowledge/CitationPanel.vue'))

// 当前文稿的资料：页面概览、简报与大纲、资料来源，以及进行中任务交付的页面草稿。
const props = defineProps<{
  deckId: string
  snapshot: WorkspaceSnapshot
  /** 当前资料页签；图片工具会从编辑器把它切到“资料来源”。 */
  tab: string
  /** 编辑状态下停靠在右侧“资料”页签里，不再显示独立卡片外观和会话级操作。 */
  editorOpen: boolean
  /** 资料区域当前可见；不可见时不挂载引用面板。 */
  sourcesShown: boolean
  task: Task | null
  /** undefined表示任务的资源范围尚未核对，此时不读取页面草稿。 */
  taskWorkspaceId: string | null | undefined
  canEditDocument: boolean
  /** 正在发送或上次消息待核对：暂不能发起模板更换。 */
  sendingLocked: boolean
  loading: boolean
  knowledgePickerOpen: boolean
  imageTarget?: { slideId: string; elementId: string; altText: string }
}>()
const emit = defineEmits<{
  'update:tab': [string]
  refresh: []
  changeTemplate: [trigger: HTMLElement]
}>()
const activeTab = computed({
  get: () => props.tab,
  set: (value: string) => emit('update:tab', value),
})
const model = computed(() => props.snapshot.documentModel)
const editable = computed(() => props.snapshot.writeControl.mode === 'editable')
// 页面概览的文本按正文各算一次，其余状态变化引起的重绘不逐页重算。
const pageSummaries = computed(() => pageTexts(model.value))
</script>
<style scoped>
.document-summary {
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  margin: 0;
  padding: 20px;
}
.document-summary.docked {
  padding: 12px 0;
  border: 0;
}
.context-actions button {
  min-height: 34px;
  padding: 5px 10px;
  font-size: 14px;
}
.context-tabs {
  margin-top: 14px;
}
.context-section {
  padding: 10px 0;
  scroll-margin-top: 16px;
}
/* 嵌入的来源面板不再各带一层卡片外观。 */
.document-summary :deep(.source-policy-panel),
.document-summary :deep(.citation-panel) {
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
}
.document-summary :deep(.citation-panel) {
  margin-top: 18px;
}
.page-overview > summary {
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
}
.page-list {
  list-style: none;
  padding: 0;
  margin: 20px 0;
}
.page-list li {
  padding: 12px 0;
  margin: 0;
  border-bottom: 1px solid #edf0f6;
}
.page-list p {
  margin-bottom: 0;
  color: #52647d;
  font-size: 14px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
