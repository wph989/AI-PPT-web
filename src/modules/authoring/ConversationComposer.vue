<template>
  <div
    :class="
      cn(
        'conversation-composer flex flex-[0_1_auto] min-h-0 max-h-full flex-col',
        compact
          ? 'compact border-t border-border bg-secondary px-3.5 py-3'
          : 'bg-background px-[var(--workspace-gutter)] pb-5 pt-2'
      )
    "
  >
    <form
      :class="cn('flex flex-col min-h-0 w-full gap-2.5', !compact && 'mx-auto max-w-[740px]')"
      @submit.prevent.self="emit('send')"
    >
      <div class="composer-options min-h-0 overflow-y-auto overscroll-contain space-y-2">
        <div class="flex flex-wrap items-center gap-2">
          <Button
            id="conversation-knowledge-trigger"
            variant="outline"
            size="sm"
            class="max-w-full whitespace-normal text-left"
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

        <Accordion v-model="optionsOpen" class="message-options border-border bg-secondary/55">
          <AccordionItem value="attachments">
            <template #title>
              <span class="text-xs font-medium text-foreground">
                {{ translate('消息附件')
                }}<span v-if="attachments.length">
                  {{ translate('attachments.count', { count: attachments.length }) }}</span
                >
              </span>
            </template>
            <ConversationAttachments
              :model-value="attachments"
              :disabled="locked"
              @update:model-value="emit('update:attachments', $event)"
            />
          </AccordionItem>
        </Accordion>
      </div>

      <div
        :class="
          cn(
            'rounded-2xl border border-input bg-card p-2.5 focus-within:border-primary/70 focus-within:ring-[3px] focus-within:ring-primary/12 transition-[border-color,box-shadow] duration-[160ms] ease-[var(--ease-apple)] space-y-2',
            !compact && 'shadow-[0_4px_20px_rgba(0,0,0,0.06),0_1px_3px_rgba(0,0,0,0.04)]'
          )
        "
      >
        <label for="conversation-input" class="sr-only">{{ translate('消息') }}</label>
        <Textarea
          id="conversation-input"
          v-model="draftText"
          class="composer-input border-0 bg-transparent p-1.5 shadow-none hover:border-0 focus-visible:ring-0 focus-visible:border-0 disabled:bg-transparent"
          :rows="compact ? 3 : 3"
          :maxlength="20000"
          :disabled="locked"
          :placeholder="translate('告诉我你想做什么，例如：用所选知识库生成一份产品介绍PPT')"
          @keydown="keydown"
        />
        <div
          class="flex flex-wrap items-center justify-between gap-2 px-1 pt-1.5 border-t border-border/75"
        >
          <span class="text-supporting text-muted-foreground">{{
            translate('Enter 发送 · Shift+Enter 换行')
          }}</span>
          <div class="flex items-center gap-2">
            <span v-if="!canWrite" class="text-xs text-muted-foreground">
              {{ translate('当前账号没有创作或模型使用权限。') }}
            </span>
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
              type="submit"
              size="sm"
              :loading="sending"
              :disabled="sending || loading || !canWrite || !draft.trim() || awaitingTask"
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
      </div>
    </form>
  </div>
</template>
<script setup lang="ts">
import { translate } from './messages'

import { computed, ref } from 'vue'
import Accordion from '@/components/ui/Accordion.vue'
import AccordionItem from '@/components/ui/AccordionItem.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Textarea from '@/components/ui/Textarea.vue'
import { cn } from '@/lib/utils'
import AppIcon from '../ui/AppIcon.vue'
import ConversationAttachments from './ConversationAttachments.vue'
import type { ConversationAttachment } from './conversation-attachments'
import type { TemplateSelection } from './conversation-recovery'

const props = defineProps<{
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
  'update:draft': [string]
  'update:attachments': [ConversationAttachment[]]
  send: []
  retry: []
  openKnowledge: []
  clearTemplate: []
}>()
const locked = computed(() => props.pending || props.sending)
const optionsOpen = ref<string[]>([])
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
