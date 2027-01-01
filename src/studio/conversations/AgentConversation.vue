<template>
  <section
    @dragenter="enterFiles"
    @dragover="dragFiles"
    @dragleave="leaveFiles"
    @drop="dropFiles"
    class="conversation-surface relative flex min-h-0 min-w-0 flex-1 flex-col bg-card"
    :class="{ 'welcome-state': welcome, compact: compact }"
    :aria-label="
      inEditor ? (isEn ? 'Presentation conversation' : '文稿对话') : isEn ? 'AI Chat' : '通用对话'
    "
  >
    <div
      v-if="dragging"
      role="status"
      class="pointer-events-none absolute inset-3 z-10 grid place-items-center rounded-3xl border-2 border-dashed border-blue-600 bg-card/95 p-6 text-center text-sm font-medium"
    >
      {{ isEn ? 'Drop files to attach them to your message' : '松开鼠标，将文件附到这条消息' }}
    </div>
    <Dialog
      v-if="longPaste"
      :title="isEn ? 'Attach pasted text?' : '将粘贴内容作为附件？'"
      :trigger="composer"
      show-close
      @dismiss="longPaste = ''"
    >
      <p class="text-sm leading-6">
        {{
          isEn
            ? 'This paste would exceed the 20,000-character limit. Your draft is unchanged.'
            : '粘贴后会超过 20,000 个字符，输入框里的草稿已保留。'
        }}
      </p>
      <div class="my-4 rounded-xl bg-secondary/65 p-3">
        <p class="mb-2 text-sm font-medium">
          {{ pasteName }} · {{ longPaste.length.toLocaleString() }}
          {{ isEn ? 'characters' : '个字符' }}
        </p>
        <pre
          class="max-h-28 overflow-hidden text-[13px] leading-5 whitespace-pre-wrap text-muted-foreground [overflow-wrap:anywhere]"
          >{{ longPaste.slice(0, 300) }}…</pre>
      </div>
      <p role="status" class="text-sm leading-6">
        {{
          pasteIssue ||
          (isEn
            ? 'Attach the full text as a private file. You can keep writing before sending.'
            : '可将完整内容上传为仅自己可见的文本附件，添加后仍可继续编辑提问。')
        }}
      </p>
      <div class="mt-5 flex justify-end gap-2">
        <Button variant="outline" @click="longPaste = ''">{{ isEn ? 'Cancel' : '取消' }}</Button>
        <Button v-if="!pasteIssue" @click="attachPaste">{{
          isEn ? 'Attach full text' : '添加完整文本'
        }}</Button>
      </div>
    </Dialog>
    <WorkFileDialog
      v-if="workFile"
      :view="workFile"
      :files="files"
      :is-en="isEn"
      :issue="attachmentIssue"
      :enable-reader="!!options.toolIds && !options.toolIds.includes('attachments')"
      @close="workFile = undefined"
      @attach="attachCopy"
    />
    <ConversationFeed
      v-if="!welcome"
      ref="feed"
      :messages="messages"
      :versions="versions"
      :location="location"
      :earlier="earlier"
      :decisions="decisions"
      :visible="visible"
      :sending="sending"
      :outgoing="outgoing"
      :awaiting-snapshot="awaitingSnapshot && !offline"
      :offline="offline"
      :replies="replies"
      :compact="compact"
      :in-editor="inEditor"
      :quote-space="queued ? 0 : 20000 - draft.length"
      :can-branch="!inProgress && !locked && !decisions.length"
      :allow-files="!options.toolIds || options.toolIds.includes('attachments')"
      :files="files"
      :locked="locked"
      @attach="attachAgain"
      @open-file="workFile = $event"
      :can-continue="!inProgress && !locked && !decisions.length"
      :is-en="isEn"
      :saved="receipts"
      @remember="toolbar?.memory($event)"
      @save-selection="rememberSelection"
      @branch="resend"
      @new-branch="emit('newBranch', $event)"
      @version="emit('version', $event)"
      @located="emit('located')"
      @quote="quoteSelection"
      @continue="resumeReply"
    >
      <template #artifact="{ message }">
        <slot name="artifact" :message="message" />
      </template>
      <template #after-reply="{ message }">
        <slot name="after-reply" :message="message" />
      </template>
      <template #empty>
        <div v-if="empty && inEditor" class="my-auto px-1 py-3">
          <h2 class="text-balance text-[21px] font-semibold tracking-tight">
            {{ isEn ? 'Where should we start?' : '今天想聊点什么？' }}
          </h2>
          <p class="mt-2 mb-5 text-sm leading-6 text-muted-foreground">
            {{
              canPresent
                ? fullAccess
                  ? isEn
                    ? 'I can make and edit slides without asking for confirmation.'
                    : '我会直接制作和修改当前文稿，无需确认。'
                  : isEn
                    ? 'Ask a question or describe your presentation. I’ll check the plan with you before creating slides.'
                    : '可以先问问题，也可以说说想做的 PPT。我会先和你确认方案，再开始制作。'
                : isEn
                  ? 'Ask me anything.'
                  : '可以先聊聊你的想法。'
            }}
          </p>
          <button
            v-for="item in suggestions"
            :key="item.text"
            class="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 border-b border-border py-3 text-left text-[13px] font-medium hover:text-blue-700 dark:hover:text-blue-300"
            type="button"
            @click="chooseSuggestion(item)"
          >
            <span>{{ item.text }}</span><ArrowUpLeft
              class="size-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
          </button>
        </div>
      </template>
      <slot />
      <div
        v-if="inlineReply && waitingForText"
        role="status"
        class="flex min-h-8 items-center gap-2.5 text-sm text-muted-foreground"
      >
        <span
          class="size-2.5 rounded-full bg-foreground motion-safe:animate-pulse"
          aria-hidden="true"
        />
        {{ waitingForText }}
        <template v-if="waitSeconds >= 10">
          <span aria-hidden="true" class="tabular-nums">
            {{ isEn ? waitSeconds + 's' : waitSeconds + ' 秒' }}
          </span>
          <span>{{ isEn ? 'Press Esc to stop' : '按 Esc 可停止' }}</span>
        </template>
      </div>
      <p
        v-if="stoppedReply && !messages.some((m) => m.stopped && m.taskId === stoppedReply?.id)"
        role="status"
        class="text-[13px] text-muted-foreground"
      >
        {{ isEn ? 'Reply stopped' : '已停止回复' }}
      </p>
      <div
        v-if="completion && !task?.error && (generating || task?.state !== 'succeeded')"
        class="flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground"
      >
        <span>{{ completion.heading }}</span>
        <Button
          v-if="
            generating && task?.state === 'succeeded' && task.progress.pageProgress?.adoptedPages
          "
          size="xs"
          variant="ghost"
          @click="continueEditingPage"
          >{{ isEn ? `Continue with slide ${page}` : `继续修改第 ${page} 页` }}</Button
        >
      </div>
      <AgentQuestions
        ref="questions"
        @expand="feed?.pauseFollowing()"
        :draft="draft"
        :decisions="decisions"
        :is-en="isEn"
        :locked="locked"
        @send="submit"
      />
      <slot name="notice" />
    </ConversationFeed>
    <div class="composer-dock">
      <div v-if="welcome" class="mb-7 text-center">
        <h1
          class="text-[clamp(28px,2.3vw,38px)] leading-tight font-semibold tracking-tight text-balance"
        >
          {{ isEn ? 'What can I help with?' : '今天能帮你做些什么？' }}
        </h1>
      </div>
      <TaskControls
        v-if="!offline"
        :task="task"
        :replies="inlineReply ? [] : replies"
        :controlling="controlling"
        :escape-reply="escapeReply ?? null"
        :wait-seconds="waitSeconds"
        :composer-stop="showStop"
        :expanded="!!questions?.expanded"
        :is-en="isEn"
        @control="(action, id) => emit('control', action, id)"
      />
      <div
        v-if="pending && !sending"
        class="mb-2 flex items-center justify-between gap-2 text-xs"
        role="status"
      >
        <span>{{ isEn ? 'Checking whether your message arrived' : '上条消息尚未确认送达' }}</span>
        <Button size="xs" variant="outline" :disabled="offline" @click="emit('retry')">{{
          isEn ? 'Check again' : '重新核对'
        }}</Button>
      </div>
      <div
        v-if="failedDraft"
        class="mb-2 flex items-center justify-between gap-2 text-xs"
        role="status"
      >
        <span class="min-w-0 truncate" :title="failedDraft"
          >{{ isEn ? 'Unsent message' : '未发送消息' }} · {{ failedDraft }}</span
        >
        <Button
          size="xs"
          variant="outline"
          :disabled="locked || !!draft.trim()"
          @click="restoreDraft"
          >{{ isEn ? 'Restore to composer' : '恢复到输入框' }}</Button
        >
      </div>
      <p
        v-if="offline"
        role="status"
        class="mb-2 flex items-center gap-2 px-1 text-[13px] leading-5 text-muted-foreground"
      >
        <WifiOff class="size-4 shrink-0" aria-hidden="true" />
        {{
          replies.length || busy || awaitingSnapshot
            ? isEn
              ? 'Offline. Your task may still be running. I’ll check when you reconnect.'
              : '网络已断开，任务可能仍在执行。联网后将自动核对进度。'
            : isEn
              ? 'Offline. Keep writing and send when you reconnect.'
              : '网络已断开，可以继续写草稿，联网后再发送。'
        }}
      </p>
      <p v-else-if="interrupted.size" role="status" class="mb-2 px-1 text-xs text-muted-foreground">
        {{ isEn ? 'Reconnecting to live updates…' : '正在重新连接实时更新…' }}
      </p>
      <slot v-if="welcome" name="notice" />
      <p v-if="cancelled && !offline" class="mb-2 px-2 text-xs text-muted-foreground" role="status">
        {{ isEn ? 'Queue cancelled. Your draft is here.' : '排队已取消，草稿已保留。' }}
      </p>
      <form class="agent-composer" @submit.prevent="submit()" @keydown.stop>
        <div
          v-if="queued"
          class="mb-1 flex items-center gap-2 rounded-xl bg-secondary/70 py-1.5 pr-1.5 pl-2.5 text-xs"
        >
          <ListPlus class="size-4 shrink-0" aria-hidden="true" />
          <span role="status" class="flex-1 leading-5">
            {{
              isEn
                ? 'Will send after this reply. Stay in this chat.'
                : '回复完成后自动发送，离开对话将保留草稿。'
            }}
          </span>
          <Button type="button" size="xs" variant="outline" @click="cancelQueue">
            {{ isEn ? 'Cancel queue' : '取消排队' }}
          </Button>
        </div>
        <div v-if="files.length" class="mb-1 flex max-h-24 flex-wrap gap-1 overflow-y-auto p-1">
          <span
            v-for="file in files"
            :key="file.assetId"
            class="flex min-w-0 max-w-full items-center gap-1.5 rounded-xl bg-secondary py-0.5 pr-1.5 pl-1 text-xs"
          >
            <ChatAttachment composer :file="file" :is-en="isEn" />
            <button
              type="button"
              :aria-label="(isEn ? 'Remove ' : '移除附件 ') + file.filename"
              class="grid size-6 shrink-0 cursor-pointer place-items-center rounded-md hover:bg-card"
              :disabled="locked"
              @click="files = files.filter((f) => f.assetId !== file.assetId)"
            >
              <X class="size-3.5" />
            </button>
          </span>
        </div>
        <textarea
          ref="composer"
          v-model="draft"
          :readonly="!!queued"
          rows="1"
          maxlength="20000"
          :aria-label="isEn ? 'Message the assistant' : '给助手发消息'"
          :placeholder="placeholder"
          class="composer-input"
          @keydown.enter="enterMessage"
          @keydown.esc="stopReply"
          @paste="pasteFiles"
        />
        <div
          v-if="draft.length >= 18000"
          class="px-2 text-right text-xs text-muted-foreground tabular-nums"
        >
          {{ draft.length }} / 20000
        </div>
        <p
          v-if="!inEditor && options.toolIds?.includes('web_search')"
          role="status"
          class="mb-1 px-2 text-xs leading-5 text-muted-foreground"
        >
          {{
            isEn
              ? 'Brave Search can receive keywords from this message only. Leave out private details.'
              : '仅本次允许向 Brave 搜索发送问题中的关键词，请勿输入私密信息。'
          }}
        </p>
        <div
          v-if="inEditor && canPresent"
          class="mb-1 flex flex-wrap items-center justify-between gap-1 px-0.5"
        >
          <div
            role="group"
            :aria-label="isEn ? 'Editing scope' : '修改范围'"
            class="inline-flex gap-1 rounded-lg bg-secondary/70 p-0.5"
          >
            <button
              v-for="choice in scopes"
              :key="choice.id"
              type="button"
              class="min-h-7 cursor-pointer rounded-md px-2 text-xs font-medium"
              :class="
                scope === choice.id
                  ? 'bg-card text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              "
              :aria-pressed="scope === choice.id"
              :disabled="!!queued"
              @click="scope = choice.id"
            >
              {{ choice.text }}
            </button>
          </div>
          <AuthoringMode v-model="fullAccess" :disabled="!!queued" :is-en="isEn" />
        </div>
        <div class="flex items-center gap-1.5">
          <AgentToolbar
            ref="toolbar"
            v-model="options"
            v-model:files="files"
            :busy="inProgress"
            :locked="locked"
            :target="target"
            :compact="compact"
            :welcome="welcome"
            :in-editor="inEditor"
            :is-en="isEn"
            @synced="sync"
            @attached="focus"
          />
          <button
            v-if="canQueue"
            type="button"
            class="flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[13px] font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
            :class="compact && 'w-8 justify-center px-0'"
            aria-keyshortcuts="Control+Enter"
            :aria-label="isEn ? 'Queue message' : '排队发送'"
            :title="
              isEn ? 'Send after this reply (Ctrl+Enter)' : '等本次回复完成再发送（Ctrl+Enter）'
            "
            @click="queueMessage"
          >
            <ListPlus class="size-[18px]" aria-hidden="true" />
            <span v-if="!compact">{{ isEn ? 'Queue' : '排队发送' }}</span>
          </button>
          <Button
            v-if="queued && followUp?.stage === 'replying'"
            type="button"
            size="sm"
            @click="sendNow"
          >
            {{ isEn ? 'Send now' : '立即补充' }}
          </Button>
          <button
            v-else-if="showStop && escapeReply"
            type="button"
            class="send-button"
            aria-keyshortcuts="Escape"
            :aria-label="isEn ? 'Stop reply' : '停止回复'"
            :disabled="controlling.has(escapeReply.id)"
            :title="isEn ? 'Stop reply (Esc)' : '停止回复（Esc）'"
            @click="emit('control', 'cancel', escapeReply.id)"
          >
            <Square class="size-3.5 fill-current" aria-hidden="true" />
          </button>
          <button
            v-else-if="!queued"
            type="submit"
            :aria-label="isEn ? 'Send message' : '发送消息'"
            :title="
              canQueue
                ? isEn
                  ? 'Update this request now (Enter)'
                  : '立即补充本次要求（Enter）'
                : isEn
                  ? 'Send (Enter)'
                  : '发送（Enter）'
            "
            class="send-button"
            :disabled="locked || (!draft.trim() && !files.length)"
          >
            <LoaderCircle
              v-if="sending"
              class="size-4 motion-safe:animate-spin"
              aria-hidden="true"
            /><ArrowUp v-else class="size-5" aria-hidden="true" />
          </button>
        </div>
      </form>
      <div v-if="welcome" class="mt-5 flex flex-wrap items-center justify-center gap-2.5">
        <button
          v-for="choice in starters"
          :key="choice.text"
          type="button"
          class="starter"
          @click="chooseSuggestion(choice)"
        >
          <component :is="choice.icon" class="size-4" aria-hidden="true" />{{ choice.text }}
        </button>
      </div>
      <p v-else-if="!compact" class="mt-2 text-center text-xs leading-5 text-muted-foreground">
        {{
          isEn ? 'AI can make mistakes. Check important details.' : 'AI 也会出错，请核实重要信息。'
        }}
      </p>
    </div>
    <p class="sr-only" role="status">
      {{ visible && decisions.length ? decisions[0]?.message : (completion?.announcement ?? '') }}
    </p>
  </section>
