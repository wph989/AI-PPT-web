<template>
  <ChatFrame
    ref="frame"
    :project="project"
    :chat="chat"
    :can-find="!!messages.length && !loading"
    @find="conversation?.find()"
    @changed="chat = $event"
    @locate="locate"
    @new-chat="newChat"
    @memory="conversation?.memory()"
  >
    <div
      v-if="loading && !pending"
      role="status"
      class="flex flex-1 items-center justify-center gap-2 text-sm text-muted-foreground"
    >
      <LoaderCircle class="size-4 motion-safe:animate-spin" aria-hidden="true" />{{
        isEn ? 'Loading conversation…' : '正在读取对话…'
      }}
    </div>
    <AgentConversation
      v-else
      ref="conversation"
      :key="identity + '/' + (store.state.chatId || project || 'new')"
      v-model:draft="draft"
      v-model:options="options"
      v-model:files="files"
      :target="target"
      visible
      :messages="messages"
      :versions="versions"
      :location="currentLocation"
      :earlier="earlier"
      :decisions="decisions"
      :task="task"
      :replies="replies"
      :awaiting-snapshot="awaitingSnapshot"
      :interrupted="interrupted"
      :offline="offline"
      :stopped-reply="lastStoppedReply"
      :follow-up="followUp"
      :sending="sending"
      :outgoing="pending?.retryOf ? '' : (pending?.body.text ?? '')"
      :pending="!!pending"
      :failed-draft="failed[0]"
      :controlling="controlling"
      :disabled="blocked || loading"
      @send="send()"
      @send-next="send(undefined, undefined, { afterMessageId: $event })"
      @branch="send"
      @new-branch="newBranch"
      @resume="send(undefined, $event.text, { continueFrom: $event.id })"
      @version="openVersion"
      @located="located"
      @retry="retry"
      @restore-draft="restore"
      @control="control"
    >
      <template #after-reply="{ message }">
        <div
          v-if="origin && origin.anchor === message.id"
          class="flex select-none items-center justify-center gap-2 text-xs text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border"
        >
          {{ isEn ? 'Branch starts here' : '分支从这里开始' }}
          <button
            type="button"
            class="min-h-7 cursor-pointer rounded px-1 text-blue-700 hover:underline focus-visible:outline-2 focus-visible:outline-ring dark:text-blue-300"
            :disabled="sending"
            @click="openVersion(origin)"
          >
            {{ isEn ? 'View original chat' : '查看原对话' }}
          </button>
        </div>
      </template>
      <template #notice>
        <Button
          v-if="lastStoppedReply && retryable && !displayedError && !offline"
          size="sm"
          variant="outline"
          class="mr-auto"
          @click="resend"
          >{{ isEn ? 'Retry response' : '重新回答' }}</Button
        >
        <div
          v-if="displayedError"
          role="alert"
          class="mb-2 flex items-center justify-between gap-3 rounded-xl bg-secondary/70 p-3 text-[13px]"
        >
          <span class="min-w-0 [overflow-wrap:anywhere]">{{ displayedError }}</span>
          <Button v-if="blocked || !error" size="xs" variant="outline" @click="load">{{
            isEn ? 'Reload' : '重新加载'
          }}</Button>
          <Button v-else-if="retryable && !offline" size="xs" variant="outline" @click="resend">{{
            isEn ? 'Retry response' : '重新回答'
          }}</Button>
          <button
            v-if="!blocked && error"
            type="button"
            class="icon"
            :aria-label="isEn ? 'Dismiss' : '关闭提示'"
            @click="error = ''"
          >
            <X class="size-4" />
          </button>
        </div>
      </template>
    </AgentConversation>
  </ChatFrame>
</template>
<script setup lang="ts">
import { computed, ref, nextTick, watch } from 'vue'
import { LoaderCircle, X } from '@lucide/vue'
import type { Message } from '@aippt/protocol/types'
import Button from '@/components/ui/Button.vue'
import { useLocale } from '@/modules/i18n'
import { useChatThread } from '@/modules/conversations/use-chat-thread'
import type { VersionTarget, MessageLocation } from '@/modules/conversations/message-window'
import { useStudioStore } from '../state/studio-store'
import AgentConversation from './AgentConversation.vue'
import ChatFrame from './ChatFrame.vue'

