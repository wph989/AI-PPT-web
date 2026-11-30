<template>
  <div class="template-entry">
    <ElButton link @click="emit('browse')"
      ><AppIcon name="layout" />浏览模板<AppIcon name="arrow" /></ElButton
    ><ElButton v-if="canImport" link @click="open"><AppIcon name="upload" />导入品牌模板</ElButton>
    <div v-if="receipt" class="import-receipt">
      <span role="status">模板已受理验证。</span>
      <TaskLink :task-id="receipt.taskId" :can-read="canReadTask" label="查看验证任务" />
    </div>
    <TemplateImportPanel v-if="importing" @close="close" @accepted="receipt = $event" />
  </div>
</template>
<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, ref, shallowRef } from 'vue'
import { ElButton } from 'element-plus'
import type { Accepted } from '@aippt/protocol/types'
import { useSession } from '../identity/session'
import AppIcon from '../ui/AppIcon.vue'
import { asyncView } from '../ui/async-view'

/** 工作台上的模板入口：去模板库挑选，或直接导入一份品牌模板。 */
const emit = defineEmits<{ browse: [] }>()
const session = useSession()
const allows = (actions: string[]) =>
  actions.every((action) => session.me?.personalActions.includes(action))
// 沿用模板页的业务权限判断，不把管理员身份当作业务授权的旁路。
const canImport = computed(() =>
  allows(['template.read', 'template.create', 'asset.create', 'asset.owner'])
)
const canReadTask = computed(() => allows(['task.read']))

const importing = ref(false),
  /** 最近一次导入的受理回执；再次导入时收起。 */
  receipt = shallowRef<Accepted | null>(null)
let trigger: HTMLElement | null = null
function open(event: MouseEvent) {
  if (!canImport.value) return
  trigger = event.currentTarget as HTMLElement
  receipt.value = null
  importing.value = true
}
function close() {
  importing.value = false
  void nextTick(() => trigger?.focus())
}
// 导入窗口和任务详情都只在用到时加载，不进工作台首屏。
const TemplateImportPanel = asyncView(() => import('../templates/TemplateImportPanel.vue'), {
  label: '模板导入',
  onDismiss: close,
})
const TaskLink = defineAsyncComponent(() => import('../tasks/TaskLink.vue'))
</script>
<style scoped>
.template-entry {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 16px;
}
.template-entry .el-button {
  font-size: 15px;
}
.import-receipt {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  color: var(--ui-muted);
  font-size: 15px;
}
</style>
