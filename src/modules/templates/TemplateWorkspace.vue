<template>
  <section
    class="flex h-[calc(100dvh-128px)] min-h-[560px] w-full flex-col overflow-hidden rounded-xl border border-border bg-card text-foreground"
    aria-labelledby="template-workspace-title"
    @keydown.esc="closeFromHeading"
  >
    <header
      class="workspace-heading flex items-center justify-between gap-6 border-b border-border px-7 py-5"
    >
      <div class="min-w-0">
        <h1
          id="template-workspace-title"
          ref="heading"
          tabindex="-1"
          class="break-words text-lg font-semibold tracking-tight text-foreground focus:not(:focus-visible):outline-none focus-visible:outline-2 focus-visible:outline-ring focus-visible:rounded-sm"
        >
          {{ template.name }}
        </h1>
        <p class="mt-1 text-sm text-muted-foreground" role="status">
          {{ editing ? translate('templates.detail.edit') : translate('templates.detail.preview') }}
          · {{ status }}
        </p>
      </div>
      <div class="flex shrink-0 flex-wrap items-center gap-2">
        <Button
          v-if="guest"
          size="sm"
          :disabled="loading || !view"
          @click="emit('useLocal', view!, $event.currentTarget as HTMLElement)"
        >
          {{ translate('templates.useInLocalStudio') }}
        </Button>
        <Button
          v-if="guest"
          variant="outline"
          size="sm"
          @click="emit('requestLogin', $event.currentTarget as HTMLElement)"
        >
          {{ translate('templates.loginToUseAi') }}
        </Button>
        <Button
          v-if="!guest && !editing && !state"
          :disabled="loading || !view || !canSave"
          :title="editReason"
          @click="edit"
        >
          {{ translate('templates.detail.edit') }}
        </Button>
        <Button
          v-if="!guest && !canReset && (editing || (state && !state.accepted))"
          :disabled="!!saveReason"
          :title="saveReason || undefined"
          @click="save"
        >
          {{
            state
              ? translate('templates.detail.verifySave')
              : translate('templates.detail.saveNewVersion')
          }}
        </Button>
        <Button
          v-if="!guest"
          variant="outline"
          :disabled="!!leaveReason"
          :title="leaveReason || undefined"
          @click="openVersions"
        >
          {{ translate('templates.detail.versionsAndPublishing') }}
        </Button>
        <Button
          variant="outline"
          :disabled="busy"
          :title="busy ? translate('templates.detail.busyReturn') : undefined"
          @click="close()"
        >
          {{ translate('templates.detail.backToList') }}
        </Button>
      </div>
    </header>
    <div
      v-if="error || notice || confirmClose || state"
      class="shrink-0 space-y-2 border-b border-border px-7 py-3 text-sm"
    >
      <Alert v-if="error" tone="error">{{ error }}</Alert>
      <p v-if="notice" class="text-foreground" role="status">{{ notice }}</p>
      <p v-if="canReset && !error" class="text-muted-foreground" role="status">
        {{ translate('templates.detail.saveRetry') }}
      </p>
      <p v-if="state && !state.accepted && !canReset" class="text-muted-foreground">
        {{ translate('templates.detail.saveRetained') }}
      </p>
      <div v-if="state?.accepted" class="flex flex-wrap items-center gap-3">
        <p class="text-[var(--status-success-fg)] font-medium" role="status">
          {{ translate('templates.detail.newVersionParsing') }}
        </p>
        <Button variant="outline" size="sm" @click="openVersions">{{
          translate('templates.detail.viewNewVersion')
        }}</Button>
      </div>
      <Button
        v-if="canReset"
        variant="outline"
        size="sm"
        :disabled="busy || !view || !canSave"
        @click="continueEditing"
      >
        {{ translate('templates.detail.endSave') }}
      </Button>
      <Alert
        v-if="confirmClose"
        tone="warning"
        class="flex flex-wrap items-center justify-between gap-3"
      >
        <span>{{ translate('templates.detail.discardPrompt') }}</span>
        <div class="flex items-center gap-2">
          <Button size="sm" @click="confirmClose = null">{{
            translate('templates.detail.keepEditing')
          }}</Button>
          <Button
            variant="outline"
            size="sm"
            :disabled="busy"
            @click="emit('close', confirmClose.nextScope)"
            >{{ translate('templates.detail.discardAndClose') }}</Button
          >
        </div>
      </Alert>
    </div>
    <div
      v-if="loading"
      class="grid flex-1 place-content-center gap-4 text-center text-sm text-muted-foreground"
      role="status"
    >
      {{ translate('templates.detail.loadingOriginal') }}
    </div>
    <div
      v-else-if="!view"
      class="grid flex-1 place-content-center justify-items-center gap-4 text-center"
    >
      <p class="text-sm text-muted-foreground">
        {{ translate('templates.detail.previewUnavailable') }}
      </p>
      <Button variant="outline" :disabled="busy" @click="load">{{
        translate('templates.detail.reload')
      }}</Button>
    </div>
    <PptistWorkbench
      v-else-if="editing"
      ref="workbench"
      :document="view"
      :disabled="busy || !!state || !canSave"
      local
      @changed="refreshDirty"
      @save="save"
    />
    <TemplateStage v-else :view="view" />
    <footer
      class="flex items-center justify-between gap-6 border-t border-border px-7 py-3 text-xs text-muted-foreground"
    >
      <span class="tabular-nums">{{
        view
          ? translate('templates.detail.slideDimensions', {
              count: view.slides.length,
              width: Math.round(view.width),
              height: Math.round(view.height),
            })
          : translate('templates.detail.awaitingContent')
      }}</span>
      <span>{{
        guest
          ? translate('templates.useInLocalStudio')
          : editing
            ? translate('templates.detail.saveEditsHint')
            : canSave
              ? translate('templates.detail.editHint')
              : editReason
      }}</span>
    </footer>
  </section>
