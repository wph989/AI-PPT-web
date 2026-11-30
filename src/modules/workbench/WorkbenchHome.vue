<template>
  <section class="design-page workbench-home" aria-labelledby="workbench-title">
    <PageHeader
      id="workbench-title"
      title="创作工作台"
      description="从一个想法开始，或继续打磨你的演示文稿。"
    />
    <SurfaceCard
      as="section"
      variant="resource"
      class="creation-workspace"
      aria-label="创建演示文稿"
    >
      <div class="creation-mode-row">
        <h2>开始一份新演示</h2>
        <ElTabs v-model="creationMode" class="creation-mode-tabs">
          <ElTabPane name="ai"
            ><template #label><AppIcon name="magic" />AI 创作</template></ElTabPane
          >
          <ElTabPane name="blank"
            ><template #label><AppIcon name="file" />空白文稿</template></ElTabPane
          >
          <ElTabPane name="import"
            ><template #label><AppIcon name="upload" />导入 PPTX</template></ElTabPane
          >
        </ElTabs>
      </div>
      <TopicCreationForm
        v-show="creationMode === 'ai'"
        ref="topicForm"
        @open="emit('open', $event)"
        @browse-templates="emit('navigate', 'templates')"
      />
      <div v-show="creationMode === 'blank'" class="creation-alternative">
        <AppIcon name="file" />
        <div>
          <h3>从一张空白画布开始</h3>
          <p class="muted">创建文稿后，在 PPTist 中编辑页面、文字、图表和图片。</p>
          <ElButton type="primary" :disabled="!canCreateDeck" @click="emit('createBlank', $event)"
            >创建空白文稿<AppIcon name="arrow"
          /></ElButton>
          <p v-if="!canCreateDeck" class="blocked-reason">{{ createBlocked }}</p>
        </div>
      </div>
      <div v-show="creationMode === 'import'" class="creation-alternative">
        <AppIcon name="upload" />
        <div>
          <h3>继续完善已有演示</h3>
          <p class="muted">上传 .pptx 文件，检查导入结果后保存到你的文稿。</p>
          <ElButton type="primary" :disabled="!canCreateDeck" @click="emit('chooseImport', $event)"
            >选择 PPTX 文件</ElButton
          >
          <p v-if="!canCreateDeck" class="blocked-reason">{{ createBlocked }}</p>
        </div>
      </div>
    </SurfaceCard>
    <section class="recent-section" aria-labelledby="recent-title">
      <DeckOverview recent @open="emit('open', $event)"
        ><template #heading><h2 id="recent-title">最近文稿</h2></template
        ><template #browse
          ><ElButton link @click="emit('navigate', 'library')"
            >查看全部<AppIcon name="arrow" /></ElButton></template
      ></DeckOverview>
    </section>
  </section>
</template>
<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { ElButton, ElTabPane, ElTabs } from 'element-plus'
import { useSession } from '../identity/session'
import AppIcon from '../ui/AppIcon.vue'
import PageHeader from '../ui/PageHeader.vue'
import SurfaceCard from '../ui/SurfaceCard.vue'
import DeckOverview from './DeckOverview.vue'
import TopicCreationForm from './TopicCreationForm.vue'

/** 创作工作台首页：三种新建方式（AI 创作、空白文稿、导入 PPTX）和最近文稿。 */
const emit = defineEmits<{
  createBlank: [event: MouseEvent]
  chooseImport: [event: MouseEvent]
  navigate: [view: 'library' | 'templates']
  open: [deckId: string]
}>()
const session = useSession()
const canCreateDeck = computed(() => !!session.me?.personalActions.includes('deck.create'))
const createBlocked = '当前账号没有创建文稿的权限，请联系工作区管理员。'

const creationMode = ref('ai')
const topicForm = ref<InstanceType<typeof TopicCreationForm>>()
defineExpose({
  /** 全局的“AI 创作”入口：切到 AI 表单并把焦点交给主题输入框，已写的主题保留。 */
  async focusAiCreation() {
    creationMode.value = 'ai'
    // 表单显示出来之后输入框才能取得焦点。
    await nextTick()
    topicForm.value?.focus()
  },
})
</script>
<style scoped>
.creation-mode-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding: 14px 28px 0;
}
.creation-mode-row h2 {
  margin: 0;
}
.creation-mode-tabs {
  flex-shrink: 0;
}
.creation-mode-tabs :deep(.el-tabs__header) {
  margin: 0;
}
.creation-mode-tabs :deep(.el-tabs__item) {
  height: 44px;
  gap: 8px;
}
/* 页签只用来切换新建方式，三种方式的内容在页签条下方按所选方式显示。 */
.creation-mode-tabs :deep(.el-tabs__content) {
  display: none;
}
.creation-alternative {
  display: flex;
  align-items: flex-start;
  gap: 24px;
  min-height: 220px;
  padding: 36px 28px;
}
.creation-alternative > .app-icon {
  width: 42px;
  height: 42px;
  color: var(--ui-brand);
}
/* 与卡片标题同级的区块标题字号。 */
.creation-alternative h3 {
  margin: 0 0 12px;
  font-size: 21px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.creation-alternative .el-button {
  margin-top: 18px;
}
.blocked-reason {
  margin: 12px 0 0;
  color: var(--ui-muted);
  font-size: 13px;
}
.recent-section {
  margin-top: 34px;
}
</style>
