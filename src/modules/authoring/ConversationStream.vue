<template>
  <div
    ref="history"
    v-show="shown"
    id="side-panel-AI助手"
    :role="editing ? 'tabpanel' : 'region'"
    :aria-labelledby="editing ? 'side-tab-AI助手' : undefined"
    aria-label="消息记录"
    tabindex="0"
    :class="['conversation-history', { compact: editing }]"
    @scroll="trackScroll"
  >
    <div ref="content">
      <h2 v-if="!visibleMessages.length">AI 创作助手</h2>
      <p v-if="messagesLoading" role="status">正在读取对话记录…</p>
      <div
        v-else-if="!messagesLoaded && !loading"
        class="design-notice history-retry"
        role="status"
      >
        <span>{{
          visibleMessages.length
            ? '对话记录没有更新成功，下面是上一次读到的内容。'
            : '对话记录没有读取成功。'
        }}</span>
        <ElButton @click="emit('refresh')">重新读取对话记录</ElButton>
      </div>
      <ol class="message-list">
        <li
          v-for="message in visibleMessages"
          :key="message.id"
          v-memo="[message.text, message.proposal?.status]"
          :class="message.role"
        >
          <header>
            <strong>{{ roles[message.role] }}</strong><time :datetime="message.createdAt">{{
              formatDateTime(message.createdAt)
            }}</time>
          </header>
          <p>{{ message.text }}</p>
          <p v-if="message.proposal" class="muted">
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
      <p v-if="messagesLoaded && !visibleMessages.length && !outgoing && !loading" class="muted">
        还没有对话。可以先说明这份文稿的目标与受众。
      </p>
      <ConversationProgress
        :task="task"
        :awaiting="awaitingTask"
        :sending="sending"
        :interrupted="interrupted"
      />
      <!-- 待回答的问题、提案和各类待核对提示接在进度之后，随消息一起滚动。 -->
      <slot />
    </div>
  </div>
  <div v-if="!atLatest && shown" class="conversation-latest" role="status">
    <ElButton @click="jumpToLatest">
      <AppIcon name="arrowDown" />
      <span>{{ hasNewMessages ? '有新消息 · 查看最新' : '回到最新消息' }}</span>
    </ElButton>
  </div>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { ElButton } from 'element-plus'
import AppIcon from '../ui/AppIcon.vue'
import type { Message, Task } from '@aippt/protocol/types'
import { formatDateTime } from '../shared/format'
import ConversationOutgoingMessage from './ConversationOutgoingMessage.vue'
import ConversationProgress from './ConversationProgress.vue'
import { hasMessageContent, useConversationHistory } from './use-conversation-history'
import { proposalStatusNames } from './use-proposal-application'

// 消息流：独立滚动的对话记录、本地待发消息和任务进度；阅读位置与“回到最新”都在这里维护。
const props = defineProps<{
  /** 所在面板当前显示的是对话；隐藏时保留阅读位置。 */
  shown: boolean
  /** 编辑状态下作为右侧页签面板呈现，留白收紧。 */
  editing: boolean
  messages: Message[]
  /** 整个工作区正在读取。 */
  loading: boolean
  messagesLoading: boolean
  messagesLoaded: boolean
  /** 已发出、尚未出现在对话记录里的本地消息。 */
  outgoing: { id?: string; text: string } | null
  sending: boolean
  /** 上次消息的受理结果待核对。 */
  pending: boolean
  task: Task | null
  awaitingTask: boolean
  /** 任务事件流中断，正在重新连接。 */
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
<style scoped>
.conversation-history {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 24px;
}
.conversation-history.compact {
  padding: 20px 16px;
}
.conversation-history:focus-visible {
  /* 滚动区会裁切外扩轮廓，内收后消息区仍有完整键盘焦点。 */
  outline-offset: -3px;
  scroll-margin-block: 6px;
}
.conversation-history > div {
  display: flow-root;
}
.conversation-history h2 {
  font-size: 18px;
}
.conversation-history.compact h2 {
  margin-top: 0;
}
.conversation-history.compact > div > .muted {
  font-size: 13px;
}
.history-retry {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
  margin-block: 12px;
}
.message-list {
  list-style: none;
  padding: 0;
  margin: 20px 0 0;
}
/* 待发消息由子组件渲染，条目样式须穿透到它内部。 */
:deep(.message-list li) {
  padding: 16px;
  margin-bottom: 12px;
  background: #f4f6fa;
  border-radius: 8px;
}
:deep(.message-list li.user) {
  background: #eef2ff;
}
:deep(.message-list header) {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 8px;
}
:deep(.message-list p) {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
time {
  color: #52647d;
  font-size: 13px;
}
.conversation-latest {
  position: relative;
  height: 0;
  z-index: 1;
  display: flex;
  justify-content: center;
}
.conversation-latest button {
  position: absolute;
  bottom: 12px;
  min-height: 36px;
  padding: 6px 12px;
  color: #3157d5;
  border-color: #ccd5e3;
  font-size: 14px;
}
</style>
