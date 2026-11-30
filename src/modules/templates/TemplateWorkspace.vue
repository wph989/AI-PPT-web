<template>
  <section
    class="template-workspace"
    aria-labelledby="template-workspace-title"
    @keydown.esc="closeFromHeading"
  >
    <header class="workspace-heading">
      <div class="workspace-title">
        <h1 id="template-workspace-title" ref="heading" tabindex="-1">{{ template.name }}</h1>
        <p role="status">{{ editing ? '编辑模板' : '模板预览' }} · {{ status }}</p>
      </div>
      <div class="row-actions">
        <ElButton
          v-if="!editing && !state"
          native-type="button"
          type="primary"
          :disabled="loading || !view || !canSave"
          :title="editReason"
          @click="edit"
        >
          编辑模板
        </ElButton>
        <ElButton
          v-if="!canReset && (editing || (state && !state.accepted))"
          native-type="button"
          type="primary"
          :disabled="!!saveReason"
          :title="saveReason || undefined"
          @click="save"
        >
          {{ state ? '核对保存进度' : '保存为新版本' }}
        </ElButton>
        <ElButton
          native-type="button"
          :disabled="!!leaveReason"
          :title="leaveReason || undefined"
          @click="openVersions"
        >
          查看版本与发布
        </ElButton>
        <ElButton
          native-type="button"
          :disabled="busy"
          :title="busy ? '正在处理，完成后才能返回' : undefined"
          @click="close"
        >
          返回模板列表
        </ElButton>
      </div>
    </header>
    <div v-if="error || notice || confirmClose || state" class="workspace-feedback">
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <p v-if="notice" role="status">{{ notice }}</p>
      <p v-if="canReset && !error" role="status">
        保存未完成，已保留本次调整，可继续编辑后重新保存。
      </p>
      <p v-if="state && !state.accepted && !canReset" class="muted">
        本次文件已保留，重新打开后可以继续核对保存进度。
      </p>
      <div v-if="state?.accepted" class="row-actions">
        <p role="status">新版本已保存，正在解析。完成布局确认与验证后即可发布使用。</p>
        <ElButton native-type="button" @click="openVersions">查看新版本</ElButton>
      </div>
      <ElButton
        v-if="canReset"
        native-type="button"
        :disabled="busy || !view || !canSave"
        @click="continueEditing"
      >
        结束本次保存并继续调整
      </ElButton>
      <div v-if="confirmClose" class="row-actions" role="alert">
        <p>模板有未保存的调整，是否放弃并关闭？</p>
        <ElButton native-type="button" type="primary" @click="confirmClose = false">
          继续编辑
        </ElButton>
        <ElButton native-type="button" @click="emit('close')">放弃调整并关闭</ElButton>
      </div>
    </div>
    <div v-if="loading" class="workspace-empty" role="status">正在读取模板原件…</div>
    <div v-else-if="!view" class="workspace-empty">
      <p>模板预览暂不可用。</p>
      <ElButton native-type="button" :disabled="busy" @click="load">重新读取</ElButton>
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
    <footer class="workspace-footer">
      <span>{{
        view
          ? `${view.slides.length} 页 · ${Math.round(view.width)} × ${Math.round(view.height)}`
          : '等待模板内容'
      }}</span>
      <span>{{
        editing
          ? '调整后保存为新的模板版本'
          : canSave
            ? '可在线编辑文字、配色与页面布局'
            : editReason
      }}</span>
    </footer>
  </section>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ElButton } from 'element-plus'
import type { Accepted, Template } from '@aippt/protocol/types'
import PptistWorkbench from '../../PptistWorkbench.vue'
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
  close: []
  /** 转到这个模板的版本区。 */
  versions: []
  saved: [Accepted]
  /** 保存正在进行：模板页据此停用自己的关闭入口。 */
  pending: [boolean]
  denied: []
}>()
const heading = ref<HTMLElement>(),
  workbench = ref<InstanceType<typeof PptistWorkbench>>(),
  confirmClose = ref(false)
const {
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
  if (loading.value) return '正在读取'
  if (busy.value) return '正在处理…'
  if (state.value?.accepted) return '新版本已保存'
  if (canReset.value) return '保存未完成'
  if (state.value) return '保存请求待核对'
  if (dirty.value) return '有未保存的调整'
  const kind = version.value?.status === 'published' ? '已发布版本' : '草稿版本'
  return `${view.value?.slides.length ?? 0} 页 · ${kind}`
})

/** 返回模板列表；有未保存的调整时先在页内确认。返回是否已经离开。 */
function close() {
  if (busy.value) return false
  refreshDirty()
  if (dirty.value) {
    confirmClose.value = true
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
/* 模板详情沿用目录主区，不另开模态，预览与版本之间不用来回切换上下文。 */
.template-workspace {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: calc(100dvh - 128px);
  min-height: 560px;
  overflow: hidden;
  border: 1px solid var(--ui-border);
  border-radius: 8px;
  color: var(--ui-text);
  background: #fff;
}
.workspace-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding: 20px 28px;
  border-bottom: 1px solid #dbe3f1;
}
.workspace-title {
  min-width: 0;
}
h1 {
  margin: 0;
  font-size: 21px;
  overflow-wrap: anywhere;
}
.workspace-heading p {
  margin: 6px 0 0;
  color: #52647d;
  font-size: 15px;
}
.workspace-heading .row-actions {
  flex-shrink: 0;
}
.workspace-feedback {
  flex-shrink: 0;
  padding: 12px 28px;
  border-bottom: 1px solid #dbe3f1;
}
.workspace-feedback p {
  margin: 4px 0;
}
.workspace-empty {
  display: grid;
  flex: 1;
  place-content: center;
  gap: 16px;
  text-align: center;
}
.workspace-footer {
  display: flex;
  justify-content: space-between;
  gap: 24px;
  padding: 12px 28px;
  border-top: 1px solid #dbe3f1;
  color: #52647d;
  font-size: 13px;
}
.template-workspace :deep(.cloud-pptist) {
  flex: 1;
  min-height: 0;
  overflow: hidden;
}
button:focus-visible {
  outline: 2px solid #3157d5;
  outline-offset: 3px;
}
</style>
