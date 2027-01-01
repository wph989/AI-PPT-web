<template>
  <div
    ref="frame"
    class="relative flex min-h-0 flex-1 flex-col"
    @keydown.esc="dismiss"
    @keydown.alt.q="useSelection"
    @keydown.alt.m="rememberSelection"
  >
    <ConversationFind
      v-if="opened"
      ref="finder"
      :is-en="isEn"
      :messages="messages"
      :value="input"
      :total="total"
      :index="index"
      :earlier="earlier"
      :locating="locating"
      :load="loadEarlier"
      @update="update"
      @navigate="navigate"
      @jump="jumpToQuestion"
      @close="closeFind"
      @dismiss="closeFind(false)"
    />
    <span v-else-if="locating" role="status" class="self-center text-xs text-muted-foreground">
      {{ isEn ? 'Finding…' : '正在定位…' }}
    </span>
    <div
      ref="history"
      tabindex="0"
      role="log"
      :aria-label="isEn ? 'Conversation' : '对话记录'"
      aria-relevant="additions"
      class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring [overflow-anchor:none] [scrollbar-gutter:stable_both-edges]"
      @scroll.passive="onScroll"
      @wheel.passive="onWheel"
    >
      <div
        ref="content"
        class="mx-auto flex min-h-full w-full max-w-[760px] flex-col"
        :class="compact ? 'gap-4 py-4 text-sm' : 'gap-5 py-7 text-[16px]'"
      >
        <div v-if="earlier" class="flex flex-col items-center gap-1">
          <Button size="sm" variant="ghost" :disabled="earlier.busy" @click="showEarlier">
            <LoaderCircle
              v-if="earlier.busy"
              class="size-3.5 motion-safe:animate-spin"
              aria-hidden="true"
            />
            {{ isEn ? 'Load earlier messages' : '加载更早的消息' }}
          </Button>
          <span v-if="earlier.error" role="alert" class="text-sm text-destructive">{{
            earlier.error
          }}</span>
        </div>
        <slot name="empty" />
        <template
          v-for="{ message, activities, question, versions, continued } in rows"
          :key="message.id"
        >
          <div
            v-if="message.role === 'user'"
            :data-question="message.id"
            class="group ml-auto -mb-3 flex w-full min-w-0 flex-col items-end"
          >
            <form
              v-if="editing === message.id"
              class="w-full rounded-2xl bg-secondary p-3"
              @submit.prevent="submitEdit(message)"
            >
              <textarea
                v-model="editText"
                ref="editors"
                class="block min-h-24 max-h-[32vh] w-full resize-none bg-transparent px-2 leading-7 outline-none [field-sizing:content]"
                maxlength="20000"
                :aria-label="isEn ? 'Edit question' : '编辑提问'"
                @paste="editOverflow = !!oversizedPaste($event)"
                @input="editOverflow = false"
                @keydown.esc="cancelEdit"
                @keydown.enter="onEnter($event, () => submitEdit(message))"
              />
              <p v-if="editOverflow" role="alert" class="px-2 py-1 text-[13px] text-destructive">
                {{
                  isEn
                    ? 'Paste exceeds 20,000 characters. Shorten the text or attach it in a new message.'
                    : '粘贴后超过 20,000 个字符，已保留原文。请缩短内容，或在新消息中附上全文。'
                }}
              </p>
              <label
                v-if="message.attachments?.length"
                class="my-2 flex items-center gap-2 px-2 text-xs text-muted-foreground"
              >
                <input
                  type="checkbox"
                  class="size-4"
                  v-model="reuseFiles"
                  :disabled="!allowFiles || !message.attachmentIds?.length"
                />
                <span class="truncate" :title="message.attachments.join(' · ')">
                  {{
                    !allowFiles
                      ? isEn
                        ? 'File reading is off'
                        : '已关闭阅读附件工具'
                      : message.attachmentIds?.length
                        ? isEn
                          ? 'Include original files'
                          : '附上原文件'
                        : isEn
                          ? 'Reattach files to include them'
                          : '请在输入框重新附加原文件'
                  }}
                  · {{ message.attachments.join(' · ') }}
                </span>
              </label>
              <div class="mt-2 flex flex-wrap items-center justify-end gap-2">
                <span class="mr-auto text-xs text-muted-foreground">{{
                  inEditor
                    ? isEn
                      ? 'Sends a new request about the current slides.'
                      : '会以当前文稿为准，作为新消息发送。'
                    : isEn
                      ? 'The original stays in your history.'
                      : '原对话会保留在历史记录中。'
                }}</span>
                <Button size="sm" variant="ghost" @click="cancelEdit">{{
                  isEn ? 'Cancel' : '取消'
                }}</Button>
                <Button type="submit" size="sm" :disabled="!editText.trim() || !canBranch">{{
                  inEditor
                    ? isEn
                      ? 'Send again'
                      : '重新发送'
                    : isEn
                      ? 'Send as branch'
                      : '作为分支发送'
                }}</Button>
              </div>
            </form>
            <template v-else>
              <div
                v-if="message.attachments?.length"
                class="mb-1.5 flex max-w-full flex-wrap justify-end gap-1"
              >
                <template
                  v-for="(file, index) in message.attachments"
                  :key="message.attachmentIds?.[index] ?? index"
                >
                  <ChatAttachment
                    v-if="message.attachmentIds?.[index]"
                    :file="{ assetId: message.attachmentIds[index]!, filename: file }"
                    :is-en="isEn"
                    :selected="files"
                    :locked="locked"
                    @attach="emit('attach', $event)"
                  />
                  <span
                    v-else
                    class="flex min-w-0 items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs"
                  >
                    <FileText class="size-4 shrink-0" /><span class="truncate" :title="file">{{
                      file
                    }}</span>
                  </span>
                </template>
              </div>
              <div
                class="user-message"
                :data-message-id="message.id"
                :class="[
                  compact ? 'max-w-[91%]' : 'max-w-[80%]',
                  query && selected === message.id && 'match',
                ]"
              >
                {{ message.text }}
              </div>
              <div
                class="mt-1 flex items-center gap-0.5 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
                :class="!versions && 'opacity-0'"
              >
                <CopyButton
                  :text="message.text"
                  :is-en="isEn"
                  :title="isEn ? 'Copy question' : '复制提问'"
                />
                <button
                  v-if="canBranch && !message.decision"
                  type="button"
                  class="feed-action"
                  :aria-label="isEn ? 'Edit and resend' : '编辑并重发'"
                  :title="isEn ? 'Edit and resend' : '编辑并重发'"
                  @click="startEdit(message)"
                >
                  <Pencil class="size-3.5" />
                </button>
                <div
                  v-if="versions"
                  role="group"
                  :aria-label="isEn ? 'Versions' : '提问版本'"
                  class="ml-1 flex items-center text-xs tabular-nums"
                >
                  <button
                    type="button"
                    class="feed-action"
                    :aria-label="isEn ? 'Previous version' : '上一个版本'"
                    :title="isEn ? 'Previous version' : '上一个版本'"
                    :disabled="!versions.prev || sending"
                    @click="versions.prev && emit('version', versions.prev)"
                  >
                    <ChevronLeft class="size-4" />
                  </button>
                  <span>{{ versions.position }} / {{ versions.total }}</span>
                  <button
                    type="button"
                    class="feed-action"
                    :aria-label="isEn ? 'Next version' : '下一个版本'"
                    :title="isEn ? 'Next version' : '下一个版本'"
                    :disabled="!versions.next || sending"
                    @click="versions.next && emit('version', versions.next)"
                  >
                    <ChevronRight class="size-4" />
                  </button>
                </div>
              </div>
            </template>
          </div>
          <details
            v-else-if="activities.length > 1"
            class="group text-[13px] leading-5 text-muted-foreground"
          >
            <summary
              class="flex min-h-8 cursor-pointer list-none items-center gap-2 rounded-lg px-1.5 hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden"
            >
              <Wrench class="size-3.5 shrink-0" aria-hidden="true" />
              <span class="truncate">{{ activitySummary(activities) }}</span>
              <span class="shrink-0 text-xs opacity-85">{{
                isEn ? `${activities.length} tool calls` : `${activities.length} 次工具调用`
              }}</span>
              <ChevronRight class="size-3.5 shrink-0 group-open:rotate-90" aria-hidden="true" />
            </summary>
            <ol class="mt-1 max-h-48 space-y-2 overflow-y-auto pl-5" tabindex="0">
              <li v-for="activity in activities" :key="activity.id">
                <ToolActivity :is-en="isEn" :message="activity" />
              </li>
            </ol>
          </details>
          <WorkFile
            v-else-if="message.activity?.file"
            :file="message.activity.file"
            :is-en="isEn"
            @open="emit('openFile', $event)"
          />
          <ToolActivity
            v-else-if="message.role === 'system'"
            class="pl-1 text-[13px]"
            :message="message"
            :is-en="isEn"
            :saved="
              message.activity?.memory ? saved.get(memoryKey(message.activity.memory)) : undefined
            "
            @remember="emit('remember', $event)"
          />
          <article
            v-else
            class="min-w-0"
            :data-message-id="message.id"
            :class="query && selected === message.id && 'match'"
            :aria-label="isEn ? 'Assistant' : '助手'"
          >
            <DecisionText
              v-if="message.decision === 'question'"
              :text="message.text"
              :is-en="isEn"
              @expand="pauseFollowing"
            >
              <AssistantReply :text="message.text" :is-en="isEn" />
            </DecisionText>
            <div v-else data-reply>
              <AssistantReply
                :text="message.text"
                :is-en="isEn"
                :streaming="message.streaming && !offline"
                :open-table="
                  !message.streaming && !message.proposal
                    ? (view) => emit('openFile', view)
                    : undefined
                "
              />
            </div>
            <slot name="artifact" :message="message" />
            <div v-if="!message.streaming && message.text" class="mt-1.5 flex gap-0.5">
              <CopyButton
                :text="message.text"
                :is-en="isEn"
                :title="isEn ? 'Copy reply' : '复制回复'"
              />
              <button
                v-if="!message.decision && !message.proposal"
                type="button"
                class="feed-action"
                :aria-label="isEn ? 'Edit as document' : '编辑为文档'"
                :title="isEn ? 'Edit as document' : '编辑为文档'"
                @click="editDocument(message, $event)"
              >
                <FilePenLine class="size-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                class="feed-action"
                :title="isEn ? 'Download as Markdown' : '下载为 Markdown'"
                :aria-label="isEn ? 'Download as Markdown' : '下载为 Markdown'"
                @click="
                  downloadWorkFile({
                    format: 'md',
                    name: isEn ? 'Reply.md' : '回复.md',
                    content: message.text,
                  })
                "
              >
                <Download class="size-3.5" aria-hidden="true" />
              </button>
              <button
                v-if="
                  !inEditor &&
                  canBranch &&
                  !continued &&
                  !message.stopped &&
                  !message.decision &&
                  message.text.trim()
                "
                type="button"
                class="feed-action"
                :aria-label="isEn ? 'Branch in new chat' : '从此处开启新对话'"
                :title="
                  isEn
                    ? 'Start a new chat with the text up to this reply'
                    : '将截至这条回复的问答正文带入新对话'
                "
                @click="emit('newBranch', message)"
              >
                <GitBranch class="size-3.5" aria-hidden="true" />
              </button>
              <button
                v-if="
                  question &&
                  !question.decision &&
                  !message.decision &&
                  !message.proposal &&
                  canBranch
                "
                type="button"
                class="feed-action"
                :aria-label="isEn ? 'Regenerate reply' : '重新生成回复'"
                :title="
                  inEditor
                    ? isEn
                      ? 'Ask again with the current slides'
                      : '基于当前文稿重新提问'
                    : isEn
                      ? 'Regenerate in a branch'
                      : '在新分支中重新生成'
                "
                @click="regenerate(question)"
              >
                <RefreshCw class="size-3.5" />
              </button>
            </div>
            <div
              v-if="message.stopped"
              class="mt-1 flex items-center gap-2 text-[13px] text-muted-foreground"
            >
              <span role="status">{{ interruptionLabel(message, continued) }}</span>
              <Button
                v-if="canContinue && lastTurn?.id === message.id"
                variant="outline"
                size="xs"
                @click="emit('continue', message.id)"
              >
                {{ isEn ? 'Continue reply' : '继续回答' }}
              </Button>
            </div>
          </article>
          <slot v-if="message.role === 'assistant'" name="after-reply" :message="message" />
        </template>
        <div v-if="outgoing" class="user-message ml-auto max-w-[90%]">{{ outgoing }}</div>
        <div
          v-if="sending || awaitingSnapshot"
          class="flex items-center gap-2 text-[13px] text-muted-foreground"
          role="status"
        >
          <LoaderCircle class="size-4 motion-safe:animate-spin" aria-hidden="true" />
          {{
            sending
              ? isEn
                ? 'Sending…'
                : '正在发送…'
              : isEn
                ? 'Waiting for the assistant…'
                : '等待助手开始回复…'
          }}
        </div>
        <slot />
      </div>
    </div>
    <div
      v-if="selection"
      role="group"
      :aria-label="isEn ? 'Selected text' : '所选内容'"
      :style="{ left: selection.left + 'px', top: selection.top + 'px' }"
      class="absolute z-20 flex h-10 max-w-full -translate-x-1/2 items-center gap-0.5 rounded-xl border border-border bg-card px-1 shadow-md"
      @mousedown.prevent
    >
      <Button
        variant="ghost"
        size="sm"
        aria-keyshortcuts="Alt+Q"
        :disabled="selection.quote.length > quoteSpace"
        :title="isEn ? 'Quote in reply (Alt+Q)' : '引用追问（Alt+Q）'"
        @click="useSelection"
      >
        <Quote class="size-3.5" aria-hidden="true" />
        {{ isEn ? 'Ask about this' : '引用追问' }}
      </Button>
      <span class="h-4 w-px shrink-0 bg-border" aria-hidden="true" />
      <Button
        variant="ghost"
        size="sm"
        aria-keyshortcuts="Alt+M"
        :disabled="selection.text.length > 500"
        :title="
          selection.text.length > 500
            ? isEn
              ? 'Select up to 500 characters'
              : '请选择 500 字以内的内容'
            : isEn
              ? 'Save to memory (Alt+M)'
              : '存为记忆（Alt+M）'
        "
        @click="rememberSelection"
      >
        <Brain class="size-3.5" aria-hidden="true" />
        {{ isEn ? 'Remember' : '存为记忆' }}
      </Button>
    </div>
    <button
      v-if="!atLatest"
      type="button"
      class="absolute bottom-3 left-1/2 flex min-h-9 -translate-x-1/2 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-3 text-xs font-medium text-foreground shadow-sm"
      @click="returnToLatest"
    >
      <ArrowDown class="size-3.5" aria-hidden="true" />{{
        hasNewMessages ? (isEn ? 'New replies' : '有新回复') : isEn ? 'Latest' : '回到最新'
      }}
    </button>
  </div>
