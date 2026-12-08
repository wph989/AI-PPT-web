<template>
  <ol class="studio-status-text message-list outgoing-message list-none p-0 m-0">
    <li class="flex flex-col items-end">
      <div
        class="user max-w-[82%] rounded-2xl bg-secondary px-4 py-2.5 text-body leading-[1.6] text-foreground"
      >
        <span class="sr-only">{{ translate('你') }}</span>
        <p class="m-0 whitespace-pre-wrap break-words">{{ text }}</p>
      </div>
      <span class="mt-1 px-1 text-supporting text-muted-foreground">{{ status }}</span>
    </li>
  </ol>
</template>
<script setup lang="ts">
import { translate } from './messages'

import { computed } from 'vue'
// 在受理响应返回前显示本地消息；状态由原请求决定，不能提前宣称发送成功。
const props = defineProps<{ text: string; sending: boolean; accepted: boolean; pending: boolean }>()
const status = computed(() =>
  props.sending
    ? translate('正在发送…')
    : props.accepted
      ? translate('已发送')
      : props.pending
        ? translate('发送结果待核对')
        : translate('发送失败')
)
</script>
