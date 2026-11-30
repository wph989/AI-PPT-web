<template>
  <ElButton
    v-if="canRead && !missing"
    native-type="button"
    :disabled="checking"
    @click="open($event.currentTarget)"
  >
    {{ label ?? '查看解析任务' }}
  </ElButton>
  <span v-else-if="missing" role="status">关联任务已清理或不可访问</span>
  <p v-if="error" class="error" role="alert">{{ error }}</p>
  <ModalDialog
    v-if="preloaded"
    class="linked-task resource-dialog"
    labelledby="linked-task-title"
    :trigger="trigger"
    @dismiss="close"
  >
    <header>
      <h2 id="linked-task-title" tabindex="-1">关联任务详情</h2>
      <ElButton native-type="button" @click="close">关闭任务详情</ElButton>
    </header>
    <TaskDetailPanel
      :task-id="taskId"
      :initial="preloaded"
      fresh
      @open-deck="openDeck"
      @unavailable="unavailable"
    />
  </ModalDialog>
</template>
<script setup lang="ts">
import { onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { ElButton } from 'element-plus'
import type { Task } from '@aippt/protocol/types'
import { useSession } from '../identity/session'
import { api, isForbidden } from '../shared/api'
import { writeLocation } from '../shared/page-location'
import ModalDialog from '../ui/ModalDialog.vue'
import TaskDetailPanel from './TaskDetailPanel.vue'

/**
 * 资料、模板、定时记录等处的“查看关联任务”入口：先核对任务仍然可读，再在模态窗口里打开它的详情。
 * 入口嵌在表单和抽屉里，用顶层模态窗口避免操作穿透到背后的内容。
 */
const props = defineProps<{ taskId: string; canRead: boolean; label?: string }>()
const session = useSession(),
  ownerId = session.me?.user.id
const checking = ref(false),
  missing = ref(false),
  error = ref('')
/** 核对时读到的任务；有值即窗口打开，详情直接用它，不为同一份快照再读一遍。 */
const preloaded = shallowRef<Task | null>(null),
  trigger = shallowRef<HTMLElement | null>(null)
let active = true,
  epoch = 0

function close() {
  preloaded.value = null
}
function openDeck(deckId: string) {
  // 先关掉窗口，再经统一的页面位置交接：目标页面会重新读取文稿授权，离开保护也照常生效。
  close()
  writeLocation('authoring', deckId)
  window.dispatchEvent(new PopStateEvent('popstate'))
}
function unavailable(message: string, gone: boolean) {
  close()
  if (gone) missing.value = true
  else error.value = message
}
async function open(origin: EventTarget | null) {
  if (!active || !props.canRead || checking.value || session.me?.user.id !== ownerId) return
  const request = ++epoch
  trigger.value = origin instanceof HTMLElement ? origin : null
  checking.value = true
  error.value = ''
  try {
    const result = await api.request<Task>(`/tasks/${props.taskId}`, { schema: 'Task' })
    if (!active || request !== epoch || !props.canRead || session.me?.user.id !== ownerId) return
    preloaded.value = result.data
  } catch (failure) {
    if (!active || request !== epoch || !props.canRead) return
    if (isForbidden(failure)) missing.value = true
    else error.value = failure instanceof Error ? failure.message : '任务读取失败'
  } finally {
    checking.value = false
  }
}
// 逐项比较：会话被重新读取但账号没变时，已打开的任务详情和“已不可访问”的结论都不应被重置。
watch(
  [() => props.canRead, () => props.taskId, () => session.me?.user.id],
  () => {
    epoch++
    close()
    missing.value = false
    error.value = ''
  },
  { flush: 'sync' }
)
onBeforeUnmount(() => {
  active = false
  epoch++
})
</script>
<style scoped>
.linked-task {
  width: min(1120px, calc(100vw - 96px));
}
/* 窗口本身就是容器：里面的任务详情不再套一层带边框的卡片。 */
.linked-task .task-detail {
  padding: 0;
  margin: 0;
  border: 0;
}
</style>
