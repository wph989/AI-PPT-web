<template>
  <Dialog
    size="xl"
    class="max-h-[88vh] overflow-hidden"
    labelledby="template-change-heading"
    :trigger="trigger"
    @dismiss="closeByEscape"
  >
    <div class="flex min-h-0 flex-1 flex-col gap-3">
      <header class="flex items-center justify-between gap-4 border-b border-border pb-4 shrink-0">
        <div class="space-y-1 min-w-0">
          <DialogTitle
            as="h2"
            id="template-change-heading"
            tabindex="-1"
            class="text-lg font-semibold text-foreground focus:outline-none"
          >
            {{
              translate(
                creating ? 'templates.detail.chooseInitial' : 'templates.detail.chooseReplacement'
              )
            }}
          </DialogTitle>
        </div>
        <Button
          variant="outline"
          size="sm"
          :disabled="locked"
          :title="locked ? translate('templates.detail.resolveChanges') : undefined"
          @click="close"
        >
          {{ translate('templates.detail.close') }}
        </Button>
      </header>
      <Alert v-if="locked" tone="warning" class="shrink-0" role="status">
        {{ translate('templates.detail.resolveBeforeClose') }}
      </Alert>
      <div class="min-h-0 flex-1 overflow-y-auto pr-1">
        <TemplateCatalog
          ref="catalog"
          :selection-mode="creating ? 'initial' : 'change'"
          @start="select"
          @locked="locked = $event"
        />
      </div>
    </div>
  </Dialog>
</template>
<script setup lang="ts">
import { DialogTitle } from 'reka-ui'
import { translate } from './messages'

import { ref } from 'vue'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import TemplateCatalog from './TemplateCatalog.vue'

/** 给当前文稿换模板时的选择窗口：在窗口里浏览模板库，选定一个确切版本。 */
defineProps<{ trigger: HTMLElement | null; creating?: boolean }>()
const emit = defineEmits<{
  close: []
  selected: [versionId: string, workspaceId: string | undefined, name?: string]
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
function select(
  versionId: string,
  _trigger: HTMLElement,
  workspaceId: string | undefined,
  name?: string
) {
  emit('selected', versionId, workspaceId, name)
}
</script>
