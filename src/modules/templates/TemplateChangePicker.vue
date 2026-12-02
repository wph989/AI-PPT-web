<template>
  <Dialog
    class="w-[min(1100px,calc(100vw-48px))] max-w-5xl max-h-[88vh] overflow-hidden"
    labelledby="template-change-heading"
    :trigger="trigger"
    @dismiss="closeByEscape"
  >
    <div class="flex min-h-0 flex-1 flex-col gap-3">
      <header class="flex items-center justify-between gap-4 border-b border-border pb-4 shrink-0">
        <div class="space-y-1 min-w-0">
          <h2
            id="template-change-heading"
            tabindex="-1"
            class="text-lg font-semibold text-foreground focus:outline-none"
          >
            选择文稿的新模板
          </h2>
          <p class="text-sm text-muted-foreground">
            选择只填入本次修改要求。发送后助手会先说明页面、槽位及手调影响，预览确认后才应用。
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          :disabled="locked"
          :title="locked ? '请先处理未保存的修改或正在进行的操作' : undefined"
          @click="close"
        >
          关闭
        </Button>
      </header>
      <Alert v-if="locked" tone="warning" class="shrink-0" role="status">
        请先保存或放弃布局修改，或核对正在进行的操作，再关闭选择窗口。
      </Alert>
      <div class="min-h-0 flex-1 overflow-y-auto pr-1">
        <TemplateCatalog
          ref="catalog"
          selection-mode="change"
          @start="select"
          @locked="locked = $event"
        />
      </div>
    </div>
  </Dialog>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import TemplateCatalog from './TemplateCatalog.vue'

/** 给当前文稿换模板时的选择窗口：在窗口里浏览模板库，选定一个确切版本。 */
defineProps<{ trigger: HTMLElement | null }>()
const emit = defineEmits<{
  close: []
  selected: [versionId: string, workspaceId: string | undefined]
}>()
const catalog = ref<InstanceType<typeof TemplateCatalog>>(),
  locked = ref(false)
function close() {
  // 打开着的在线预览只读时直接随窗口关闭；有未保存的调整时由预览自己显示放弃确认，窗口留着。
  if (locked.value || catalog.value?.requestLeave() === false) return
  emit('close')
}
function closeByEscape() {
  // 预览里的编辑画布用 Esc 取消对象选择；预览打开时 Esc 不关窗，改用“关闭”按钮。
  if (!catalog.value?.previewing()) close()
}
function select(versionId: string, _trigger: HTMLElement, workspaceId: string | undefined) {
  emit('selected', versionId, workspaceId)
}
</script>
