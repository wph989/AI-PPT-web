<template>
  <div
    ref="history"
    v-show="shown"
    id="side-panel-AI助手"
    :role="editing ? 'tabpanel' : 'region'"
    :aria-labelledby="editing ? 'side-tab-AI助手' : undefined"
    aria-label="消息记录"
    tabindex="0"
    :class="
      cn(
        'conversation-history flex-1 min-h-0 overflow-y-auto overscroll-contain focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-ring',
        editing ? 'compact px-4 py-4' : 'px-6 py-6'
      )
    "
    @scroll="trackScroll"
  >
    <div ref="content" class="space-y-4">
      <div
        v-if="!visibleMessages.length && !loading && !messagesLoading"
        class="rounded-2xl border border-dashed border-border bg-secondary/35 p-5 text-center space-y-1"
      >
        <h2 class="text-sm font-semibold text-foreground">AI 创作助手</h2>
        <p v-if="messagesLoaded && !outgoing" class="text-xs text-muted-foreground">
          还没有对话。可以先说明这份文稿的目标、受众或想修改的具体页面。
        </p>
      </div>

      <p v-if="messagesLoading" role="status" class="text-xs text-muted-foreground">
        正在读取对话记录…
      </p>

      <Alert v-else-if="!messagesLoaded && !loading" tone="info" live-role="status" class="my-2">
        {{
          visibleMessages.length
            ? '对话记录没有更新成功，下面是上一次读到的内容。'
            : '对话记录没有读取成功。'
        }}
        <template #actions>
          <Button variant="outline" size="sm" @click="emit('refresh')">重新读取对话记录</Button>
        </template>
      </Alert>

      <ol v-if="visibleMessages.length" class="message-list space-y-3 list-none p-0 m-0">
        <li
          v-for="message in visibleMessages"
          :key="message.id"
          v-memo="[message.text, message.proposal?.status]"
          :class="
            cn(
              message.role,
              'rounded-2xl px-4 py-3 text-sm leading-relaxed transition-colors',
              message.role === 'user'
                ? 'bg-secondary/90 text-foreground ml-4'
                : 'border border-border/80 bg-card text-foreground shadow-2xs'
            )
          "
        >
          <header class="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <strong class="font-semibold text-foreground">{{ roles[message.role] }}</strong>
            <time :datetime="message.createdAt" class="text-muted-foreground tabular-nums">
              {{ formatDateTime(message.createdAt) }}
            </time>
          </header>
          <p class="m-0 whitespace-pre-wrap break-words">{{ message.text }}</p>
          <p v-if="message.proposal" class="mt-2 text-xs text-muted-foreground">
            提案状态：{{ proposalStatusNames[message.proposal.status] }}
          </p>
        </li>
      </ol>

      <ConversationOutgoingMessage
        v-if="outgoing && !messages.some((message) => message.id === outgoing?.id)"
        :text="outgoing.text"
        :sending="sending"
        :accepted="!!outgoing.id"
        :pending="pending"
      />

      <ConversationProgress
        :task="task"
        :awaiting="awaitingTask"
        :sending="sending"
        :interrupted="interrupted"
      />

      <slot />
    </div>
  </div>

  <div v-if="!atLatest && shown" class="relative h-0 z-10 flex justify-center" role="status">
    <Button
      variant="outline"
      size="sm"
      class="absolute bottom-3 rounded-full border-indigo-200 bg-card/95 text-indigo-700 shadow-md backdrop-blur-xs"
      @click="jumpToLatest"
    >
      <ArrowDown class="size-3.5" aria-hidden="true" />
      <span>{{ hasNewMessages ? '有新消息 · 查看最新' : '回到最新消息' }}</span>
    </Button>
  </div>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { ArrowDown } from '@lucide/vue'
import type { Message, Task } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import { cn } from '@/lib/utils'
import { formatDateTime } from '../shared/format'
import ConversationOutgoingMessage from './ConversationOutgoingMessage.vue'
import ConversationProgress from './ConversationProgress.vue'
import { hasMessageContent, useConversationHistory } from './use-conversation-history'
import { proposalStatusNames } from './use-proposal-application'

const props = defineProps<{
  shown: boolean
  editing: boolean
  messages: Message[]
  loading: boolean
  messagesLoading: boolean
  messagesLoaded: boolean
  outgoing: { id?: string; text: string } | null
  sending: boolean
  pending: boolean
  task: Task | null
  awaitingTask: boolean
  interrupted: boolean
}>()
const emit = defineEmits<{ refresh: [] }>()
const roles = { user: '你', assistant: '创作助手', system: '系统' }
const visibleMessages = computed(() => props.messages.filter(hasMessageContent))
const { history, content, atLatest, hasNewMessages, trackScroll, scrollToLatest, jumpToLatest } =
  useConversationHistory(
    computed(() => visibleMessages.value[visibleMessages.value.length - 1]?.id),
    computed(() => props.shown)
  )
defineExpose({ scrollToLatest })
</script>
