<template>
  <section
    class="flex min-h-0 flex-1 flex-col bg-card"
    :aria-label="isEn ? 'Presentation conversation' : '文稿对话'"
  >
    <div class="relative min-h-0 flex-1">
      <div
        ref="history"
        tabindex="0"
        role="log"
        :aria-label="isEn ? 'Conversation' : '对话记录'"
        aria-relevant="additions"
        class="h-full overflow-y-auto overscroll-contain px-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
        @scroll.passive="trackScroll"
      >
        <div ref="content" class="flex min-h-full flex-col gap-5 py-5">
          <div
            v-if="!messages.length && !outgoing && !busy && !replies.length && !decisions.length"
            class="my-auto px-2 py-3"
          >
            <h2
              class="text-balance text-[21px] leading-snug font-semibold tracking-tight text-foreground"
            >
              {{ isEn ? 'Where should we start?' : '今天想聊点什么？' }}
            </h2>
            <p class="mt-2 mb-5 text-sm leading-6 text-muted-foreground">
              {{
                fullAccess
                  ? isEn
                    ? 'I will create and edit slides without asking for confirmation.'
                    : '我会直接制作和修改当前文稿，无需确认。'
                  : isEn
                    ? 'Ask a question or describe a presentation. I will check the plan with you before making slides.'
                    : '可以先问问题，也可以说说想做的 PPT。我会先和你确认方案，再开始制作。'
              }}
            </p>
            <button
              v-for="item in suggestions"
              :key="item.text"
              class="group flex w-full cursor-pointer items-center justify-between gap-3 border-b border-border py-3 text-left text-[13px] font-medium text-foreground hover:text-blue-700 dark:hover:text-blue-300"
              type="button"
              @click="chooseSuggestion(item)"
            >
              <span>{{ item.text }}</span>
              <ArrowUpLeft
                class="size-4 shrink-0 text-muted-foreground group-hover:text-current"
                aria-hidden="true"
              />
            </button>
          </div>
          <template v-for="{ msg, activities } in conversationRows" :key="msg.id">
            <div
              v-if="msg.role === 'user'"
              class="ml-auto max-w-[90%] rounded-2xl bg-secondary px-3.5 py-2.5 text-sm leading-6 whitespace-pre-wrap [overflow-wrap:anywhere]"
            >
              {{ msg.text }}
            </div>
            <details
              v-else-if="activities.length > 1"
              class="group text-xs leading-5 text-muted-foreground"
            >
              <summary
                class="flex min-h-7 cursor-pointer list-none items-center gap-2 rounded-md px-2 hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden"
              >
                <Wrench class="size-3.5 shrink-0" aria-hidden="true" />
                {{ isEn ? `${activities.length} tool calls` : `${activities.length} 次工具调用` }}
                <ChevronRight class="size-3.5 shrink-0 group-open:rotate-90" aria-hidden="true" />
              </summary>
              <ol
                class="mt-1 max-h-40 space-y-1 overflow-y-auto pl-8 [overflow-wrap:anywhere]"
                tabindex="0"
              >
                <li v-for="item in activities" :key="item.id">{{ item.text }}</li>
              </ol>
            </details>
            <p
              v-else-if="msg.role === 'system'"
              class="flex items-start gap-2 pl-2 text-xs leading-5 text-muted-foreground [overflow-wrap:anywhere]"
            >
              <Wrench class="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              <span>{{ msg.text }}</span>
            </p>
            <div v-else class="group text-sm leading-6 [overflow-wrap:anywhere]">
              <div class="whitespace-pre-wrap">{{ msg.text }}</div>
              <button
                v-if="msg.text"
                type="button"
                class="mt-1 inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-md px-1.5 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground"
                :title="isEn ? 'Copy reply' : '复制回复'"
                :aria-label="isEn ? 'Copy reply' : '复制回复'"
                @click="copyReply(msg)"
              >
                <Check v-if="copiedId === msg.id" class="size-3.5" aria-hidden="true" />
                <Copy v-else class="size-3.5" aria-hidden="true" />
                <span v-if="copiedId === msg.id" role="status">{{
                  isEn ? 'Copied' : '已复制'
                }}</span>
                <span v-else-if="copyFailedId === msg.id" role="status">{{
                  isEn ? 'Select the text to copy' : '请选中文字复制'
                }}</span>
              </button>
            </div>
          </template>
          <div
            v-if="outgoing"
            class="ml-auto max-w-[90%] rounded-2xl bg-secondary px-3.5 py-2.5 text-sm leading-6 whitespace-pre-wrap [overflow-wrap:anywhere]"
          >
            {{ outgoing }}
          </div>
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
          <p v-if="stoppedReply" role="status" class="text-[13px] text-muted-foreground">
            {{ isEn ? 'Reply stopped' : '已停止回复' }}
          </p>
          <div
            v-if="completion && !task?.error && (generating || task?.state !== 'succeeded')"
            class="flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground"
          >
            <span>{{ completion.heading }}</span>
            <Button
              v-if="generating && task?.state === 'succeeded' && pages?.adoptedPages"
              size="xs"
              variant="ghost"
              @click="continueEditingPage"
            >
              {{ isEn ? `Continue with slide ${page}` : `继续修改第 ${page} 页` }}
            </Button>
          </div>
        </div>
      </div>
      <button
        v-if="!atLatest"
        type="button"
        class="absolute bottom-3 left-1/2 flex min-h-8 -translate-x-1/2 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-3 text-xs font-medium text-foreground shadow-sm"
        @click="jumpToLatest"
      >
        <ArrowDown class="size-3.5" aria-hidden="true" />
        {{ hasNewMessages ? (isEn ? 'New replies' : '有新回复') : isEn ? 'Latest' : '回到最新' }}
      </button>
    </div>
    <div class="shrink-0 bg-card px-3 pt-2 pb-3">
      <div
        v-if="busy && (!selectedDecision || decisionDeferred)"
        role="group"
        :aria-label="isEn ? 'Task progress' : '任务进度'"
        class="mb-1 flex items-center gap-1 px-1 text-[13px]"
      >
        <LoaderCircle
          v-if="task?.state === 'running' || task?.state === 'queued'"
          class="mr-1 size-3.5 shrink-0 text-blue-700 motion-safe:animate-spin dark:text-blue-300"
          aria-hidden="true"
        />
        <div class="min-w-0 flex-1 text-muted-foreground">
          <p class="[overflow-wrap:anywhere]">{{ authoringTaskStatus(task, isEn) }}</p>
          <p v-if="generating && pages?.plannedPages" class="text-xs tabular-nums">
            {{
              isEn
                ? `${pages.adoptedPages}/${pages.plannedPages} slides added`
                : `已写入画布 ${pages.adoptedPages}/${pages.plannedPages} 页`
            }}
          </p>
        </div>
        <button
          v-for="action in taskActions"
          :key="`composer-${action}`"
          type="button"
          :disabled="!!task && controlling.has(task.id)"
          class="min-h-7 cursor-pointer rounded-md px-2 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground"
          :title="
            action === 'cancel' && generating
              ? isEn
                ? 'Slides already added to the canvas will be kept.'
                : '停止后已写入画布的页面会保留。'
              : action === 'cancel' && escapeReply?.id === task?.id
                ? stopHint
                : undefined
          "
          :aria-label="taskActionText[action]"
          :aria-keyshortcuts="
            action === 'cancel' && escapeReply?.id === task?.id ? 'Escape' : undefined
          "
          @click="task && emit('control', action, task.id)"
        >
          {{ taskActionText[action] }}
        </button>
      </div>
      <div v-if="replies.length" class="mb-2 max-h-24 space-y-1 overflow-y-auto overscroll-contain">
        <div
          v-for="reply in replies"
          :key="reply.id"
          role="group"
          :aria-label="isEn ? 'Reply progress' : '回复进度'"
          class="flex items-center gap-2 rounded-lg bg-secondary/45 px-2 py-1 text-xs"
        >
          <LoaderCircle
            class="size-3.5 shrink-0 text-blue-700 motion-safe:animate-spin dark:text-blue-300"
            aria-hidden="true"
          />
          <span class="min-w-0 flex-1 leading-5 text-muted-foreground [overflow-wrap:anywhere]">
            {{ authoringTaskStatus(reply, isEn) }}
          </span>
          <button
            v-if="reply.allowedActions.includes('cancel')"
            type="button"
            :disabled="controlling.has(reply.id)"
            :aria-keyshortcuts="escapeReply?.id === reply.id ? 'Escape' : undefined"
            :title="escapeReply?.id === reply.id ? stopHint : undefined"
            class="min-h-7 shrink-0 cursor-pointer rounded-md px-2 font-medium text-foreground hover:bg-secondary disabled:opacity-60"
            @click="emit('control', 'cancel', reply.id)"
          >
            {{ isEn ? 'Stop reply' : '停止回复' }}
          </button>
        </div>
      </div>
      <div
        v-if="pending && !sending"
        class="mb-2 flex items-center justify-between gap-2 text-xs"
        role="status"
      >
        <span>{{ isEn ? 'Checking whether your message arrived' : '上条消息尚未确认送达' }}</span>
        <Button size="xs" variant="outline" @click="emit('retry')">{{
          isEn ? 'Check again' : '重新核对'
        }}</Button>
      </div>
      <div
        v-if="failedDraft"
        class="mb-2 flex items-center justify-between gap-2 text-xs"
        role="status"
      >
        <span class="min-w-0 truncate" :title="failedDraft">
          {{ isEn ? 'Unsent message' : '未发送消息' }} · {{ failedDraft }}
        </span>
        <Button
          size="xs"
          variant="outline"
          :disabled="locked || !!draft.trim()"
          @click="restoreDraft"
          >{{ isEn ? 'Restore to composer' : '恢复到输入框' }}</Button
        >
      </div>
      <p v-if="interrupted.size" role="status" class="mb-2 px-1 text-xs text-muted-foreground">
        {{ isEn ? 'Reconnecting to live updates…' : '正在重新连接实时更新…' }}
      </p>
      <form
        class="rounded-2xl border border-border bg-card p-2.5 transition-colors focus-within:border-blue-700 dark:focus-within:border-blue-300"
        @submit.prevent="submit"
        @keydown.stop
      >
        <div v-if="selectedDecision" class="mb-2 border-b border-border pb-2">
          <button
            v-if="decisionDeferred"
            ref="decisionReopen"
            type="button"
            :aria-label="isEn ? 'View pending question' : '查看待答问题'"
            aria-expanded="false"
            class="flex min-h-7 w-full cursor-pointer items-center gap-1.5 rounded-md px-1 text-[13px] hover:bg-secondary"
            @click="reopenDecision"
          >
            <ChevronRight class="size-4 shrink-0" aria-hidden="true" />
            <span class="shrink-0 font-medium">{{ isEn ? 'Pending' : '待回答' }}</span>
            <span class="truncate text-muted-foreground">{{ selectedDecision.message }}</span>
          </button>
          <section
            v-else
            ref="decisionPanel"
            :aria-labelledby="decisionTitleId"
            class="max-h-[min(26dvh,240px)] overflow-y-auto overscroll-contain"
            @keydown.stop="onDecisionKeydown"
          >
            <h3 :id="decisionTitleId" class="sr-only">{{ decisionTitle(selectedDecision) }}</h3>
            <div
              v-if="multiple"
              class="sticky top-0 z-10 mb-1 flex items-center gap-1 bg-card py-0.5"
            >
              <RovingFocusGroup
                as="div"
                role="toolbar"
                :aria-label="isEn ? 'Switch question' : '切换问题'"
                loop
                class="flex gap-1"
              >
                <RovingFocusItem
                  v-for="(question, index) in decisions"
                  :key="question.decisionId"
                  as="button"
                  type="button"
                  :aria-pressed="index === currentIndex"
                  :active="index === currentIndex"
                  :aria-label="questionLabel(index)"
                  :title="[question.message, answers[index]?.text].filter(Boolean).join('\n')"
                  :aria-description="answers[index]?.text"
                  class="inline-flex h-7 w-9 cursor-pointer items-center justify-center gap-0.5 rounded-md px-1.5 text-xs font-medium tabular-nums hover:bg-secondary aria-pressed:bg-foreground aria-pressed:text-background focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                  @click="currentIndex = index"
                >
                  {{ index + 1 }}<Check v-if="answers[index]" class="size-3.5" aria-hidden="true" />
                </RovingFocusItem>
              </RovingFocusGroup>
              <span class="ml-auto text-xs text-muted-foreground">{{
                isEn
                  ? `${answeredCount}/${decisions.length} answered`
                  : `已答 ${answeredCount}/${decisions.length}`
              }}</span>
              <Button
                type="button"
                size="xs"
                :disabled="locked || answeredCount !== decisions.length"
                @click="sendAnswers"
                >{{ isEn ? 'Submit answers' : '提交回答' }}</Button
              >
            </div>
            <div class="flex items-start gap-1">
              <p
                class="min-w-0 flex-1 px-1 py-0.5 text-[13px] leading-5 font-medium whitespace-pre-wrap [overflow-wrap:anywhere]"
              >
                {{ selectedDecision.message }}
              </p>
              <button
                type="button"
                class="inline-grid size-6 shrink-0 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"
                :title="isEn ? 'Answer later (Esc)' : '稍后回答（Esc）'"
                :aria-label="isEn ? 'Answer later' : '稍后回答'"
                aria-expanded="true"
                @click="deferDecision"
              >
                <ChevronDown class="size-4" aria-hidden="true" />
              </button>
            </div>
            <RovingFocusGroup
              :key="selectedDecision.decisionId"
              as="div"
              role="toolbar"
              :aria-label="selectedDecision.message"
              loop
              class="mt-1.5 flex flex-wrap gap-1.5 p-0.5"
            >
              <RovingFocusItem
                v-for="(option, index) in selectedDecision.options"
                :key="option.const"
                as="button"
                type="button"
                data-decision-option
                :aria-pressed="multiple ? isSelected(option) : undefined"
                :active="isSelected(option)"
                :focusable="!locked"
                :disabled="locked"
                class="inline-flex min-h-8 max-w-full cursor-pointer items-center gap-1.5 rounded-lg border border-border px-2 py-1 text-left text-[13px] leading-5 hover:border-blue-600 hover:bg-secondary aria-pressed:border-blue-700 aria-pressed:bg-blue-50 aria-pressed:text-blue-900 dark:aria-pressed:bg-blue-950 dark:aria-pressed:text-blue-100 focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-wait disabled:opacity-60"
                @click="chooseOption(option)"
              >
                <Check v-if="isSelected(option)" class="size-3.5 shrink-0" aria-hidden="true" />
                <span
                  v-else
                  class="text-xs tabular-nums text-muted-foreground"
                  aria-hidden="true"
                  >{{ index + 1 }}</span
                >
                <span class="min-w-0 [overflow-wrap:anywhere]">{{ option.title }}</span>
              </RovingFocusItem>
              <RovingFocusItem
                as="button"
                type="button"
                data-decision-option
                :focusable="!locked"
                :disabled="locked"
                :aria-label="customTitle"
                :aria-expanded="customMode"
                :aria-description="customPreview"
                :title="customPreview"
                class="inline-flex min-h-8 max-w-full cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-[13px] font-medium text-blue-800 hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60 dark:text-blue-200"
                @click="openCustom"
              >
                <Pencil class="size-3.5 shrink-0" aria-hidden="true" />
                <span class="max-w-40 truncate">{{ customPreview || customTitle }}</span>
              </RovingFocusItem>
            </RovingFocusGroup>
            <div v-if="customMode" class="mt-1.5 flex flex-col gap-1.5 px-0.5 pb-0.5" @keydown.stop>
              <textarea
                ref="customInput"
                v-model="customText"
                rows="2"
                :maxlength="selectedDecision.custom.maxLength"
                :readonly="locked"
                :aria-label="customTitle"
                :aria-description="selectedDecision.message"
                :placeholder="isEn ? 'Type your answer here…' : '在这里输入你的回答…'"
                class="block max-h-24 min-h-14 w-full resize-none rounded-lg border border-border bg-secondary/35 px-2.5 py-1.5 text-sm leading-5 outline-none placeholder:text-muted-foreground focus:border-blue-700 dark:focus:border-blue-300"
                @keydown.esc="leaveCustom"
                @keydown.enter="onEnter($event, finishCustom)"
              />
              <div class="flex items-center justify-end gap-2">
                <Button type="button" variant="ghost" size="xs" @click="leaveCustom">{{
                  isEn ? 'Back' : '返回选项'
                }}</Button>
                <Button
                  type="button"
                  size="xs"
                  :variant="multiple ? 'outline' : 'default'"
                  :disabled="locked || !customText.trim()"
                  @click="finishCustom"
                >
                  {{
                    multiple ? (isEn ? 'Done' : '完成填写') : isEn ? 'Submit answer' : '提交回答'
                  }}
                </Button>
              </div>
            </div>
          </section>
        </div>
        <textarea
          ref="composer"
          v-model="draft"
          rows="2"
          maxlength="20000"
          :aria-label="isEn ? 'Message the assistant' : '给助手发消息'"
          :placeholder="
            busy
              ? isEn
                ? 'Ask a question or adjust your slides…'
                : '继续提问，或告诉我想改哪里…'
              : isEn
                ? 'Ask a question or describe your slides…'
                : '问个问题，或说说你的 PPT 想法…'
          "
          class="block max-h-40 min-h-12 w-full resize-none bg-transparent px-1 text-sm leading-6 placeholder:text-muted-foreground outline-none [field-sizing:content]"
          @keydown.enter="onEnter($event, submit)"
          @keydown.esc="stopReply"
        />
        <div class="mt-2 flex flex-wrap items-center justify-between gap-1">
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
              @click="scope = choice.id"
            >
              {{ choice.text }}
            </button>
          </div>
          <AuthoringMode v-model="fullAccess" :is-en="isEn" />
          <button
            type="submit"
            :aria-label="isEn ? 'Send message' : '发送消息'"
            :title="isEn ? 'Send (Enter)' : '发送（Enter）'"
            class="inline-grid size-9 shrink-0 cursor-pointer place-items-center rounded-full bg-foreground text-background transition-colors hover:bg-blue-700 hover:text-white disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground"
            :disabled="locked || !draft.trim()"
          >
            <LoaderCircle
              v-if="sending"
              class="size-4 motion-safe:animate-spin"
              aria-hidden="true"
            />
            <ArrowUp v-else class="size-5" aria-hidden="true" />
          </button>
        </div>
      </form>
    </div>
    <p class="sr-only" role="status">
      {{ visible && selectedDecision ? selectedDecision.message : taskAnnouncement }}
    </p>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'
