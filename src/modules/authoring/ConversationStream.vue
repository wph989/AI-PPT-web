<template>
  <div
    ref="history"
    v-show="shown"
    id="side-panel-AI助手"
    :role="editing ? 'tabpanel' : 'region'"
    :aria-labelledby="editing ? 'side-tab-AI助手' : undefined"
    :aria-label="translate('消息记录')"
    tabindex="0"
    :class="
      cn(
        'conversation-history flex-1 min-h-0 overflow-y-auto overscroll-contain focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-ring',
        editing ? 'compact px-4 py-4' : 'px-[var(--workspace-gutter)] py-6'
      )
    "
    @scroll="trackScroll"
  >
    <div ref="content" :class="cn('space-y-5', !editing && 'mx-auto w-full max-w-[740px]')">
      <div
        v-if="!visibleMessages.length && !loading && !messagesLoading"
        class="rounded-xl border border-dashed border-border bg-secondary/60 px-5 py-6 text-center space-y-1.5"
      >
        <h2 class="text-[15px] font-semibold text-foreground">{{ translate('AI 创作助手') }}</h2>
        <p v-if="messagesLoaded && !outgoing" class="text-[13px] text-muted-foreground">
          {{ translate('描述你想创建或修改的内容。') }}
        </p>
      </div>

      <p v-if="messagesLoading" role="status" class="text-[13px] text-muted-foreground">
        {{ translate('正在读取对话记录…') }}
      </p>

      <Alert v-else-if="!messagesLoaded && !loading" tone="info" live-role="status" class="my-2">
        {{
          visibleMessages.length
            ? translate('对话记录没有更新成功，下面是上一次读到的内容。')
            : translate('对话记录没有读取成功。')
        }}
        <template #actions>
          <Button variant="outline" size="sm" @click="emit('refresh')">{{
            translate('重新读取对话记录')
          }}</Button>
        </template>
      </Alert>

      <TransitionGroup
        v-show="visibleMessages.length"
        tag="ol"
        name="studio-message"
        :css="animateMessages && shown"
        class="message-list space-y-5 list-none p-0 m-0"
      >
        <li
          v-for="(message, messageIndex) in visibleMessages"
          :key="message.id"
          v-memo="[message.text, message.proposal?.status, showTime(messageIndex)]"
          :class="message.role === 'user' ? 'flex flex-col items-end' : 'flex flex-col items-start'"
        >
          <div
            :class="
              cn(
                message.role,
                'copy-host group max-w-full transition-colors',
                message.role === 'user'
                  ? cn(
                      'rounded-2xl bg-secondary px-4 py-2.5 text-foreground',
                      editing
                        ? 'max-w-[90%] text-body leading-[1.6]'
                        : 'max-w-[78%] text-body leading-[1.6]'
                    )
                  : cn(
                      'w-full text-foreground',
                      editing ? 'text-body leading-[1.6]' : 'text-body leading-[1.65]'
                    )
              )
            "
          >
            <span class="sr-only">{{ roles[message.role] }}</span>
            <p class="m-0 whitespace-pre-wrap break-words">{{ message.text }}</p>
            <div
              class="mt-1.5 flex flex-wrap items-center gap-2 text-supporting text-muted-foreground"
            >
              <span
                v-if="message.proposal"
                class="rounded-sm bg-secondary px-1.5 py-0.5 font-medium text-[var(--text-secondary)]"
              >
                {{ translate('提案状态：') }}{{ proposalStatusNames[message.proposal.status] }}
              </span>
              <time
                v-if="showTime(messageIndex)"
                :datetime="message.createdAt"
                :title="formatDateTime(message.createdAt)"
                class="tabular-nums"
              >
                {{ formatMinuteClock(message.createdAt) }}
              </time>
              <CopyButton
                v-if="message.role === 'assistant' && message.text.trim()"
                :text="message.text"
                :target="translate('创作助手')"
                reveal-on-hover
              />
            </div>
          </div>
        </li>
      </TransitionGroup>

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
      class="conversation-latest absolute bottom-3 rounded-full border-input bg-card/92 px-3.5 text-foreground shadow-[0_4px_16px_rgba(0,0,0,0.08)] backdrop-blur-md hover:border-[#B8B8C0]"
      @click="jumpToLatest"
    >
      <ArrowDown class="size-3.5" aria-hidden="true" />
      <span>{{
        hasNewMessages ? translate('有新消息 · 查看最新') : translate('回到最新消息')
      }}</span>
    </Button>
  </div>
</template>
<script setup lang="ts">
import { translate } from './messages'

import { computed, nextTick, ref, watch } from 'vue'
import { ArrowDown } from '@lucide/vue'
import type { Message, Task } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import CopyButton from '@/components/ui/CopyButton.vue'
import { cn } from '@/lib/utils'
import { formatMinuteClock, formatDateTime } from '../shared/format'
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
const roles = {
  get user() {
    return translate('你')
  },
  get assistant() {
    return translate('创作助手')
  },
  get system() {
    return translate('系统')
  },
}
const visibleMessages = computed(() => props.messages.filter(hasMessageContent))
// 只在连续同一分钟消息的末条展示时间；跨日与时区偏移按实际时刻分组。
function showTime(index: number) {
  const next = visibleMessages.value[index + 1]
  return (
    !next ||
    Math.floor(Date.parse(visibleMessages.value[index].createdAt) / 60000) !==
      Math.floor(Date.parse(next.createdAt) / 60000)
  )
}
const animateMessages = ref(false)
// 首次历史读取先直接呈现，后续新增消息才反馈到达；流式文字沿原消息身份更新。
watch(
  () => props.messagesLoaded,
  async (loaded) => {
    if (loaded) {
      await nextTick()
      animateMessages.value = true
    }
  },
  { immediate: true }
)
const { history, content, atLatest, hasNewMessages, trackScroll, scrollToLatest, jumpToLatest } =
  useConversationHistory(
    computed(() => visibleMessages.value[visibleMessages.value.length - 1]?.id),
    computed(() => props.shown)
  )
defineExpose({ scrollToLatest })
</script>