</template>

<script setup lang="ts">
import type {
  EarlierMessages,
  VersionTarget,
  QuestionVersions,
  MessageLocation,
} from '@/modules/conversations/message-window'
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import {
  ArrowUp,
  Square,
  ArrowUpLeft,
  LoaderCircle,
  PencilLine,
  Presentation,
  Lightbulb,
  ListChecks,
  ListPlus,
  WifiOff,
  X,
} from '@lucide/vue'
import type { AgentOptions, Message, Task, TaskAction } from '@aippt/protocol/types'
import {
  typedPlanAnswer,
  type AgentAnswer,
  type AgentQuestion,
} from '@/modules/authoring/decision-input'
import { agentTaskCompletion, isGenerationTask } from '@/modules/authoring/agent-task-completion'
import { isTaskFinished } from '@/modules/authoring/task-state'
import { authoringTaskStatus } from '@/modules/authoring/authoring-wait'
import {
  useMemoryReceipts,
  memoryMode,
  type ChatFile,
  originalFiles,
  type MemoryTarget,
} from '@/modules/conversations/options'
import { onEnter, oversizedPaste } from '@/modules/conversations/input'
import { useQueuedQuestion } from '@/modules/conversations/use-queued-question'
import type { FollowUp } from '@/modules/authoring/use-conversation-task'
import { useLocale } from '@/modules/i18n'
import { useSession } from '@/modules/identity/session'
import Dialog from '@/components/ui/Dialog.vue'
import Button from '@/components/ui/Button.vue'
import AuthoringMode from '../components/AuthoringMode.vue'
import AgentQuestions from './AgentQuestions.vue'
import AgentToolbar from './AgentToolbar.vue'
import TaskControls from './TaskControls.vue'
import ConversationFeed from './ConversationFeed.vue'
import ChatAttachment from './ChatAttachment.vue'
import WorkFileDialog from './WorkFileDialog.vue'
import type { WorkFileView } from '@/modules/conversations/work-files'

