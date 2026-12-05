<template>
  <Button
    v-if="canRead && !missing"
    variant="outline"
    size="sm"
    :disabled="checking"
    @click="open($event.currentTarget)"
  >
    {{ label ?? translate('task.link.openParseTask') }}
  </Button>
  <span v-else-if="missing" class="text-xs text-muted-foreground" role="status">
    {{ translate('task.link.inaccessible') }}
  </span>
  <Alert v-if="error" tone="error">{{ error }}</Alert>
  <Dialog
    v-if="preloaded"
    class="w-[min(1080px,calc(100vw-48px))] max-w-5xl max-h-[88vh] overflow-hidden"
    labelledby="linked-task-title"
    :trigger="trigger"
    @dismiss="close"
  >
    <div class="flex min-h-0 flex-1 flex-col gap-4">
      <header class="flex items-center justify-between gap-4 border-b border-border pb-4 shrink-0">
        <DialogTitle
          as="h2"
          id="linked-task-title"
          tabindex="-1"
          class="text-lg font-semibold text-foreground focus:outline-none"
        >
          {{ translate('task.link.details') }}
        </DialogTitle>
        <Button variant="outline" size="sm" @click="close">
          {{ translate('task.link.closeDetails') }}
        </Button>
      </header>
      <div class="min-h-0 flex-1 overflow-y-auto pr-1">
        <TaskDetailPanel
          :task-id="taskId"
          :initial="preloaded"
          fresh
          embedded
          @open-deck="openDeck"
          @unavailable="unavailable"
        />
      </div>
    </div>
  </Dialog>
</template>
<script setup lang="ts">
import { onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import type { Task } from '@aippt/protocol/types'
import { DialogTitle } from 'reka-ui'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import { useSession } from '../identity/session'
import { api, isForbidden } from '../shared/api'
import { writeLocation } from '../shared/page-location'
import TaskDetailPanel from './TaskDetailPanel.vue'
import { useLocale } from './messages'

/**
 * 资料、模板、定时记录等处的“查看关联任务”入口：先核对任务仍然可读，再在模态窗口里打开它的详情。
 * 入口嵌在表单和抽屉里，用顶层模态窗口避免操作穿透到背后的内容。
 */
const props = defineProps<{ taskId: string; canRead: boolean; label?: string }>()
const { translate } = useLocale()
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
    else
      error.value = failure instanceof Error ? failure.message : translate('task.link.readFailed')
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
