<template>
  <span class="block min-w-0 flex-1 py-2.5">
    <span class="flex items-center gap-1.5">
      <span class="min-w-0 flex-1 truncate text-[14px] font-medium leading-5">
        <template v-for="(part, index) in title" :key="index">
          <mark v-if="part.hit">{{ part.text }}</mark>
          <template v-else>{{ part.text }}</template>
        </template>
      </span>
      <time
        :datetime="chat.updatedAt"
        class="shrink-0 text-[11px] font-normal text-muted-foreground tabular-nums"
        >{{ date }}</time
      >
    </span>
    <span
      v-if="excerpt.length"
      class="mt-1 line-clamp-2 text-[13px] font-normal leading-5 text-muted-foreground [overflow-wrap:anywhere]"
    >
      <span class="mr-1.5 text-xs font-medium">{{ speaker }}</span>
      <template v-for="(part, index) in excerpt" :key="index">
        <mark v-if="part.hit">{{ part.text }}</mark>
        <template v-else>{{ part.text }}</template>
      </template>
    </span>
    <span v-if="reply" class="mt-0.5 flex items-baseline gap-1.5 text-[13px] font-normal leading-5">
      <span class="shrink-0 text-xs font-medium text-muted-foreground">{{
        isEn ? 'Assistant' : '助手'
      }}</span>
      <span class="truncate" :title="reply.text">{{ reply.text }}</span>
    </span>
    <span
      v-if="project"
      class="mt-1 flex items-center gap-1 text-xs font-normal text-muted-foreground"
    >
      <Folder class="size-3 shrink-0" aria-hidden="true" />
      <span class="truncate">{{ project }}</span>
    </span>
  </span>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { Folder } from '@lucide/vue'
import type { AgentChat, Message } from '@aippt/protocol/types'

const props = defineProps<{
  chat: AgentChat
  message?: Message
  reply?: Message
  project?: string
  term: string
  isEn: boolean
}>()
const date = computed(() =>
  new Date(props.chat.updatedAt).toLocaleString(props.isEn ? 'en-US' : 'zh-CN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
)
const speaker = computed(() =>
  props.message?.role === 'user' ? (props.isEn ? 'You' : '你') : props.isEn ? 'Assistant' : '助手'
)
function split(text: string) {
  // 以文本节点显示来自消息的片段，标签、链接、Markdown 均不可在搜索栏执行。
  const needle = props.term.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  if (!text || !needle) return []
  return text.split(new RegExp('(' + needle + ')', 'giu')).map((value, i) => ({
    text: value,
    hit: i % 2 === 1,
  }))
}
const title = computed(() => split(props.chat.title))
const excerpt = computed(() => split(props.message?.text ?? ''))
</script>

<style scoped>
mark {
  color: var(--foreground);
  font-weight: 600;
  background: color-mix(in srgb, #fbbf24 32%, transparent);
  border-radius: 3px;
}
</style>
