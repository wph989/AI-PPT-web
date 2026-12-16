<template>
  <div
    :class="
      cn(
        'conversation-composer flex flex-[0_1_auto] min-h-0 max-h-full flex-col',
        compact
          ? 'compact border-t border-border bg-secondary px-3 py-2.5'
          : 'bg-gradient-to-t from-card via-card/95 to-transparent px-[var(--workspace-gutter)] pb-5 pt-3'
      )
    "
  >
    <form
      :class="cn('flex flex-col min-h-0 w-full gap-2', !compact && 'mx-auto max-w-[740px]')"
      @submit.prevent.self="emit('send')"
    >
      <div
        v-show="attachmentsOpen || templateSelection"
        class="min-h-0 overflow-y-auto overscroll-contain space-y-2"
      >
        <div
          v-show="attachmentsOpen"
          :id="attachmentsId"
          ref="attachmentsPanel"
          tabindex="-1"
          class="composer-options focus:outline-none max-h-[32vh] overflow-y-auto rounded-lg border border-border bg-card p-3"
        >
          <ConversationAttachments
            v-if="attachmentsVisited"
            :model-value="attachments"
            :disabled="locked"
            initially-open
            @update:model-value="emit('update:attachments', $event)"
          />
        </div>
        <span
          v-if="templateSelection"
          class="inline-flex items-center gap-1.5 text-xs text-muted-foreground"
          role="status"
        >
          <Badge tone="brand" effect="outline">
            {{ translate('待应用模板 ·') }}
            {{ templateSelection.workspaceId ? translate('团队模板') : translate('个人模板') }}
          </Badge>
          <Button variant="link" size="sm" :disabled="locked" @click="emit('clearTemplate')">
            {{ translate('清除') }}
          </Button>
        </span>
      </div>
      <div
        :class="
          cn(
            'rounded-2xl border border-input bg-card p-3 focus-within:border-primary focus-within:ring-[3px] focus-within:ring-primary/12 space-y-2 transition-[border-color,box-shadow] duration-[160ms]',
            !compact && 'shadow-[var(--shadow-bento)]'
          )
        "
      >
        <div
          v-if="compact || pageId"
          class="flex flex-wrap gap-1 items-center"
          role="group"
          :aria-label="translate('scope.label')"
        >
          <Button
            size="sm"
            :variant="pageId ? 'ghost' : 'secondary'"
            :aria-pressed="!pageId"
            :disabled="locked"
            @click="emit('update:pageId', undefined)"
            >{{ translate('scope.deck') }}</Button
          >
          <Button
            v-if="pageId"
            size="sm"
            variant="secondary"
            aria-pressed="true"
            :disabled="locked"
            @click="emit('update:pageId', pageId)"
            >{{
              pageNumber
                ? translate('scope.page', { page: pageNumber })
                : translate('scope.missing')
            }}</Button
          >
          <Button
            v-if="compact && (!pageId || currentPage !== pageId)"
            size="sm"
            variant="ghost"
            aria-pressed="false"
            :disabled="locked || unsettled || !currentPage || !!templateSelection"
            @click="emit('update:pageId', currentPage)"
            >{{ translate('scope.current') }}</Button
          >
        </div>
        <p
          v-if="scopeError && !pending"
          role="status"
          class="text-supporting text-muted-foreground"
        >
          {{ scopeError }}
        </p>
        <label for="conversation-input" class="sr-only">{{ translate('消息') }}</label>
        <Textarea
          id="conversation-input"
          v-model="draftText"
          class="composer-input border-0 bg-transparent p-1.5 shadow-none hover:border-0 focus-visible:ring-0 focus-visible:border-0 disabled:bg-transparent"
          :rows="2"
          :autosize="{ minRows: 2, maxRows: compact ? 5 : 7 }"
          :maxlength="20000"
          :disabled="locked"
          :placeholder="translate('描述创作或修改要求…')"
          :aria-describedby="shortcutId"
          @keydown="keydown"
        />
        <div
          class="flex flex-wrap items-center justify-between gap-1 border-t border-border/75 pt-2"
        >
          <!-- 侧栏给发送操作留出一行内的空间，已选数量或长译文仍允许自然换行。 -->
          <div class="flex min-w-0 flex-wrap items-center gap-1">
            <Button
              id="conversation-knowledge-trigger"
              variant="ghost"
              size="sm"
              :class="cn('max-w-full whitespace-normal text-left', compact && 'px-1.5')"
              :disabled="locked || !canEditDocument || taskRunning"
              :title="
                taskRunning
                  ? translate('本轮正在使用已选来源，完成后可更改知识库')
                  : translate('选择生成PPT时使用的知识库')
              "
              @click="emit('openKnowledge')"
            >
              <AppIcon name="book" />
              <span :key="knowledgeCount" class="studio-status-text">{{
                knowledgeCount
                  ? translate('知识库 · 已选 {value1} 个', { value1: knowledgeCount })
                  : translate('选择知识库')
              }}</span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              :class="compact ? 'px-1.5' : undefined"
              :disabled="locked"
              :aria-expanded="attachmentsOpen"
              :aria-controls="attachmentsId"
              @click="toggleAttachments"
            >
              <AppIcon name="plus" /><span>{{ translate('消息附件') }}</span
              ><span v-if="attachments.length" class="tabular-nums">{{ attachments.length }}</span>
            </Button>
          </div>
          <div class="ml-auto flex items-center gap-2">
            <Button
              v-if="pending"
              size="sm"
              :disabled="sending || !canWrite"
              @click="emit('retry')"
            >
              {{ translate('核对上次消息') }}
            </Button>
            <Button
              v-else
              pill
              type="submit"
              size="sm"
              :loading="sending"
              :disabled="
                sending ||
                loading ||
                !canWrite ||
                !!scopeError ||
                (!draft.trim() && !templateSelection) ||
                awaitingTask
              "
              :title="awaitingTask ? translate('正在核对创作任务，完成后可以继续发送') : undefined"
            >
              {{
                sending
                  ? translate('正在发送…')
                  : taskRunning
                    ? translate('追加要求')
                    : translate('发送消息')
              }}
            </Button>
          </div>
        </div>
        <p :id="shortcutId" :class="compact ? 'sr-only' : 'text-supporting text-muted-foreground'">
          {{ translate('Enter 发送 · Shift+Enter 换行') }}
        </p>
        <p v-if="!canWrite" class="text-supporting text-muted-foreground">
          {{ translate('当前账号没有创作或模型使用权限。') }}
        </p>
      </div>
    </form>
  </div>
