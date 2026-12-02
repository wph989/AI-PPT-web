<template>
  <ol class="message-list outgoing-message list-none p-0 m-0">
    <li
      class="user rounded-2xl bg-secondary/90 px-4 py-3 text-sm leading-relaxed text-foreground ml-4"
    >
      <header class="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <strong class="font-semibold text-foreground">你</strong>
        <span class="text-muted-foreground">{{ status }}</span>
      </header>
      <p class="m-0 whitespace-pre-wrap break-words">{{ text }}</p>
    </li>
  </ol>
</template>
<script setup lang="ts">
import { computed } from 'vue'
// 在受理响应返回前显示本地消息；状态由原请求决定，不能提前宣称发送成功。
const props = defineProps<{ text: string; sending: boolean; accepted: boolean; pending: boolean }>()
const status = computed(() =>
  props.sending
    ? '正在发送…'
    : props.accepted
      ? '已发送'
      : props.pending
        ? '发送结果待核对'
        : '发送失败'
)
</script>
