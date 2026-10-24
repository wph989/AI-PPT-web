<template>
  <button ref="trigger" v-if="canRead && !missing" type="button" :disabled="checking" @click="open">
    查看解析任务
  </button>
  <span v-else-if="missing" role="status">关联任务已清理或不可访问</span>
  <p v-if="error" class="error" role="alert">{{ error }}</p>
  <section v-if="opened" class="linked-task" aria-label="关联任务详情">
    <button ref="closeButton" type="button" @click="close">关闭任务详情</button>
    <TaskCenter :initial-task-id="taskId" />
  </section>
</template>
<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { api, ApiError } from '../shared/api'
import TaskCenter from './TaskCenter.vue'
const props = defineProps<{ taskId: string; canRead: boolean }>()
const opened = ref(false),
  checking = ref(false),
  missing = ref(false),
  error = ref('')
const trigger = ref<HTMLButtonElement>(),
  closeButton = ref<HTMLButtonElement>()
async function close() {
  opened.value = false
  await nextTick()
  trigger.value?.focus()
}
async function open() {
  checking.value = true
  error.value = ''
  try {
    // 先核对任务仍可读，再打开既有详情，避免跳转到已清理的任务。
    await api.request(`/tasks/${props.taskId}`, { schema: 'Task' })
    opened.value = true
    await nextTick()
    closeButton.value?.focus()
  } catch (failure) {
    if (failure instanceof ApiError && [403, 404].includes(failure.status)) missing.value = true
    else error.value = failure instanceof Error ? failure.message : '任务读取失败'
  } finally {
    checking.value = false
  }
}
</script>
<style scoped>
.linked-task {
  position: fixed;
  inset: 80px 32px 24px 250px;
  background: white;
  overflow: auto;
  z-index: 25;
  padding: 24px;
  border: 1px solid #dbe3f1;
}
</style>
