<template>
  <div class="p-4 sm:p-5 space-y-3">
    <label class="sr-only" for="creation-topic">演示主题</label>
    <Textarea
      id="creation-topic"
      ref="topicInput"
      v-model="topic"
      :rows="3"
      :autosize="{ minRows: 3, maxRows: 7 }"
      :disabled="topicLocked"
      :maxlength="20000"
      class="border-0 bg-transparent px-1 py-1 text-[16px] leading-relaxed shadow-none hover:border-0 focus-visible:ring-0 focus-visible:border-0 disabled:bg-transparent"
      placeholder="输入演讲主题、目标受众与核心要点，或直接粘贴已有大纲（例如：2026 智能知识引擎商业化落地汇报）…"
    />

    <Alert v-if="pending?.sourceConflict" tone="warning" live-role="status" class="my-2">
      <p>当前文稿已有不同的来源设置，请核对后确认是否使用本次选择。</p>
      <p v-if="conflictPolicy" class="mt-1">
        当前范围：{{ conflictPolicy.knowledgeBaseIds.length }} 个知识库、{{
          conflictPolicy.sourceVersionIds.length
        }}
        个资料版本；{{ conflictPolicy.mode === 'mixed' ? '允许联网来源' : '仅使用所选资料' }}。
      </p>
    </Alert>

    <Alert v-if="error" tone="error" live-role="alert" class="my-2">
      {{ error }}
    </Alert>

    <Alert v-if="pending" tone="info" live-role="status" class="my-2">
      上次创作请求结果尚未确认，点击右侧按钮将复用原身份核对。
    </Alert>

    <p v-if="pending?.sourceRejected" class="text-xs text-muted-foreground" role="status">
      所选资料未被接受，可重新选择或移除；已创建的文稿会继续复用。
    </p>

    <div class="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-border/70">
      <div
        class="flex flex-wrap items-center gap-1.5 min-w-0"
        role="group"
        aria-label="创作资料与起步方式"
      >
        <Button
          variant="outline"
          size="sm"
          class="source-picker-button"
          :aria-label="'＋ 添加资料或知识库' + (sourceCount ? '（已选 ' + sourceCount + '）' : '')"
          :disabled="sourcesLocked || !canChooseSources"
          aria-haspopup="dialog"
          @click="openSources"
        >
          <AppIcon name="plus" />
          挂接资料
        </Button>

        <div v-if="sourceCount" class="flex flex-wrap items-center gap-1.5">
          <span role="status" class="inline-flex items-center gap-1 tabular-nums">
            <Badge tone="brand" effect="outline">{{ libraries.length }} 个知识库</Badge>
            <Badge tone="brand" effect="outline">{{ attachments.length }} 份资料</Badge>
          </span>
          <Button variant="link" size="sm" :disabled="sourcesLocked" @click="creation.clearSources">
            清空
          </Button>
        </div>

        <TemplateEntry @browse="emit('browseTemplates')" />
        <slot name="extra-actions" />
      </div>

      <div class="flex items-center gap-3 shrink-0">
        <span v-if="!canCreate" class="text-xs text-muted-foreground">需要创建文稿权限</span>
        <Button
          size="default"
          :loading="busy"
          :disabled="!canStart"
          aria-describedby="creation-availability"
          @click="creation.start"
        >
          {{
            busy
              ? '正在进入工作室…'
              : pending?.sourceConflict
                ? '确认资料并继续'
                : pending
                  ? '核对上次创作'
                  : '开始创作'
          }}
          <AppIcon name="arrow" />
        </Button>
      </div>
    </div>

    <p v-if="!canChooseSources" class="text-xs text-muted-foreground">
      选择资料需要知识库与文档读取权限。
    </p>
    <p id="creation-availability" class="sr-only">
      {{ canCreate ? '输入主题后直接进入一体化的画布创作工作室。' : '当前账号没有创建文稿权限。' }}
    </p>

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
import { ref, shallowRef, watch } from 'vue'
import Alert from '@/components/ui/Alert.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Textarea from '@/components/ui/Textarea.vue'
import AppIcon from '../ui/AppIcon.vue'
import SourceSelectionDialog from './SourceSelectionDialog.vue'
import TemplateEntry from './TemplateEntry.vue'
import { useTopicCreation } from './use-topic-creation'

/**
 * 极简焦点创作条：输入主题/粘贴大纲 + 一行顺手挂接资料与选模板，一键进入工作室。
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
  sourceCount,
  topicLocked,
  sourcesLocked,
  canStart,
} = creation

const topicInput = ref<InstanceType<typeof Textarea>>()
defineExpose({
  /** 把焦点交给主题输入框。 */
  focus: () => topicInput.value?.focus(),
})

const sourceOpen = ref(false),
  sourceTrigger = shallowRef<HTMLElement | null>(null)

function openSources(event: MouseEvent) {
  if (sourcesLocked.value || !canChooseSources.value) return
  sourceTrigger.value = event.currentTarget as HTMLElement
  sourceOpen.value = true
}
watch(canChooseSources, (allowed) => {
  if (!allowed) sourceOpen.value = false
})
</script>
