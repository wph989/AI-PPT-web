<template>
  <div
    ref="panel"
    role="search"
    :aria-label="isEn ? 'Matches in chat' : '对话内匹配'"
    class="relative z-10 mx-auto w-full max-w-[792px] shrink-0 px-4 py-1 text-[13px]"
    @keydown.stop="keyDown"
  >
    <div class="flex min-h-10 w-full items-center gap-1 rounded-xl bg-secondary/70 px-2">
      <Search class="mx-1 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <input
        ref="field"
        v-model="input"
        type="search"
        maxlength="100"
        :placeholder="isEn ? 'Search messages' : '查找对话内容'"
        :aria-label="isEn ? 'Find in chat' : '在对话中查找'"
        class="min-w-0 flex-1 rounded-md bg-transparent px-1 py-1.5 text-sm outline-none placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
      />
      <span v-if="term" role="status" class="shrink-0 text-xs text-muted-foreground tabular-nums">
        {{
          locating
            ? isEn
              ? 'Finding…'
              : '查找中…'
            : index < 0
              ? earlier
                ? isEn
                  ? 'No match yet'
                  : '暂未找到'
                : isEn
                  ? 'No matches'
                  : '无匹配'
              : index + 1 + ' / ' + total + (earlier ? '+' : '')
        }}
      </span>
      <template v-if="term">
        <button
          type="button"
          class="action"
          :aria-label="isEn ? 'Earlier match' : '上一条匹配'"
          :title="isEn ? 'Earlier match (Shift+Enter)' : '上一条匹配（Shift+Enter）'"
          :disabled="locating || (total < 2 && !earlier)"
          @click="emit('navigate', -1)"
        >
          <ChevronUp class="size-4" />
        </button>
        <button
          type="button"
          class="action"
          :aria-label="isEn ? 'Later match' : '下一条匹配'"
          :title="isEn ? 'Later match (Enter)' : '下一条匹配（Enter）'"
          :disabled="locating || total < 2"
          @click="emit('navigate', 1)"
        >
          <ChevronDown class="size-4" />
        </button>
      </template>
      <button
        type="button"
        class="action"
        :aria-label="isEn ? 'Close search' : '关闭对话内搜索'"
        :title="isEn ? 'Close search (Esc)' : '关闭对话内搜索（Esc）'"
        @click="emit('close')"
      >
        <X class="size-4" />
      </button>
    </div>
    <div
      v-if="term && earlier && !locating && index <= 0"
      class="flex items-center gap-2 px-2 pt-1"
    >
      <span v-if="earlier.error" class="text-destructive" role="alert">{{ earlier.error }}</span>
      <Button
        size="xs"
        variant="ghost"
        class="ml-auto"
        :disabled="earlier.busy"
        @click="emit('navigate', -1)"
      >
        {{ isEn ? 'Search earlier messages' : '查找更早的消息' }}
      </Button>
    </div>
    <nav
      v-if="!term"
      ref="menu"
      class="absolute inset-x-4 top-full max-h-[min(34vh,340px)] overflow-y-auto overscroll-contain rounded-xl bg-card p-1.5 shadow-lg ring-1 ring-foreground/10"
      :aria-label="isEn ? 'Jump to a question' : '跳转到提问'"
    >
      <p class="px-2 py-1.5 text-xs font-medium text-muted-foreground">
        {{
          questions.length
            ? isEn
              ? 'Jump to a question'
              : '跳转到提问'
            : isEn
              ? 'No questions on this page'
              : '当前没有可跳转的提问'
        }}
      </p>
      <button
        v-for="question in questions"
        :key="question.id"
        type="button"
        class="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-lg px-2 text-left hover:bg-secondary focus-visible:bg-secondary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
        :title="question.text.slice(0, 300)"
        @click="emit('jump', question.id)"
      >
        <MessageSquare class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span class="truncate">{{ question.text.slice(0, 300) }}</span>
      </button>
      <span v-if="earlier?.error" class="text-destructive" role="alert">{{ earlier.error }}</span>
      <Button
        v-if="questions.length < all.length || earlier"
        class="w-full"
        size="sm"
        variant="ghost"
        :disabled="earlier?.busy"
        @click="more"
      >
        {{ isEn ? 'Earlier questions' : '更早的提问' }}
      </Button>
    </nav>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { ChevronDown, ChevronUp, MessageSquare, Search, X } from '@lucide/vue'
import type { Message } from '@aippt/protocol/types'
import type { EarlierMessages } from '@/modules/conversations/message-window'
import Button from '@/components/ui/Button.vue'

const props = defineProps<{
  value: string
  isEn: boolean
  locating: boolean
  messages: Message[]
  index: number
  total: number
  earlier?: EarlierMessages
  load: () => Promise<void>
}>()
const emit = defineEmits<{
  update: [value: string]
  close: []
  dismiss: []
  navigate: [step: number]
  jump: [id: string]
}>()
const panel = ref<HTMLElement>()
const field = ref<HTMLInputElement>()
const menu = ref<HTMLElement>()
const limit = ref(30)
const input = computed({
  get: () => props.value,
  set: (text: string) => emit('update', text),
})
const term = computed(() => input.value.trim())
const all = computed(() => props.messages.filter((message) => message.role === 'user').reverse())
const questions = computed(() => all.value.slice(0, limit.value))

function outside(event: Event) {
  // 目录是临时菜单，离开时让焦点留在用户选择的控件上。已有关键词时保留查找条便于对照。
  if (!term.value && event.target instanceof Node && !panel.value?.contains(event.target))
    emit('dismiss')
}
onMounted(() => {
  document.addEventListener('pointerdown', outside, true)
  document.addEventListener('focusin', outside, true)
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', outside, true)
  document.removeEventListener('focusin', outside, true)
})

function focus() {
  field.value?.focus({ preventScroll: true })
  field.value?.select()
}
function entries() {
  return Array.from(menu.value?.querySelectorAll<HTMLButtonElement>('button:enabled') ?? [])
}
async function more() {
  const index = questions.value.length
  if (index === all.value.length) await props.load()
  limit.value += 30
  await nextTick()
  if (menu.value?.contains(document.activeElement) || document.activeElement === document.body)
    entries()[index]?.focus()
}
function keyDown(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229 || event.altKey || event.metaKey || event.ctrlKey)
    return
  if (event.key === 'Escape') {
    event.preventDefault()
    emit('close')
    return
  }
  const typing = event.target === field.value
  if (term.value) {
    if (!typing || !['Enter', 'ArrowUp', 'ArrowDown'].includes(event.key)) return
    event.preventDefault()
    if (!event.repeat) emit('navigate', event.shiftKey || event.key === 'ArrowUp' ? -1 : 1)
    return
  }
  // 焦点真正移入提问按钮，读屏可直接朗读原文，回车和空格沿用按钮的原生语义。
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
  const items = entries()
  const index = items.indexOf(document.activeElement as HTMLButtonElement)
  if (!typing && index < 0) return
  event.preventDefault()
  const next = typing
    ? event.key === 'ArrowDown'
      ? 0
      : items.length - 1
    : index + (event.key === 'ArrowDown' ? 1 : -1)
  if (items[next]) items[next]?.focus()
  else focus()
}
defineExpose({ focus })
</script>

<style scoped>
.action {
  display: grid;
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  place-items: center;
  cursor: pointer;
  border-radius: 8px;
}
.action:disabled {
  cursor: default;
  opacity: 0.4;
}
.action:hover:enabled {
  background: var(--card);
}
.action:focus-visible {
  outline: 2px solid var(--ring);
}
</style>