const props = defineProps<{
  visible: boolean
  messages: Message[]
  versions?: Map<string, QuestionVersions>
  location?: MessageLocation
  earlier?: EarlierMessages
  decisions: AgentQuestion[]
  task: Task | null
  replies: Task[]
  awaitingSnapshot: boolean
  interrupted: Set<string>
  offline: boolean
  stoppedReply: Task | null
  followUp?: FollowUp
  slideId?: string
  sending: boolean
  pending: boolean
  failedDraft?: string
  outgoing: string
  disabled: boolean
  controlling: Set<string>
  page?: number
  expanded?: boolean
  target: MemoryTarget
}>()
const emit = defineEmits<{
  send: [answer?: AgentAnswer]
  sendNext: [afterMessageId: string]
  control: [action: TaskAction, id: string]
  retry: []
  restoreDraft: []
  branch: [question: Message, text: string]
  newBranch: [reply: Message]
  resume: [reply: { id: string; text: string }]
  version: [target: VersionTarget]
  located: []
}>()
const draft = defineModel<string>('draft', { required: true })
const scope = defineModel<'deck' | 'page'>('scope', { default: 'deck' })
const fullAccess = defineModel<boolean>('fullAccess', { default: false })
const files = defineModel<ChatFile[]>('files', { required: true })
const options = defineModel<AgentOptions>('options', { required: true })
const { receipts, sync } = useMemoryReceipts(
  () => props.target,
  () => props.messages.some((m) => !!m.activity?.memory)
)
const composer = ref<HTMLTextAreaElement>()
const feed = ref<InstanceType<typeof ConversationFeed>>()
const questions = ref<InstanceType<typeof AgentQuestions>>()
const toolbar = ref<InstanceType<typeof AgentToolbar>>()
const workFile = shallowRef<WorkFileView>()
function attachCopy(file: ChatFile) {
  workFile.value = undefined
  attachAgain(file)
}
function attachAgain(file: ChatFile) {
  if (locked.value) return
  toolbar.value?.add([file])
}
const dragging = ref(0)
function enterFiles(event: DragEvent) {
  if (event.dataTransfer?.types.includes('Files')) dragging.value++
}
function dragFiles(event: DragEvent) {
  if (!event.dataTransfer?.types.includes('Files')) return
  event.preventDefault()
  event.dataTransfer.dropEffect = locked.value ? 'none' : 'copy'
}
function leaveFiles(event: DragEvent) {
  if (event.dataTransfer?.types.includes('Files')) dragging.value = Math.max(0, dragging.value - 1)
}
function dropFiles(event: DragEvent) {
  dragging.value = 0
  if (!event.dataTransfer?.files.length) return
  event.preventDefault()
  if (!locked.value) toolbar.value?.attach(event.dataTransfer.files)
}
const { locale } = useLocale()
const isEn = computed(() => locale.value === 'en-US')
const session = useSession()
const longPaste = ref('')
const pasteName = computed(() => {
  const title = isEn.value ? 'Pasted text' : '粘贴的文本'
  let index = 1
  const names = new Set(files.value.map((file) => file.filename))
  while (names.has(title + (index > 1 ? ' ' + index : '') + '.txt')) index++
  return title + (index > 1 ? ' ' + index : '') + '.txt'
})
const attachmentIssue = computed(() => {
  if (!session.me) return isEn.value ? 'Sign in before attaching text.' : '登录后可以添加文本附件。'
  if (session.activeScope !== 'personal')
    return isEn.value
      ? 'Switch to your personal workspace to upload a file.'
      : '请切换到个人空间后上传文本。'
  if (locked.value)
    return isEn.value ? 'Please wait for the previous message.' : '请等待上条消息送达。'
  if (files.value.length >= 20)
    return isEn.value ? 'Remove a file to add more.' : '已添加 20 个附件，请先移除一个。'
  return ''
})
const pasteIssue = computed(() => {
  if (attachmentIssue.value) return attachmentIssue.value
  if (new Blob([longPaste.value]).size > 16 * 1024 * 1024)
    return isEn.value
      ? 'Split this text into files up to 16 MB each.'
      : '内容超过 16 MB，请拆分为多个文件。'
  return ''
})
function pasteFiles(event: ClipboardEvent) {
  if (queued.value) return
  const data = event.clipboardData
  if (!data) return
  if (data.files.length) {
    event.preventDefault()
    if (!locked.value) void toolbar.value?.attach(data.files)
    return
  }
  longPaste.value = oversizedPaste(event)
}
function attachPaste() {
  if (!longPaste.value || pasteIssue.value) return
  const file = new File([longPaste.value], pasteName.value, { type: 'text/plain' })
  longPaste.value = ''
  void toolbar.value?.attach([file])
}
watch(
  [
    () => session.me?.user.id,
    () => session.activeScope,
    () => props.target.deckId,
    () => props.visible,
  ],
  () => {
    longPaste.value = ''
    workFile.value = undefined
  }
)
// 展开对话只改变布局。重发、选页和写入权限仍遵守当前文稿的约束。
const inEditor = computed(() => props.page !== undefined)
const compact = computed(() => inEditor.value && !props.expanded)
const canPresent = computed(() => toolbar.value?.enabled('presentation') ?? false)
const busy = computed(() => !!props.task && !isTaskFinished(props.task))
const generating = computed(() => !!props.task && isGenerationTask(props.task))
const inProgress = computed(
  () =>
    busy.value || !!props.replies.length || props.awaitingSnapshot || props.sending || props.pending
)
const unavailable = computed(
  () => props.disabled || props.sending || props.pending || props.offline
)
const { queued, cancelled, canQueue, queue, cancel } = useQueuedQuestion(
  props,
  () => {
    if (
      unavailable.value ||
      props.decisions.length ||
      (busy.value && props.task?.id !== props.followUp?.taskId) ||
      (!draft.value.trim() && !files.value.length)
    )
      return
    if (inEditor.value && (!props.target.deckId || (scope.value === 'page' && !props.slideId)))
      return
    return [
      session.me?.user.id,
      session.activeScope,
      props.target,
      scope.value,
      props.slideId,
      props.page,
      fullAccess.value,
      options.value,
      draft.value,
      files.value.map((file) => file.assetId),
    ]
  },
  (previous) => submit(undefined, previous)
)
const locked = computed(() => unavailable.value || !!queued.value)
watch([draft, files, () => props.visible], () => {
  cancelled.value = false
})
const empty = computed(
  () => !props.messages.length && !props.outgoing && !inProgress.value && !props.decisions.length
)
const welcome = computed(() => empty.value && !inEditor.value)
const placeholder = computed(() =>
  props.decisions.length === 1 && questions.value?.expanded
    ? isEn.value
      ? 'Add a detail or change the plan…'
      : '直接补充要求，或告诉我想怎么改…'
    : inEditor.value && canPresent.value
      ? busy.value
        ? isEn.value
          ? 'Ask a question or adjust your slides…'
          : '继续提问，或告诉我想改哪里…'
        : isEn.value
          ? 'Ask a question or describe your slides…'
          : '问个问题，或说说你的 PPT 想法…'
      : isEn.value
        ? 'Ask anything…'
        : '问我任何问题…'
)
const completion = computed(() =>
  props.task && isTaskFinished(props.task) ? agentTaskCompletion(props.task, isEn.value) : undefined
)
const escapeReply = computed(() => {
  // Esc 只控制输入框对应的唯一回复。整稿、改稿或多条并行回复须用各自的按钮停止。
  if (
    props.offline ||
    props.sending ||
    props.awaitingSnapshot ||
    props.decisions.length ||
    props.replies.length > 1
  )
    return null
  const reply = props.replies[0] ?? props.task
  if (!reply || isGenerationTask(reply) || reply.progress.phase === 'slide_edit') return null
  const checking = reply.state === 'waiting' && reply.waitReason === 'external_reconciliation'
  return (checking || ['queued', 'running'].includes(reply.state)) &&
    reply.allowedActions.includes('cancel')
    ? reply
    : null
})
const showStop = computed(() => !!escapeReply.value && !draft.value.trim() && !files.value.length)
// 单轮进度留在回复位置。并行或输入下一问时，仍在输入框旁保留各自的停止入口。
const inlineReply = computed(() =>
  !inEditor.value && !busy.value && showStop.value ? props.replies[0] : undefined
)
const waitingForText = computed(() => {
  const reply = escapeReply.value
  if (!reply || props.interrupted.has(reply.id)) return ''
  if (reply.state === 'waiting') return authoringTaskStatus(reply, isEn.value)
  const tail = props.messages.at(-1)
  if (
    tail?.taskId === reply.id &&
    ((tail.role === 'assistant' && tail.text && !tail.stopped) ||
      tail.activity?.status === 'running')
  )
    return ''
  const status = authoringTaskStatus(reply, isEn.value)
  return reply.state === 'running' &&
    ['正在回复你的要求…', '正在回复…', 'Replying…'].includes(status)
    ? isEn.value
      ? 'Preparing a response…'
      : '正在准备回复…'
    : status
})
const waitSeconds = ref(0)
watch(
  () => (props.visible && waitingForText.value ? escapeReply.value?.id : undefined),
  (id, _, onCleanup) => {
    waitSeconds.value = 0
    const reply = escapeReply.value
    if (!id || !reply) return
    // 刷新或返回对话时用任务时间恢复，之后用单调时钟，输入草稿和切换提示位置都不重置。
    const created = Date.parse(reply.createdAt)
    const elapsed = Number.isFinite(created) ? Math.max(0, Date.now() - created) : 0
    const start = performance.now() - elapsed
    const update = () => {
      waitSeconds.value = Math.floor((performance.now() - start) / 1000)
    }
    update()
    const timer = window.setInterval(update, 1000)
    onCleanup(() => window.clearInterval(timer))
  },
  { immediate: true }
)
function stopReply(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229 || event.repeat) return
  // 从历史搜索跳转时焦点可能在输入框，先退出查找，避免一次 Esc 意外停止回复。
  if (feed.value?.dismissFind()) {
    event.preventDefault()
    event.stopPropagation()
    return
  }
  const reply = escapeReply.value
  if (!reply) return
  event.preventDefault()
  event.stopPropagation()
  if (!props.controlling.has(reply.id)) emit('control', 'cancel', reply.id)
}
const scopes = computed(() => [
  { id: 'deck' as const, text: isEn.value ? 'All slides' : '整份文稿' },
  { id: 'page' as const, text: isEn.value ? `Slide ${props.page}` : `当前第 ${props.page} 页` },
])
const starters = computed(() => [
  {
    icon: PencilLine,
    text: isEn.value ? 'Write' : '帮我写作',
    prompt: isEn.value ? 'Help me write ' : '帮我写一份',
  },
  {
    icon: Lightbulb,
    text: isEn.value ? 'Explore ideas' : '梳理思路',
    prompt: isEn.value ? 'Help me think through ' : '帮我梳理一下思路，主题是',
  },
  {
    icon: ListChecks,
    text: isEn.value ? 'Plan work' : '制定计划',
    prompt: isEn.value ? 'Create an action plan for ' : '帮我制定一份可执行的计划，目标是',
  },
  ...(toolbar.value?.available('presentation')
    ? [
        {
          icon: Presentation,
          tool: 'presentation',
          text: isEn.value ? 'Create slides' : '制作 PPT',
          prompt: isEn.value ? 'Create a presentation about ' : '帮我制作一份 PPT，主题是',
        },
      ]
    : []),
])
const suggestions = computed(() => [
  {
    text: isEn.value ? 'Discuss an idea first' : '先聊聊思路',
    prompt: isEn.value ? 'Help me think through ' : '帮我梳理一下思路，主题是',
  },
  ...(canPresent.value
    ? [
        {
          text: isEn.value ? 'Plan a presentation' : '一起拟一份 PPT 方案',
          prompt: isEn.value ? 'Plan a presentation for ' : '我想做一份 PPT，听众是',
        },
        {
          text: isEn.value ? 'Improve this slide' : '看看这页可以怎么改',
          prompt: isEn.value
            ? 'How could I improve this slide?'
            : '这一页有哪些可以改进的地方？先给建议。',
          page: true,
        },
      ]
    : []),
])
function focus() {
  void nextTick(() => composer.value?.focus({ preventScroll: true }))
}
function rememberSelection(content: string) {
  // 项目中的摘录优先留在原项目，用户明确只使用个人记忆时沿用其选择。
  const hasProject = !!(props.target.deckId || props.target.projectId)
  const mode = memoryMode(options.value, hasProject)
  toolbar.value?.memory({ content, scope: hasProject && mode !== 'user' ? 'project' : 'user' })
}
function quoteSelection(quote: string) {
  if (queued.value) return
  // 引用和草稿同步保存，允许用户删改摘录，发送前不创建新消息。
  const next = quote + draft.value
  if (next.length > 20000) return
  starterPrefix = ''
  draft.value = next
  focus()
  void nextTick(() => composer.value?.setSelectionRange(next.length, next.length))
}
let starterPrefix = ''
function chooseSuggestion(item: { prompt: string; page?: boolean; tool?: string }) {
  // 快捷任务来自用户点击。仅在草稿里提及 PPT 不会扩大工具范围。
  if (item.tool && !toolbar.value?.enable(item.tool)) return
  scope.value = item.page ? 'page' : 'deck'
  // 快捷提示只替换上次预填的开头。用户已经输入的主题和附件应在切换写作方式时保留。
  const subject =
    starterPrefix && draft.value.startsWith(starterPrefix)
      ? draft.value.slice(starterPrefix.length)
      : draft.value
  const separator = subject && /[。？！.!?]$/.test(item.prompt) ? '\n' : ''
  const next = item.prompt + separator + subject
  if (next.length <= (composer.value?.maxLength ?? 20000)) {
    starterPrefix = item.prompt + separator
    draft.value = next
    void nextTick(() => composer.value?.setSelectionRange(next.length, next.length))
  }
  focus()
}
function continueEditingPage() {
  chooseSuggestion({
    page: true,
    prompt: isEn.value
      ? `Please help me improve slide ${props.page}.`
      : `请帮我继续优化第 ${props.page} 页。`,
  })
}
function resumeReply(id: string) {
  if (inProgress.value || locked.value || props.decisions.length) return
  const text = isEn.value
    ? 'Continue from where the answer stopped.'
    : '请从刚才停止的位置继续回答。'
  // 续写绑定用户点中的回复，输入框保留给下一问。
  emit('resume', { id, text })
  feed.value?.scrollToLatest()
  focus()
}
function resend(question: Message, text: string) {
  if (inProgress.value || locked.value || toolbar.value?.needsSelection(originalFiles(question)))
    return
  if (props.decisions.length) return
  // 需要切换模型或工具时保留编辑内容，直到可以实际发送才关闭编辑框。
  feed.value?.cancelEdit()
  // 历史提问独立提交，保留输入框中给下一问准备的文字和附件。
  emit('branch', question, text)
  if (inEditor.value) focus()
}
function enterMessage(event: KeyboardEvent) {
  onEnter(event, () => {
    if (queued.value) return
    if (event.ctrlKey && inProgress.value) queueMessage()
    else submit()
  })
}
function queueMessage() {
  if (!canQueue.value || toolbar.value?.needsSelection()) return
  queue()
  focus()
}
function cancelQueue() {
  cancel()
  focus()
}
function sendNow() {
  if (!queued.value || props.followUp?.stage !== 'replying') return
  queued.value = undefined
  submit()
}
function submit(answer?: AgentAnswer, afterMessageId?: string) {
  if (locked.value || (!answer && !draft.value.trim() && !files.value.length)) return
  if (
    !answer &&
    !files.value.length &&
    questions.value?.expanded &&
    !questions.value.customMode &&
    inEditor.value
  ) {
    answer = typedPlanAnswer(props.decisions, draft.value)
    if (answer) draft.value = ''
  }
  if (!answer && toolbar.value?.needsSelection()) return
  if (!answer && !draft.value.trim())
    draft.value = isEn.value
      ? 'Summarize the attached content and highlight the key points.'
      : '请概括附件内容，并提炼重点。'
  if (afterMessageId) {
    feed.value?.retainPosition()
    emit('sendNext', afterMessageId)
    return
  }
  emit('send', answer)
  feed.value?.scrollToLatest()
  focus()
}
function restoreDraft() {
  emit('restoreDraft')
  focus()
}
defineExpose({
  focus,
  needsSelection: (question: Message) => toolbar.value?.needsSelection(originalFiles(question)),
  memory: () => toolbar.value?.memory(),
  find: () => feed.value?.openFind(),
  readingPoint: () => feed.value?.readingPoint(),
  readFrom: (id: string) => feed.value?.readFrom(id),
})
</script>