const store = useStudioStore()
const { locale } = useLocale()
const isEn = computed(() => locale.value === 'en-US')
const conversation = ref<InstanceType<typeof AgentConversation>>()
const frame = ref<InstanceType<typeof ChatFrame>>()
const location = ref<MessageLocation>()
const currentLocation = computed(() => {
  const match = store.searchLocation.value
  if (match && !loading.value) return match
  return location.value?.chatId === store.state.chatId ? location.value : undefined
})
function located() {
  if (!store.state.chatSearch?.deckId) store.state.chatSearch = null
  location.value = undefined
}
const positions = new Map<string, { messageId: string; offset: number }>()
let recent = ''
function locate(chatId: string, newlyAnswered: boolean) {
  location.value = undefined
  recent = newlyAnswered && chatId !== store.state.chatId ? chatId : ''
}
function openVersion(target: VersionTarget) {
  location.value = target
  store.openChat(target.chatId, project.value)
}
function newBranch(reply: Message) {
  const title = chat.value?.title.replace(/^(?:分支 · |Branch · )/, '') ?? ''
  branchFromReply(reply, (isEn.value ? 'Branch · ' : '分支 · ') + title)
}
function resend() {
  // 重试要重新核对原消息所需的工具和读图能力，不能把当前草稿作为重试输入。
  if (!retryable.value || conversation.value?.needsSelection(retryable.value)) return
  retryReply()
  conversation.value?.focus()
}
function login() {
  store.openLogin(
    isEn.value ? 'Sign in to send messages and save your chats.' : '登录后发送消息并保存对话。'
  )
}
const {
  chat,
  identity,
  draft,
  files,
  options,
  pending,
  sentMessageId,
  failed,
  loading,
  sending,
  blocked,
  error,
  displayedError,
  target,
  project,
  messages,
  versions,
  origin,
  earlier,
  task,
  decisions,
  replies,
  awaitingSnapshot,
  interrupted,
  offline,
  lastStoppedReply,
  followUp,
  controlling,
  control,
  retry,
  retryReply,
  retryable,
  branchFromReply,
  send,
  restore,
  load,
} = useChatThread({
  chatId: () => store.state.chatId,
  projectId: () => store.state.projectId,
  open: store.openChat,
  deck: (id, projectId) => store.openCloudDeck(id, true, store.state.chatId, projectId),
  login,
  refresh: () => void frame.value?.refresh(),
})

watch(
  () => store.state.chatId,
  (id, previous) => {
    // 在旧消息卸载前只记录可见消息和行偏移，不在本地复制对话内容。
    if (previous) {
      const point = conversation.value?.readingPoint()
      positions.delete(previous)
      if (point) positions.set(previous, point)
      if (positions.size > 50) positions.delete(positions.keys().next().value!)
    }
    if (location.value?.chatId !== id) location.value = undefined
    if (recent !== id) recent = ''
    const point = id && positions.get(id)
    if (id && point && !location.value) {
      location.value = { chatId: id, ...point }
      recent = ''
    }
  },
  { flush: 'sync' }
)
watch(identity, () => {
  location.value = undefined
  positions.clear()
  recent = ''
})
// 只为本页刚受理的提问预留阅读区。刷新历史、切换版本和跳到搜索命中项各自恢复原位置。
watch(sentMessageId, async (id) => {
  if (!id) return
  await nextTick()
  if (id === sentMessageId.value) conversation.value?.readFrom(id)
})
watch(conversation, async (value) => {
  if (value && !store.state.loginOpen) value.focus()
  if (!value || !recent || recent !== store.state.chatId || loading.value || location.value) return
  const question = [...messages.value].reverse().find((message) => message.role === 'user')
  recent = ''
  await nextTick()
  if (question && conversation.value === value) value.readFrom(question.id)
})
function newChat(project: string | null) {
  if (
    !store.state.chatId &&
    project === store.state.projectId &&
    !pending.value &&
    !loading.value
  ) {
    // 同一空白入口仍属于当前草稿，重复点击项目或新建只聚焦，不丢失附件和工具选择。
    if (!draft.value && !files.value.length) {
      options.value = {}
      error.value = ''
    }
  }
  store.openChat(null, project)
  void nextTick(() => conversation.value?.focus())
}
</script>