</template>
<script setup lang="ts">
import { translate } from './messages'

import { computed, nextTick, ref, useId } from 'vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Textarea from '@/components/ui/Textarea.vue'
import { cn } from '@/lib/utils'
import AppIcon from '../ui/AppIcon.vue'
import ConversationAttachments from './ConversationAttachments.vue'
import type { ConversationAttachment } from './conversation-attachments'
import type { TemplateSelection } from './conversation-recovery'

const props = defineProps<{
  pageId?: string
  currentPage?: string
  pageNumber: number
  unsettled: boolean
  draft: string
  attachments: ConversationAttachment[]
  compact: boolean
  pending: boolean
  sending: boolean
  loading: boolean
  canWrite: boolean
  canEditDocument: boolean
  taskRunning: boolean
  awaitingTask: boolean
  knowledgeCount: number
  templateSelection: TemplateSelection | null
}>()
const emit = defineEmits<{
  'update:pageId': [string | undefined]
  'update:draft': [string]
  'update:attachments': [ConversationAttachment[]]
  send: []
  retry: []
  openKnowledge: []
  clearTemplate: []
}>()
const locked = computed(() => props.pending || props.sending)
const scopeError = computed(() => {
  if (!props.pageId) return ''
  if (props.templateSelection) return translate('scope.template')
  return props.unsettled || !props.pageNumber ? translate('scope.unavailable') : ''
})
// 选择区首次展开才读取，之后仅隐藏，保留上传与核对状态。
const attachmentsOpen = ref(false),
  attachmentsVisited = ref(false)
const attachmentsId = useId(),
  shortcutId = useId()
const attachmentsPanel = ref<HTMLElement>()
async function toggleAttachments() {
  attachmentsVisited.value = true
  attachmentsOpen.value = !attachmentsOpen.value
  // 展开后先把焦点交给选择区，Tab可以按内容顺序进入首个可用控件。
  if (attachmentsOpen.value) {
    await nextTick()
    attachmentsPanel.value?.focus()
  }
}
const draftText = computed({
  get: () => props.draft,
  set: (value) => emit('update:draft', value),
})

/** 遵循现代 IME 输入法规范：中文输入法组词期间（含 Safari 229 回退）Enter 不发送。 */
function keydown(event: KeyboardEvent) {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  if (!props.sending && !props.loading) emit('send')
}
</script>