<style scoped>
.conversation-surface {
  caret-color: var(--foreground);
  scrollbar-color: var(--border) transparent;
}
.welcome-state {
  justify-content: center;
  overflow-y: auto;
  padding-bottom: min(12vh, 140px);
}
.composer-dock {
  width: 100%;
  max-width: 816px;
  margin-inline: auto;
  padding: 8px 28px 12px;
  flex-shrink: 0;
}
.compact .composer-dock {
  padding: 6px 12px 12px;
}
.agent-composer {
  padding: 12px;
  border-radius: 24px;
  border: 1px solid color-mix(in srgb, var(--foreground) 13%, transparent);
  background: var(--card);
  box-shadow:
    0 3px 12px rgb(15 23 42 / 5%),
    0 5px 32px rgb(15 23 42 / 4%);
  transition:
    border-color 0.18s,
    box-shadow 0.18s;
}
.compact .agent-composer {
  padding: 9px;
  border-radius: 18px;
}
.agent-composer:focus-within {
  border-color: color-mix(in srgb, var(--foreground) 26%, transparent);
  box-shadow:
    0 4px 14px rgb(15 23 42 / 7%),
    0 6px 38px rgb(15 23 42 / 5%);
}
.agent-composer:has(:focus-visible:not(textarea)) {
  outline: none;
}
.composer-input {
  display: block;
  min-height: 58px;
  max-height: min(30dvh, 320px);
  padding: 4px 8px 10px;
  field-sizing: content;
  width: 100%;
  resize: none;
  line-height: 1.65;
  font-size: 16px;
  background: transparent;
  outline: none;
}
.composer-input::placeholder {
  color: var(--muted-foreground);
}
.compact .composer-input {
  min-height: 52px;
  max-height: 18dvh;
  padding: 2px 5px 6px;
  font-size: 14px;
}
.send-button {
  display: inline-grid;
  place-items: center;
  flex-shrink: 0;
  width: 38px;
  height: 38px;
  border-radius: 50%;
  background: var(--foreground);
  color: var(--background);
  cursor: pointer;
  transition: background-color 0.18s;
}
.compact .send-button {
  width: 34px;
  height: 34px;
}
.send-button:hover {
  background: #174cd4;
  color: white;
}
.send-button:disabled {
  background: var(--secondary);
  color: var(--muted-foreground);
  cursor: default;
}
.starter {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 36px;
  padding: 6px 14px;
  border-radius: 22px;
  border: 1px solid var(--border);
  font-size: 13px;
  color: var(--muted-foreground);
  font-weight: 500;
  cursor: pointer;
}
.starter:hover {
  background: var(--secondary);
  color: var(--foreground);
}
.starter:first-child svg {
  color: #16825b;
}
.starter:nth-child(2) svg {
  color: #c17709;
}
.starter:nth-child(3) svg {
  color: #396ad5;
}
.starter:nth-child(4) svg {
  color: #d55b39;
}
.send-button:focus-visible,
.starter:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
}
@media (prefers-reduced-motion: no-preference) {
  .welcome-state .composer-dock {
    animation: arrive 0.35s cubic-bezier(0.16, 1, 0.3, 1);
  }
  @keyframes arrive {
    from {
      opacity: 0.65;
      transform: translateY(6px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }
}
</style>
