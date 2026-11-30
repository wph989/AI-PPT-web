<template>
  <ModalDialog
    class="deck-dialog resource-dialog"
    :labelledby="titleId"
    :trigger="trigger"
    @dismiss="close"
  >
    <header>
      <h2 :id="titleId" tabindex="-1">{{ title }}</h2>
      <ElButton native-type="button" :disabled="busy" @click="close">关闭</ElButton>
    </header>
    <slot />
  </ModalDialog>
</template>
<script setup lang="ts">
import { ElButton } from 'element-plus'
import ModalDialog from '../ui/ModalDialog.vue'

/** 新建、改名与生命周期操作共用的文稿窗口外壳：标题、关闭入口和表单排版。 */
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
<style scoped>
.deck-dialog {
  width: min(600px, calc(100vw - 80px));
  /* 文稿名称、版本标识可能是不含空格的长串。 */
  overflow-wrap: anywhere;
}
header {
  align-items: center;
  gap: 16px;
}
h2 {
  margin: 0;
}
header > button {
  flex-shrink: 0;
}
/* 以下作用于各窗口放进来的表单；选择器不带类名，各窗口自己的类规则可以覆盖。 */
:deep(form label) {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 20px 0;
}
:deep(form footer) {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 16px;
  margin-top: 20px;
}
</style>