</template>
<script setup lang="ts">
import { translate } from './messages'

import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Accepted, Template } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import PptistWorkbench from '../../PptistWorkbench.vue'
import type { PptistDocument } from '../editor/pptist-adapter'
import TemplateStage from './TemplateStage.vue'
import { useTemplateWorkspace } from './use-template-workspace'

/**
 * 模板的在线预览与编辑。它替换模板列表显示在主区：只读时逐页预览，
 * 有权限时可以在画布上调整并保存为新的模板版本。读取与保存的状态在 use-template-workspace。
 */
const props = defineProps<{
  template: Template
  workspaceId?: string
  canManage: boolean
  actions: string[]
}>()
const emit = defineEmits<{
  close: [nextScope?: string]
  /** 转到这个模板的版本区。 */
  versions: []
  saved: [Accepted]
  /** 保存正在进行：模板页据此停用自己的关闭入口。 */
  pending: [boolean]
  denied: []
  useLocal: [document: PptistDocument, trigger: HTMLElement | null]
  requestLogin: [trigger: HTMLElement | null]
}>()
const heading = ref<HTMLElement>(),
  workbench = ref<InstanceType<typeof PptistWorkbench>>(),
  confirmClose = ref<{ nextScope?: string } | null>(null)
const {
  guest,
  view,
  version,
  state,
  loading,
  busy,
  editing,
  dirty,
  error,
  notice,
  canSave,
  canReset,
  editReason,
  saveReason,
  leaveReason,
  refreshDirty,
  load,
  edit,
  save,
  resetSave,
} = useTemplateWorkspace(props, {
  capture: () => workbench.value?.capture(),
  saved: (receipt) => emit('saved', receipt),
  denied: () => emit('denied'),
})
const status = computed(() => {
  if (loading.value) return translate('templates.detail.loading')
  if (busy.value) return translate('templates.detail.processing')
  if (state.value?.accepted) return translate('templates.detail.newVersionSaved')
  if (canReset.value) return translate('templates.detail.saveIncomplete')
  if (state.value) return translate('templates.detail.savePending')
  if (dirty.value) return translate('templates.detail.unsavedEdits')
  const kind =
    version.value?.status === 'published'
      ? translate('templates.detail.publishedVersion')
      : translate('templates.detail.draftVersion')
  return translate('templates.detail.slideStatus', { count: view.value?.slides.length ?? 0, kind })
})

/** 返回模板列表；有未保存的调整时先在页内确认。返回是否已经离开。 */
function close(nextScope?: string) {
  if (busy.value) return false
  refreshDirty()
  if (dirty.value) {
    // 仅在用户明确放弃本次修改后，才把目标空间交给目录。
    confirmClose.value = { nextScope }
    return false
  }
  emit('close')
  return true
}
function closeFromHeading(event: KeyboardEvent) {
  // 编辑画布用 Esc 取消对象选择：只在页头里处理返回，不打断画布里的编辑。
  if (!(event.target as HTMLElement).closest('.workspace-heading')) return
  // 这次 Esc 已用来返回列表，不再连带关掉外层的选择窗口。
  event.preventDefault()
  close()
}
function openVersions() {
  refreshDirty()
  if (!busy.value && !dirty.value) emit('versions')
}
async function continueEditing() {
  if (!(await resetSave())) return
  // 被点击的按钮随保存记录一起消失：把焦点交回标题。
  await nextTick()
  heading.value?.focus()
}

// 同步上报：模板页靠它决定能否关闭外层窗口，不能晚一拍。
watch(busy, (value) => emit('pending', value), { flush: 'sync' })
onMounted(() => heading.value?.focus())
// 模板页的锁不能依赖已卸载实例的 finally 释放。
onBeforeUnmount(() => emit('pending', false))
defineExpose({ requestClose: close })
</script>
<style scoped>
:deep(.cloud-pptist) {
  flex: 1;
  min-height: 0;
  overflow: hidden;
}
</style>