</template>
<script setup lang="ts">
import type {
  EarlierMessages,
  VersionTarget,
  QuestionVersions,
  MessageLocation,
} from '@/modules/conversations/message-window'
import { useMessageLocation } from '@/modules/conversations/use-message-location'
import { computed, nextTick, ref, onMounted, onBeforeUnmount, watch } from 'vue'
import {
  ArrowDown,
  Brain,
  ChevronLeft,
  ChevronRight,
  Download,
  FilePenLine,
  FileText,
  GitBranch,
  LoaderCircle,
  Pencil,
  Quote,
  RefreshCw,
  Wrench,
} from '@lucide/vue'
import type { Message } from '@aippt/protocol/types'
import {
  useConversationHistory,
  hasMessageContent,
} from '@/modules/authoring/use-conversation-history'
import type { AgentQuestion } from '@/modules/authoring/decision-input'
import { memoryKey, type MemorySuggestion, type ChatFile } from '@/modules/conversations/options'
import { downloadWorkFile, type WorkFileView } from '@/modules/conversations/work-files'
import { onEnter, oversizedPaste } from '@/modules/conversations/input'
import Button from '@/components/ui/Button.vue'
import AssistantReply from './AssistantReply.vue'
import DecisionText from './DecisionText.vue'
import CopyButton from './CopyButton.vue'
import ConversationFind from './ConversationFind.vue'
import ChatAttachment from './ChatAttachment.vue'
import ToolActivity from './ToolActivity.vue'
import WorkFile from './WorkFile.vue'
import { activityLabel } from '@/modules/conversations/tool-labels'
function activitySummary(activities: Message[]) {
  const current =
    activities.find((item) => item.activity?.status === 'running') ?? activities.at(-1)!
  return activityLabel(current.activity, current.text, props.isEn)
}
const props = defineProps<{
  messages: Message[]
  offline: boolean
  replies: ReadonlyArray<{ id: string }>
  versions?: Map<string, QuestionVersions>
  location?: MessageLocation
  earlier?: EarlierMessages
  decisions: AgentQuestion[]
  visible: boolean
  sending: boolean
  outgoing: string
  awaitingSnapshot: boolean
  compact: boolean
  inEditor: boolean
  quoteSpace: number
  canBranch: boolean
  allowFiles: boolean
  files: ChatFile[]
  locked: boolean
  canContinue: boolean
  isEn: boolean
  saved: Map<string, boolean>
}>()
const emit = defineEmits<{
  attach: [file: ChatFile]
  openFile: [view: WorkFileView]
  branch: [question: Message, text: string]
  newBranch: [reply: Message]
  version: [target: VersionTarget]
  located: []
  quote: [text: string]
  saveSelection: [text: string]
  continue: [id: string]
  remember: [suggestion: MemorySuggestion]
}>()
const editing = ref('')
function editDocument(message: Message, event: MouseEvent) {
  if (!(event.currentTarget instanceof HTMLElement)) return
  emit('openFile', {
    file: { name: props.isEn ? 'Reply.md' : '回复.md', content: message.text, format: 'md' },
    trigger: event.currentTarget,
    edit: true,
  })
}
const editors = ref<HTMLTextAreaElement[]>([])
const reuseFiles = ref(false)
const editText = ref('')
const editOverflow = ref(false)
function startEdit(message: Message) {
  editOverflow.value = false
  editing.value = message.id
  editText.value = message.text
  reuseFiles.value = props.allowFiles && !!message.attachmentIds?.length
  void nextTick(() => editors.value[0]?.focus())
}
function cancelEdit(event?: KeyboardEvent | MouseEvent) {
  if (event && 'isComposing' in event && event.isComposing) return
  editing.value = ''
  editText.value = ''
}
function regenerate(question: Message) {
  if (question.attachments?.length && (!props.allowFiles || !question.attachmentIds?.length)) {
    startEdit(question)
    return
  }
  emit('branch', question, question.text)
}
function submitEdit(message: Message) {
  if (!props.canBranch || !editText.value.trim()) return
  const question = { ...message }
  if (!props.allowFiles || !reuseFiles.value) {
    delete question.attachmentIds
    delete question.attachments
  }
  emit('branch', question, editText.value.trim())
}
// 停止时可能在片段后收到工具收尾事件，续写只以最后一条问答为准。
const lastTurn = computed(() => props.messages.findLast((item) => item.role !== 'system'))
function interruptionLabel(message: Message, continued: boolean) {
  // 中途追加或重试只结束这一段，不能让用户误以为整个任务已取消。
  if (continued || props.replies.some((item) => item.id === message.taskId))
    return props.isEn ? 'Partial reply' : '这段回复未完成'
  return props.isEn ? 'Reply stopped' : '已停止回复'
}
const rows = computed(() => {
  const rows: {
    message: Message
    activities: Message[]
    continued: boolean
    question?: Message
    versions?: QuestionVersions
  }[] = []
  let question: Message | undefined
  const prompts = new Map<string, Message>()
  for (const [index, message] of props.messages.entries()) {
    if (!hasMessageContent(message) || props.decisions.some((d) => d.decisionId === message.id))
      continue
    if (message.role === 'user') {
      question = message
      if (message.taskId) prompts.set(message.taskId, message)
    }
    const previous = rows.at(-1)
    // 来源、文件和记忆建议可以直接操作，始终放在折叠区域外。并行任务的活动各自分组。
    const activity =
      message.role === 'system' &&
      !message.activity?.memory &&
      !message.activity?.file &&
      message.activity?.tool !== 'search_web'
    if (activity && previous?.activities.length && previous.message.taskId === message.taskId)
      previous.activities.push(message)
    else
      rows.push({
        message,
        continued:
          message.stopped && lastTurn.value?.id === message.id
            ? false
            : !!message.taskId && props.messages[index + 1]?.taskId === message.taskId,
        activities: activity ? [message] : [],
        versions: props.versions?.get(message.id),
        question: message.taskId ? prompts.get(message.taskId) : question,
      })
  }
  return rows
})
const {
  history,
  content,
  atLatest,
  hasNewMessages,
  trackScroll,
  prependOffset,
  readFrom,
  scrollToLatest,
  jumpToLatest,
  pauseFollowing,
  retainPosition,
} = useConversationHistory(
  computed(() => props.decisions.at(-1)?.decisionId ?? rows.value.at(-1)?.message.id),
  computed(() => props.visible)
)
const {
  opened,
  input,
  query,
  selected,
  locating,
  total,
  index,
  clear: clearLocation,
  find,
  update,
  navigate,
} = useMessageLocation(props, {
  history,
  pause: pauseFollowing,
  consumed: () => emit('located'),
  trackScroll,
  scrollToLatest,
  loadEarlier,
})
const finder = ref<InstanceType<typeof ConversationFind>>()
let returnFocus: HTMLElement | undefined
async function openFind() {
  if (!props.visible) return
  if (!opened.value || !returnFocus?.isConnected)
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : undefined
  opened.value = true
  clearSelection()
  await nextTick()
  finder.value?.focus()
}
function closeFind(restore = true) {
  clearLocation()
  const target = returnFocus?.isConnected ? returnFocus : history.value
  returnFocus = undefined
  if (restore) target?.focus({ preventScroll: true })
}
async function jumpToQuestion(id: string) {
  clearLocation()
  await find(id)
  history.value?.focus({ preventScroll: true })
}
let paging: Promise<void> | undefined
function loadEarlier() {
  if (paging) return paging
  paging = prependEarlier().finally(() => {
    paging = undefined
  })
  return paging
}
async function prependEarlier() {
  const view = history.value
  if (!view || !props.earlier) return
  const anchor = content.value?.children[1]
  const top = anchor?.getBoundingClientRect().top
  const start = view.scrollTop
  await props.earlier.load()
  await nextTick()
  if (history.value !== view) return
  // 只补偿新插入内容产生的位移。读取期间用户继续滚动的距离必须保留。
  if (anchor?.isConnected && top !== undefined)
    prependOffset(anchor.getBoundingClientRect().top - top + view.scrollTop - start)
}
async function showEarlier() {
  await loadEarlier()
  history.value?.focus({ preventScroll: true })
}
function onWheel(event: WheelEvent) {
  if (
    event.deltaY >= 0 ||
    !props.earlier ||
    props.earlier.busy ||
    props.earlier.error ||
    locating.value
  )
    return
  const view = history.value
  if (
    !view ||
    view.scrollTop > 120 ||
    (event.target instanceof Element && event.target.closest('textarea,pre,details'))
  )
    return
  void loadEarlier()
}
const frame = ref<HTMLElement>()
const selection = ref<{ text: string; quote: string; left: number; top: number }>()
function clearSelection() {
  selection.value = undefined
}
function dismiss(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229) return
  clearSelection()
  if (opened.value) closeFind()
  else clearLocation()
}
function returnToLatest() {
  clearLocation()
  jumpToLatest()
}
function onScroll() {
  trackScroll()
  clearSelection()
}
function readSelection() {
  clearSelection()
  const range = window.getSelection()
  const rect = frame.value?.getBoundingClientRect()
  if (!props.visible || !rect?.height || !range?.rangeCount || range.isCollapsed) return
  // 同一回复内跨段落可引用，跨消息和控件的选择仍由浏览器处理。
  const reply = range.anchorNode?.parentElement?.closest('[data-reply], .user-message')
  if (!reply || !content.value?.contains(reply) || !reply.contains(range.focusNode)) return
  const text = range.toString().trim()
  if (!text) return
  const bounds = range.getRangeAt(0).getBoundingClientRect()
  if (bounds.bottom < rect.top || bounds.top > rect.bottom) return
  const center = bounds.left + bounds.width / 2 - rect.left
  const inset = Math.min(rect.width / 2, props.isEn ? 140 : 120)
  selection.value = {
    text,
    quote:
      text
        .split(/\r?\n/)
        .map((line) => '> ' + line)
        .join('\n') + '\n\n',
    left: Math.max(inset, Math.min(rect.width - inset, center)),
    top:
      bounds.top - rect.top > 48
        ? bounds.top - rect.top - 46
        : Math.max(0, Math.min(rect.height - 44, bounds.bottom - rect.top + 5)),
  }
}
function useSelection(event: MouseEvent | KeyboardEvent) {
  if (
    event instanceof KeyboardEvent &&
    (event.isComposing || event.keyCode === 229 || event.repeat)
  )
    return
  const quote = selection.value?.quote
  if (!quote || quote.length > props.quoteSpace) return
  event.preventDefault()
  emit('quote', quote)
  window.getSelection()?.removeAllRanges()
  clearSelection()
}
function rememberSelection(event: MouseEvent | KeyboardEvent) {
  if (
    event instanceof KeyboardEvent &&
    (event.isComposing || event.keyCode === 229 || event.repeat)
  )
    return
  const text = selection.value?.text
  if (!text || text.length > 500) return
  event.preventDefault()
  // 选区只用于预填，保存时由用户核对文字和个人或项目范围。
  emit('saveSelection', text)
  window.getSelection()?.removeAllRanges()
  clearSelection()
}
watch([() => props.visible, () => props.messages.at(-1)?.id, () => props.compact], clearSelection)
watch(
  () => props.visible,
  (visible) => {
    if (!visible) clearLocation()
  }
)
onMounted(() => {
  document.addEventListener('selectionchange', readSelection)
  window.addEventListener('resize', clearSelection)
})
onBeforeUnmount(() => {
  document.removeEventListener('selectionchange', readSelection)
  window.removeEventListener('resize', clearSelection)
})
defineExpose({
  openFind,
  dismissFind() {
    if (!opened.value) return false
    closeFind(false)
    return true
  },
  cancelEdit,
  readingPoint() {
    const view = history.value
    if (!view?.clientHeight || atLatest.value || locating.value || query.value) return
    const box = view.getBoundingClientRect()
    for (const item of view.querySelectorAll<HTMLElement>('[data-message-id]')) {
      const bounds = item.getBoundingClientRect()
      if (bounds.top >= box.bottom) break
      if (bounds.bottom > box.top + 24 && item.dataset.messageId)
        return { messageId: item.dataset.messageId, offset: bounds.top - box.top }
    }
  },
  readFrom(id: string) {
    const question = content.value?.querySelector<HTMLElement>(
      `[data-question="${CSS.escape(id)}"]`
    )
    if (question) {
      clearLocation()
      readFrom(question)
    }
  },
  scrollToLatest: () => {
    clearLocation()
    scrollToLatest()
  },
  pauseFollowing,
  retainPosition,
})
</script>
<style scoped>
.user-message {
  border-radius: 20px;
  background: var(--secondary);
  padding: 0.65em 1.03em;
  line-height: 1.7;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.feed-action {
  display: inline-grid;
  min-width: 28px;
  min-height: 28px;
  place-items: center;
  border-radius: 8px;
  color: var(--muted-foreground);
  cursor: pointer;
}
.feed-action:disabled {
  cursor: default;
  opacity: 0.4;
}
::highlight(chat-match) {
  background-color: #fce38c;
  color: #2f2508;
}
::highlight(chat-current) {
  background-color: #fca35f;
  color: #2f1a08;
  text-decoration: underline;
}
.feed-action:hover:enabled {
  background: var(--secondary);
  color: var(--foreground);
}
.feed-action:focus-visible {
  outline: 2px solid var(--ring);
}
</style>
