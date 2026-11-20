<template>
  <ol class="message-list outgoing-message">
    <li class="user">
      <header>
        <strong>你</strong><span class="muted">{{ status }}</span>
      </header>
      <p>{{ text }}</p>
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
