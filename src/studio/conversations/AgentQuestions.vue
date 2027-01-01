<template>
  <div v-if="selectedDecision" class="rounded-2xl border border-border bg-card px-4 py-3 shadow-xs">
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
      class="min-w-0"
      @keydown.stop="onDecisionKeydown"
    >
      <h3 :id="decisionTitleId" class="mb-2 px-1 text-[15px] font-semibold">
        {{ decisionTitle(selectedDecision) }}
      </h3>
      <div v-if="multiple" class="sticky top-0 z-10 mb-1 flex items-center gap-1 bg-card py-0.5">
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
        <div
          class="min-w-0 flex-1 space-y-3 px-1 py-0.5 text-[14px] leading-6 whitespace-pre-wrap [overflow-wrap:anywhere]"
        >
          <DecisionText
            :key="selectedDecision.decisionId"
            :text="selectedDecision.message"
            :is-en="isEn"
            @expand="$emit('expand')"
          />
        </div>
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
        class="mt-3 flex flex-wrap gap-2 p-0.5"
      >
        <RovingFocusItem
          v-for="(option, index) in selectedDecision.options"
          :key="option.const"
          as="button"
          type="button"
          data-decision-option
          :aria-pressed="multiple ? isSelected(option) : undefined"
          :active="isSelected(option)"
          :class="{ 'primary-option': !index && option.title === '确认，开始生成' }"
          :focusable="!locked"
          :disabled="locked"
          class="inline-flex min-h-8 max-w-full cursor-pointer items-center gap-1.5 rounded-lg border border-border px-2 py-1 text-left text-[13px] leading-5 hover:border-blue-600 hover:bg-secondary aria-pressed:border-blue-700 aria-pressed:bg-blue-50 aria-pressed:text-blue-900 dark:aria-pressed:bg-blue-950 dark:aria-pressed:text-blue-100 focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-wait disabled:opacity-60"
          @click="chooseOption(option)"
        >
          <Check v-if="isSelected(option)" class="size-3.5 shrink-0" aria-hidden="true" />
          <span
            v-else-if="multiple"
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
            {{ multiple ? (isEn ? 'Done' : '完成填写') : isEn ? 'Submit answer' : '提交回答' }}
          </Button>
        </div>
      </div>
    </section>
  </div>
</template>
<script setup lang="ts">
import { computed, nextTick, ref, useId, watch, toRef } from 'vue'
import { RovingFocusGroup, RovingFocusItem } from 'reka-ui'
import { Check, ChevronDown, ChevronRight, Pencil } from '@lucide/vue'
import Button from '@/components/ui/Button.vue'
import DecisionText from './DecisionText.vue'
import type { AgentAnswer, AgentChoice, AgentQuestion } from '@/modules/authoring/decision-input'
import { onEnter } from '@/modules/conversations/input'

const props = defineProps<{
  decisions: AgentQuestion[]
  isEn: boolean
  locked: boolean
  draft: string
}>()
const emit = defineEmits<{ send: [answer: AgentAnswer]; expand: [] }>()
const isEn = toRef(props, 'isEn')
const locked = toRef(props, 'locked')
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
    decisionDeferred.value = !!ids && !!props.draft.trim()
  },
  { immediate: true }
)
watch(currentIndex, () => {
  editingId.value = ''
  if (decisionPanel.value) decisionPanel.value.scrollTop = 0
})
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
}

defineExpose({
  expanded: computed(() => !!selectedDecision.value && !decisionDeferred.value),
  customMode,
})
</script>
<style scoped>
.primary-option {
  background: var(--foreground);
  border-color: var(--foreground);
  color: var(--background);
  padding-inline: 14px;
}
.primary-option:hover {
  background: #1d4ed8;
  color: white;
}
</style>
