<template>
  <component
    :is="dismissible ? 'dialog' : 'section'"
    ref="root"
    :class="['async-view-state', { 'resource-dialog': dismissible }]"
    :aria-label="dismissible ? label : undefined"
    :aria-busy="!failed"
    @cancel.prevent="emit('dismiss')"
  >
    <template v-if="failed">
      <ElAlert
        type="error"
        show-icon
        :closable="false"
        :title="`${label}加载失败`"
        description="可能是网络中断，或页面刚发布了新版本。重试仍然失败时，请刷新页面。"
      />
      <div class="row-actions">
        <ElButton type="primary" native-type="button" @click="emit('retry')">重试</ElButton>
        <ElButton v-if="dismissible" native-type="button" @click="emit('dismiss')">关闭</ElButton>
      </div>
    </template>
    <template v-else>
      <ElSkeleton :rows="3" animated />
      <p role="status">正在加载{{ label }}…</p>
      <div v-if="dismissible" class="row-actions">
        <ElButton native-type="button" @click="emit('dismiss')">取消</ElButton>
      </div>
    </template>
  </component>
</template>
<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { ElAlert, ElButton, ElSkeleton } from 'element-plus'

// 按需加载内容的等待与失败状态；弹层类内容以模态窗口呈现，页面类内容占据原位置。
const props = defineProps<{ label: string; failed: boolean; dismissible?: boolean }>()
const emit = defineEmits<{ retry: []; dismiss: [] }>()
const root = ref<HTMLElement>()
onMounted(() => {
  if (props.dismissible) (root.value as HTMLDialogElement | undefined)?.showModal()
})
</script>
<style scoped>
.async-view-state {
  display: grid;
  gap: 16px;
  color: var(--ui-muted);
  font-size: 15px;
}
/* 直接位于工作区时补上页面留白；嵌在页面区块内时沿用区块自身的留白。 */
#workspace-content > .async-view-state {
  padding: 30px var(--workspace-gutter) 40px;
}
.async-view-state.resource-dialog {
  width: 480px;
  padding: 28px;
}
.async-view-state p {
  margin: 0;
}
</style>
