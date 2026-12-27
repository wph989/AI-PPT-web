<template>
  <section class="flex h-full min-h-0 flex-col">
    <div
      v-if="workspace.loading.value"
      class="flex flex-1 items-center justify-center text-sm text-muted-foreground"
    >
      {{ isEn ? 'Loading template…' : '正在读取模板…' }}
    </div>
    <Alert v-if="workspace.error.value" tone="error" class="m-3">{{ workspace.error.value }}</Alert>
    <Button
      v-if="!workspace.loading.value && !workspace.view.value"
      variant="outline"
      class="mx-auto"
      @click="workspace.load()"
      >{{ isEn ? 'Retry' : '重新读取' }}</Button
    >
    <template v-if="workspace.view.value && !workspace.loading.value">
      <div
        v-if="canManage"
        class="flex shrink-0 items-center justify-between gap-3 border-b border-border px-3 py-2"
      >
        <p class="min-w-0 truncate text-[11.5px] text-muted-foreground">
          {{
            workspace.notice.value ||
            (workspace.editing.value
              ? isEn
                ? 'Edit the master, then save as a new version.'
                : '编辑母版后保存为新版本。'
              : isEn
                ? 'Read-only slide preview'
                : '逐页预览模板')
          }}
        </p>
        <div class="flex shrink-0 items-center gap-2">
          <Button v-if="workspace.canReset.value" size="sm" @click="workspace.resetSave()">{{
            isEn ? 'Return to editing' : '返回编辑'
          }}</Button>
          <Button
            v-else-if="workspace.state.value"
            size="sm"
            :disabled="workspace.busy.value"
            @click="workspace.save()"
            >{{ isEn ? 'Check save status' : '核对保存结果' }}</Button
          >
          <Button
            v-else-if="workspace.editing.value"
            size="sm"
            :disabled="!!workspace.saveReason.value"
            :title="workspace.saveReason.value"
            @click="workspace.save()"
            >{{
              workspace.busy.value
                ? isEn
                  ? 'Saving…'
                  : '保存中…'
                : isEn
                  ? 'Save new version'
                  : '保存为新版本'
            }}</Button
          >
          <span v-else class="text-[11px] text-muted-foreground">{{
            workspace.editReason.value
          }}</span>
        </div>
      </div>
      <div v-if="workspace.editing.value" class="min-h-0 flex-1">
        <PptistWorkbench
          ref="workbench"
          :key="template.id + ':' + workspace.version.value?.id"
          :document="workspace.view.value"
          :disabled="workspace.busy.value || !!workspace.state.value"
          @save="!workspace.saveReason.value && workspace.save()"
          @dirty="workspace.refreshDirty()"
          @changed="workspace.refreshDirty()"
        />
      </div>
      <TemplateStage v-else :view="workspace.view.value" />
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Accepted, Template } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import PptistWorkbench from '@/PptistWorkbench.vue'
import type { PptistDocument } from '../editor/pptist-adapter'
import { useLocale } from '../i18n'
import TemplateStage from './TemplateStage.vue'
import { useTemplateWorkspace } from './use-template-workspace'

const props = defineProps<{
  template: Template
  workspaceId?: string
  canManage: boolean
  actions: string[]
}>()
const emit = defineEmits<{ saved: [receipt: Accepted]; denied: [] }>()
const workbench = ref<InstanceType<typeof PptistWorkbench> | null>(null)
const { locale } = useLocale()
const isEn = computed(() => locale.value === 'en-US')
const workspace = useTemplateWorkspace(props, {
  capture: () => workbench.value?.capture() as PptistDocument | undefined,
  saved: (receipt) => emit('saved', receipt),
  denied: () => emit('denied'),
})
defineExpose({
  busy: workspace.busy,
  hasChanges() {
    workspace.refreshDirty()
    return workspace.dirty.value
  },
})
</script>
