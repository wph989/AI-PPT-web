<template>
  <button ref="trigger" v-if="canRead && !missing" type="button" :disabled="checking" @click="open">
    {{ label ?? '查看解析任务' }}
  </button>
  <span v-else-if="missing" role="status">关联任务已清理或不可访问</span>
  <p v-if="error" class="error" role="alert">{{ error }}</p>
  <dialog
    v-if="opened"
    ref="dialog"
    class="linked-task resource-dialog"
    aria-label="关联任务详情"
    @cancel.prevent="close"
  >
    <header class="linked-task-heading">
      <h2 tabindex="-1">关联任务详情</h2>
      <button ref="closeButton" type="button" @click="close">关闭任务详情</button>
    </header>
    <TaskCenter :initial-task-id="taskId" detail-only @open-deck="openDeck" />
  </dialog>
</template>
<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useSession } from '../identity/session'
import { api, ApiError } from '../shared/api'
import { writeLocation } from '../shared/page-location'
import TaskCenter from './TaskCenter.vue'
const props = defineProps<{ taskId: string; canRead: boolean; label?: string }>()
const session = useSession(),
  ownerId = session.me?.user.id
let active = true,
  epoch = 0
watch(
  () => [props.canRead, props.taskId, session.me?.user.id],
  () => {
    epoch++
    dialog.value?.close()
    opened.value = false
    missing.value = false
    error.value = ''
  },
  { flush: 'sync' }
)
const opened = ref(false),
  checking = ref(false),
  missing = ref(false),
  error = ref('')
const trigger = ref<HTMLButtonElement>(),
  dialog = ref<HTMLDialogElement>(),
  closeButton = ref<HTMLButtonElement>()
function openDeck(deckId: string) {
  // 关联任务可嵌在上传或定时面板中，通过统一页面位置交接，关闭原模态后重新读取文稿授权。
  dialog.value?.close()
  opened.value = false
  writeLocation('authoring', deckId)
  window.dispatchEvent(new PopStateEvent('popstate'))
}
async function close() {
  dialog.value?.close()
  opened.value = false
  await nextTick()
  trigger.value?.focus()
}
async function open() {
  if (!active || !props.canRead || checking.value || session.me?.user.id !== ownerId) return
  const request = ++epoch
  checking.value = true
  error.value = ''
  try {
    // 先核对任务仍可读，再打开既有详情，避免跳转到已清理的任务。
    await api.request(`/tasks/${props.taskId}`, { schema: 'Task' })
    if (!active || request !== epoch || !props.canRead || session.me?.user.id !== ownerId) return
    opened.value = true
    await nextTick()
    // 关联任务可从上传表单或定时记录打开；顶层模态防止背景操作穿透。
    dialog.value?.showModal()
    closeButton.value?.focus()
  } catch (failure) {
    if (!active || request !== epoch || !props.canRead) return
    if (failure instanceof ApiError && [403, 404].includes(failure.status)) missing.value = true
    else error.value = failure instanceof Error ? failure.message : '任务读取失败'
  } finally {
    checking.value = false
  }
}
onBeforeUnmount(() => {
  active = false
  epoch++
  dialog.value?.close()
})
</script>
<style scoped>
.linked-task {
  width: min(1120px, calc(100vw - 96px));
  padding: 24px;
}
.linked-task-heading {
  /* 长执行记录在模态内部滚动时，始终保留明确的关闭入口。 */
  position: sticky;
  top: -24px;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin: -24px -24px 20px;
  padding: 20px 24px;
  border-bottom: 1px solid #dce4f2;
  background: white;
}
.linked-task-heading h2 {
  margin: 0;
}
</style>