import AuthoringMode from '../components/AuthoringMode.vue'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpLeft,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  LoaderCircle,
  Pencil,
  Wrench,
} from '@lucide/vue'
import type { Message, Task, TaskAction } from '@aippt/protocol/types'
import type {
  AgentAnswer,
  AgentChoice,
  AgentQuestion,
} from '@/modules/authoring/agent-decision-run'
import Button from '@/components/ui/Button.vue'
import { RovingFocusGroup, RovingFocusItem } from 'reka-ui'
import { agentTaskCompletion, isGenerationTask } from '@/modules/authoring/agent-task-completion'
import { useLocale } from '@/modules/i18n'
import {
  hasMessageContent,
  useConversationHistory,
} from '@/modules/authoring/use-conversation-history'
import { isTaskFinished } from '@/modules/authoring/task-state'
import { authoringTaskStatus } from '@/modules/authoring/authoring-wait'

const props = defineProps<{
  visible: boolean
  messages: Message[]
  decisions: AgentQuestion[]
  task: Task | null
  replies: Task[]
  awaitingSnapshot: boolean
  interrupted: Set<string>
  stoppedReply: Task | null
  sending: boolean
  pending: boolean
  failedDraft?: string
  outgoing: string
  disabled: boolean
  controlling: Set<string>
  page: number
}>()
const emit = defineEmits<{
  send: [answer?: AgentAnswer]
  control: [action: TaskAction, id: string]
  retry: []
  restoreDraft: []
}>()
const draft = defineModel<string>('draft', { required: true })
const scope = defineModel<'deck' | 'page'>('scope', { required: true })
const fullAccess = defineModel<boolean>('fullAccess', { required: true })
const composer = ref<HTMLTextAreaElement>()
async function restoreDraft() {
  emit('restoreDraft')
  await nextTick()
  composer.value?.focus()
}
const { locale } = useLocale()
const isEn = computed(() => locale.value === 'en-US')
const busy = computed(() => props.task && !isTaskFinished(props.task))
const generating = computed(() => !!props.task && isGenerationTask(props.task))
const stopHint = computed(() => (isEn.value ? 'Stop reply (Esc)' : '停止回复（Esc）'))
const escapeReply = computed(() => {
  // Esc 只控制输入框对应的唯一回复。整稿、改稿或多条并行回复须用各自的按钮停止。
  if (props.sending || props.awaitingSnapshot || props.decisions.length || props.replies.length > 1)
    return null
  const reply = props.replies[0] ?? props.task
  if (!reply || isGenerationTask(reply) || reply.progress.phase === 'slide_edit') return null
  return ['queued', 'running'].includes(reply.state) && reply.allowedActions.includes('cancel')
    ? reply
    : null
})
function stopReply(event: KeyboardEvent) {
  const reply = escapeReply.value
  if (!reply || event.isComposing || event.keyCode === 229 || event.repeat) return
  event.preventDefault()
  event.stopPropagation()
  if (!props.controlling.has(reply.id)) emit('control', 'cancel', reply.id)
}
const taskActions = computed(() =>
  (['pause', 'resume', 'cancel'] as const).filter((action) =>
    props.task?.allowedActions.includes(action)
  )
)
const taskActionText = computed<Record<'pause' | 'resume' | 'cancel', string>>(() =>
  generating.value
    ? {
        pause: isEn.value ? 'Pause generation' : '暂停生成',
        resume: isEn.value ? 'Continue generation' : '继续生成',
        cancel: isEn.value ? 'Stop generation' : '停止生成',
      }
    : {
        pause: isEn.value ? 'Pause' : '暂停',
        resume: isEn.value ? 'Resume' : '继续',
        cancel: isEn.value ? 'Stop reply' : '停止回复',
      }
)
const finished = computed(() => !!props.task && isTaskFinished(props.task))
const completion = computed(() =>
  finished.value && props.task ? agentTaskCompletion(props.task, isEn.value) : undefined
)
const locked = computed(() => props.disabled || props.sending || props.pending)
const decisionTitleId = useId()
const decisionPanel = ref<HTMLElement>()
const decisionReopen = ref<HTMLButtonElement>()
const decisionDeferred = ref(false)
const currentIndex = ref(0)
const multiple = computed(() => props.decisions.length > 1)
const selectedDecision = computed(() => props.decisions[currentIndex.value])
const drafts = ref<Record<string, { choice?: string; text: string }>>({})
const editingId = ref('')
const customMode = computed(
  () => !decisionDeferred.value && editingId.value === selectedDecision.value?.decisionId
)
const customTitle = computed(() =>
  isEn.value ? 'Other answer' : (selectedDecision.value?.custom.title ?? '自定义回答')
)
const customInput = ref<HTMLTextAreaElement>()
const customText = computed({
  get: () => drafts.value[editingId.value]?.text ?? '',
  set: (text: string) => {
    if (customMode.value) drafts.value[editingId.value] = { text }
  },
})
const answers = computed(() =>
  props.decisions.map((decision) => {
    const saved = drafts.value[decision.decisionId]
    const option = decision.options.find((item) => item.const === saved?.choice)
    if (option) return { decision, choice: option.const, text: option.title }
    if (saved && !saved.choice && saved.text.trim()) return { decision, text: saved.text.trim() }
    return undefined
  })
)
const answeredCount = computed(() => answers.value.filter(Boolean).length)
const customPreview = computed(() => {
  const current = answers.value[currentIndex.value]
  return !customMode.value && current && !('choice' in current) ? current.text : undefined
})
watch(
  () => props.decisions.map((item) => item.decisionId).join(','),
  (ids) => {
    // 轮询同一批问题和来回切题都保留选择。新一轮才清空问题草稿。
    currentIndex.value = 0
    drafts.value = {}
    editingId.value = ''
    decisionDeferred.value = !!ids && !!draft.value.trim()
  },
  { immediate: true }
)
watch(currentIndex, () => {
  editingId.value = ''
  if (decisionPanel.value) decisionPanel.value.scrollTop = 0
})
const pages = computed(() => props.task?.progress.pageProgress)
const taskAnnouncement = computed(() => completion.value?.announcement ?? '')
const scopes = computed(() => [
  { id: 'deck' as const, text: isEn.value ? 'All slides' : '整份文稿' },
  { id: 'page' as const, text: isEn.value ? `Slide ${props.page}` : `当前第 ${props.page} 页` },
])
const suggestions = computed(() => [
  {
    text: isEn.value ? 'Discuss an idea first' : '先聊聊思路',
    prompt: isEn.value ? 'Help me think through ' : '帮我梳理一下思路，主题是',
    scope: 'deck' as const,
  },
  {
    text: isEn.value ? 'Plan a presentation' : '一起拟一份 PPT 方案',
    prompt: isEn.value ? 'Plan a presentation for ' : '我想做一份 PPT，听众是',
    scope: 'deck' as const,
  },
  {
    text: isEn.value ? 'Improve this slide' : '看看这页可以怎么改',
    prompt: isEn.value
      ? 'How could I improve this slide?'
      : '这一页有哪些可以改进的地方？先给建议。',
    scope: 'page' as const,
  },
])
const visibleMessages = computed(() =>
  props.messages.filter(
    (msg) => hasMessageContent(msg) && !props.decisions.some((d) => d.decisionId === msg.id)
  )
)
const conversationRows = computed(() => {
  // 连续的工具回执按首条消息固定身份。新活动到达时保留展开状态，不跨过用户或助手正文。
  const rows: { msg: Message; activities: Message[] }[] = []
  for (const msg of visibleMessages.value) {
    const previous = rows.at(-1)
    if (msg.role === 'system' && previous?.msg.role === 'system') previous.activities.push(msg)
    else rows.push({ msg, activities: msg.role === 'system' ? [msg] : [] })
  }
  return rows
})
const { history, content, atLatest, hasNewMessages, trackScroll, scrollToLatest, jumpToLatest } =
  useConversationHistory(
    computed(() => props.decisions.at(-1)?.decisionId ?? visibleMessages.value.at(-1)?.id),
    computed(() => props.visible)
  )
