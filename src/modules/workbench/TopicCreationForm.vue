<template>
  <div class="creation-form">
    <label class="sr-only" for="creation-topic">演示主题</label>
    <ElInput
      id="creation-topic"
      ref="topicInput"
      v-model="topic"
      type="textarea"
      :autosize="{ minRows: 3, maxRows: 6 }"
      :disabled="topicLocked"
      maxlength="20000"
      placeholder="例如：为管理团队制作一份季度经营汇报，围绕业务进展、关键问题和下一步计划展开。"
    />
    <div class="suggestions" role="group" aria-label="创作示例">
      <span>快速填入</span
      ><ElButton
        v-for="suggestion in suggestions"
        :key="suggestion"
        text
        :disabled="!canSuggest"
        :title="canSuggest || topicLocked ? undefined : '主题里已有输入内容，清空后才能快速填入'"
        @click="fill(suggestion)"
        >{{ suggestion }}</ElButton
      >
    </div>
    <div v-if="pending?.sourceConflict" class="design-notice" role="status">
      <p>当前文稿已有不同的来源设置，请核对后确认是否使用本次选择。</p>
      <p v-if="conflictPolicy">
        当前范围：{{ conflictPolicy.knowledgeBaseIds.length }} 个知识库、{{
          conflictPolicy.sourceVersionIds.length
        }}
        个资料版本；{{ conflictPolicy.mode === 'mixed' ? '允许联网来源' : '仅使用所选资料' }}。
      </p>
    </div>
    <ElAlert v-if="error" :title="error" type="error" :closable="false" show-icon role="alert" />
    <p v-if="pending" role="status" class="muted">原请求尚未确认，核对将复用原文稿身份。</p>
    <p v-if="pending?.sourceRejected" role="status">
      所选资料未被接受，可重新选择或移除；已创建的文稿会继续复用。
    </p>
    <div class="creation-submit-row">
      <div class="creation-resources" role="group" aria-label="创作资料与模板">
        <ElButton
          class="source-picker-button"
          :aria-label="'＋ 添加资料或知识库' + (sourceCount ? '（已选 ' + sourceCount + '）' : '')"
          :disabled="sourcesLocked || !canChooseSources"
          aria-haspopup="dialog"
          @click="openSources"
          ><AppIcon name="plus" />添加资料或知识库</ElButton
        >
        <div v-if="sourceCount" class="selected-sources">
          <span role="status"
            ><ElTag effect="plain">{{ libraries.length }} 个知识库</ElTag
            ><ElTag effect="plain">{{ attachments.length }} 个资料版本</ElTag></span
          ><ElButton link :disabled="sourcesLocked" @click="creation.clearSources"
            >移除全部资料</ElButton
          >
        </div>
        <TemplateEntry @browse="emit('browseTemplates')" />
      </div>
      <ElButton
        type="primary"
        size="large"
        :loading="busy"
        :disabled="!canStart"
        aria-describedby="creation-availability"
        @click="creation.start"
        >{{
          busy
            ? '正在受理…'
            : pending?.sourceConflict
              ? '确认使用所选资料范围'
              : pending
                ? '核对原创作请求'
                : '进入创作'
        }}<AppIcon name="arrow"
      /></ElButton>
    </div>
    <p id="creation-availability" class="availability">
      {{
        canCreate
          ? '先进入文稿工作区，再确认生成要求。'
          : '当前账号尚未获得完整创作权限，请联系工作区管理员。'
      }}{{ canSaveSources ? '' : '保存资料范围需要文稿编辑和来源读取权限。' }}
    </p>
    <p v-if="!canChooseSources" class="resource-hint">选择资料需要知识库、资料与资产读取权限。</p>
    <SourceSelectionDialog
      v-if="sourceOpen"
      v-model:attachments="attachments"
      v-model:libraries="libraries"
      :disabled="sourcesLocked"
      :trigger="sourceTrigger"
      @close="sourceOpen = false"
    />
  </div>
</template>
<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { ElAlert, ElButton, ElInput, ElTag } from 'element-plus'
import AppIcon from '../ui/AppIcon.vue'
import SourceSelectionDialog from './SourceSelectionDialog.vue'
import TemplateEntry from './TemplateEntry.vue'
import { useTopicCreation } from './use-topic-creation'

/**
 * 工作台的 AI 创作表单：写下主题、选好资料，进入文稿会话。
 * 建稿、保存资料范围和交接会话的过程在 use-topic-creation；这里只负责表单本身。
 */
const emit = defineEmits<{ open: [deckId: string]; browseTemplates: [] }>()
const creation = useTopicCreation((deckId) => emit('open', deckId))
const {
  topic,
  attachments,
  libraries,
  pending,
  busy,
  error,
  conflictPolicy,
  canCreate,
  canChooseSources,
  canSaveSources,
  sourceCount,
  topicLocked,
  sourcesLocked,
  canStart,
} = creation

const topicInput = ref<InstanceType<typeof ElInput>>()
defineExpose({
  /** 把焦点交给主题输入框。 */
  focus: () => topicInput.value?.focus(),
})

const suggestions = ['品牌策略', '产品发布', '工作汇报']
// 建议词会整段替换主题：只在主题为空或仍是某个建议词时可用，不覆盖用户自己写的内容。
const canSuggest = computed(
  () => !topicLocked.value && (!topic.value.trim() || suggestions.includes(topic.value))
)
function fill(suggestion: string) {
  if (!canSuggest.value) return
  topic.value = suggestion
  topicInput.value?.focus()
}

const sourceOpen = ref(false),
  sourceTrigger = shallowRef<HTMLElement | null>(null)
function openSources(event: MouseEvent) {
  if (sourcesLocked.value || !canChooseSources.value) return
  sourceTrigger.value = event.currentTarget as HTMLElement
  sourceOpen.value = true
}
// 读取权限被撤销后不能留着仍可浏览资料的窗口。
watch(canChooseSources, (allowed) => {
  if (!allowed) sourceOpen.value = false
})
</script>
<style scoped>
.creation-form {
  min-width: 0;
  padding: 14px 28px 24px;
}
.creation-form :deep(.el-textarea__inner) {
  padding: 15px 16px;
  font-size: 16px;
  line-height: 1.8;
  background: #fcfdff;
}
.suggestions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 8px;
  margin-top: 10px;
  color: var(--ui-muted);
  font-size: 13px;
}
.suggestions .el-button {
  padding: 7px 9px;
  font-size: 13px;
}
.creation-submit-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  flex-wrap: wrap;
  margin-top: 16px;
}
.availability {
  margin: 14px 0 0;
  color: var(--ui-muted);
  font-size: 13px;
  line-height: 1.7;
}
.creation-resources {
  display: flex;
  flex: 1;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  min-width: 0;
}
.source-picker-button {
  width: auto;
}
.resource-hint {
  margin: 8px 0 0;
  color: var(--ui-muted);
  font-size: 13px;
  line-height: 1.8;
}
.selected-sources,
.selected-sources > span {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
</style>
