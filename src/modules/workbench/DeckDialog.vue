<template>
  <Dialog
    open
    :labelledby="titleId"
    :title="title"
    :trigger="trigger"
    :show-close="true"
    :close-disabled="busy"
    class="deck-dialog max-w-lg break-words"
    @dismiss="close"
  >
    <div class="space-y-4">
      <slot />
    </div>
  </Dialog>
</template>
<script setup lang="ts">
import Dialog from '@/components/ui/Dialog.vue'

/** 新建、改名与生命周期操作共用的文稿窗口外壳：标题、关闭入口和统一模态行为。 */
const props = defineProps<{
  titleId: string
  title: string
  /** 请求进行中不能关闭：结果回来前离开会丢掉核对入口。 */
  busy: boolean
  trigger: HTMLElement | null
}>()
const emit = defineEmits<{ close: [] }>()
function close() {
  if (!props.busy) emit('close')
}
</script>