function focus() {
  void nextTick(() => composer.value?.focus({ preventScroll: true }))
}
function chooseSuggestion(item: (typeof suggestions.value)[number]) {
  scope.value = item.scope
  draft.value = item.prompt
  focus()
}
function decisionTitle(decision: AgentQuestion) {
  if (decision.reason === 'high_impact_confirmation')
    return isEn.value ? 'Review the plan' : '请确认方案'
  return isEn.value ? 'One detail to check' : '有个细节想和你确认'
}
function deferDecision() {
  if (!selectedDecision.value) return
  decisionDeferred.value = true
  editingId.value = ''
  void nextTick(() => decisionReopen.value?.focus())
}
function decisionButtons() {
  return Array.from(
    decisionPanel.value?.querySelectorAll<HTMLButtonElement>('[data-decision-option]:enabled') ?? []
  )
}
function reopenDecision() {
  decisionDeferred.value = false
  void nextTick(() => decisionButtons()[0]?.focus())
}
function onDecisionKeydown(event: KeyboardEvent) {
  if (event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return
  if (event.key === 'Escape') {
    event.preventDefault()
    deferDecision()
    return
  }
  const buttons = decisionButtons()
  if (!buttons.length) return
  if (/^[1-9]$/.test(event.key) && buttons[Number(event.key) - 1]) {
    // 数字键只移动选项焦点，仍需 Enter 确认，避免误启动生成。
    event.preventDefault()
    buttons[Number(event.key) - 1]?.focus()
  }
}
function questionLabel(index: number) {
  const done = !!answers.value[index]
  return isEn.value
    ? `Question ${index + 1}, ${done ? 'answered' : 'unanswered'}`
    : `第 ${index + 1} 题，${done ? '已答' : '待答'}`
}
function isSelected(option: AgentChoice) {
  const id = selectedDecision.value?.decisionId
  return !!id && drafts.value[id]?.choice === option.const
}
function chooseOption(option: AgentChoice) {
  const decision = selectedDecision.value
  if (!decision || locked.value) return
  const id = decision.decisionId
  drafts.value[id] = { choice: option.const, text: drafts.value[id]?.text ?? '' }
  editingId.value = ''
  if (!multiple.value) sendAnswers()
}
function openCustom() {
  const id = selectedDecision.value?.decisionId
  if (!id || locked.value) return
  // 切到自填后只认用户写的内容，不能把之前勾选的选项悄悄提交。
  drafts.value[id] = { text: drafts.value[id]?.text ?? '' }
  editingId.value = id
  void nextTick(() => customInput.value?.focus())
}
function finishCustom() {
  if (locked.value || !customMode.value || !customText.value.trim()) return
  drafts.value[editingId.value] = { text: customText.value }
  if (multiple.value) leaveCustom()
  else sendAnswers()
}
function leaveCustom(event?: KeyboardEvent | MouseEvent) {
  if (!customMode.value || (event && 'isComposing' in event && event.isComposing)) return
  event?.preventDefault()
  editingId.value = ''
  void nextTick(() => decisionButtons().at(-1)?.focus())
}
function sendAnswers() {
  const complete = answers.value.filter((answer): answer is NonNullable<typeof answer> => !!answer)
  if (locked.value || !complete.length || complete.length !== props.decisions.length) return
  emit('send', complete)
  scrollToLatest()
  focus()
}
function continueEditingPage() {
  scope.value = 'page'
  draft.value = isEn.value
    ? `Please help me improve slide ${props.page}.`
    : `请帮我继续优化第 ${props.page} 页。`
  focus()
}
function submit() {
  if (locked.value || !draft.value.trim()) return
  emit('send')
  scrollToLatest()
  focus()
}
function onEnter(event: KeyboardEvent, action: () => void) {
  // 中文输入法用回车选词，选词和长按都不能提交消息。
  if (event.isComposing || event.keyCode === 229 || event.shiftKey || event.altKey) return
  event.preventDefault()
  if (!event.repeat) action()
}
const copiedId = ref(''),
  copyFailedId = ref('')
let resetCopy: number | undefined
async function copyReply(msg: Message) {
  try {
    await navigator.clipboard.writeText(msg.text)
    copiedId.value = msg.id
    copyFailedId.value = ''
  } catch {
    copiedId.value = ''
    copyFailedId.value = msg.id
  }
  window.clearTimeout(resetCopy)
  resetCopy = window.setTimeout(() => {
    copiedId.value = ''
    copyFailedId.value = ''
  }, 2000)
}
onBeforeUnmount(() => window.clearTimeout(resetCopy))
</script>
