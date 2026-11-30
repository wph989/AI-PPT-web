<template>
  <article class="version-details" aria-labelledby="version-detail-title">
    <header>
      <h3 id="version-detail-title" ref="reportHeading" tabindex="-1">版本解析与验证</h3>
      <ElButton
        :disabled="busy || previewPending || blocked"
        :title="blocked || previewPending ? actionLock : undefined"
        native-type="button"
        @click="version.reload"
        >刷新状态</ElButton
      >
    </header>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <p v-if="!current.parserSnapshot" role="status">
      {{
        awaitingServer
          ? '原件正在解析，完成后会自动显示布局和对象报告。'
          : '原件尚未完成解析，完成后可查看布局和对象报告。'
      }}
    </p>
    <template v-else>
      <p class="version-summary">
        已确认
        {{ current.mapping?.layouts.filter((layout) => layout.confirmed).length ?? 0 }} 个布局 ·
        {{ current.blockingIssueCount }} 项待解决问题
      </p>
      <details class="parser-details">
        <summary>解析信息</summary>
        <p>解析器：{{ current.parserSnapshot.parserId }}</p>
      </details>
      <ul v-if="current.generationReadiness.issues.length" class="version-issues">
        <li v-for="(issue, index) in current.generationReadiness.issues" :key="index">
          {{ issue.message }}
        </li>
      </ul>
      <p v-else-if="current.generationReadiness.state !== 'ready'">
        生成准备尚未完成，请查看验证结果。
      </p>
      <details v-if="current.capabilityReport">
        <summary>查看对象检查报告</summary>
        <ul>
          <li v-for="(issue, index) in current.capabilityReport.issues" :key="index">
            {{ issue.message
            }}<small v-if="issue.sourcePart">来源部件：{{ issue.sourcePart }}</small>
          </li>
        </ul>
      </details>
      <div v-if="mapping" class="mapping-workspace">
        <TemplateMappingForm
          v-model="mapping"
          v-model:layout-index="layoutIndex"
          v-model:selected-slot="selectedSlot"
          :readonly="!canManage || !editable"
          :lock="operationLock"
          :dirty="mappingDirty"
          :conflict="draftConflict"
          @save="version.saveMapping"
          @discard="version.discardMapping"
        />
        <TemplateMappingPreview
          :key="`${current.id}:${current.revision}`"
          :version-id="current.id"
          :workspace-id="workspaceId"
          :layout-id="mapping.layouts[layoutIndex]?.layoutId"
          :object-id="selectedSlot"
          @denied="emit('denied')"
        />
      </div>
    </template>
    <ElButton
      v-if="current.parserSnapshot && current.status !== 'validating'"
      class="preview-trigger"
      :disabled="!!actionLock"
      :title="actionLock || undefined"
      native-type="button"
      @click="showPreview = !showPreview"
    >
      {{ showPreview ? '收起实际预览' : '实际预览与容量核验' }}
    </ElButton>
    <TemplatePreviewPanel
      v-if="showPreview"
      :key="`${current.id}:${current.revision}`"
      :version="current"
      :can-manage="canManage"
      :workspace-id="workspaceId"
      :actions="actions"
      @updated="version.update"
      @pending="previewPending = $event"
      @denied="emit('denied')"
    />
    <div v-if="canManage" class="row-actions version-actions">
      <ElButton
        :disabled="!!validateReason"
        :title="validateReason || undefined"
        native-type="button"
        @click="version.validate"
      >
        验证当前版本
      </ElButton>
      <ElButton v-if="pending" :disabled="busy" native-type="button" @click="version.reconcile"
        >核对上次操作</ElButton
      >
      <ElButton
        :disabled="!!publishReason"
        :title="publishReason || undefined"
        native-type="button"
        @click="version.publish"
      >
        发布版本
      </ElButton>
    </div>
    <p v-if="blocked" class="muted">
      共享、停用或目录信息里还有未完成的操作，处理完后才能操作此版本。
    </p>
    <p v-if="current.status === 'validating'" role="status">
      {{
        awaitingServer
          ? '验证进行中，完成后会自动显示结果。'
          : '验证进行中，请稍后点击“刷新状态”查看结果。'
      }}
    </p>
    <p v-else-if="validation" role="status">
      {{ validationLabels[validation.status] }}：{{ validation.blockingIssueCount }} 项阻断问题。
    </p>
  </article>
</template>
<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ElButton } from 'element-plus'
import type { TemplateVersion } from '@aippt/protocol/types'
import { validationLabels } from './template-labels'
import TemplateMappingForm from './TemplateMappingForm.vue'
import TemplateMappingPreview from './TemplateMappingPreview.vue'
import TemplatePreviewPanel from './TemplatePreviewPanel.vue'
import { useTemplateVersion } from './use-template-version'

/**
 * 一个模板版本的报告与操作区：解析结果、布局确认、实际预览核验、验证和发布。
 * 状态与写入在 use-template-version；这里负责版面，并把“有未完成的操作 / 有未保存的布局”上报给模板页。
 */
const props = defineProps<{
  version: TemplateVersion
  canManage: boolean
  workspaceId?: string
  actions: string[]
  /** 模板上的其他操作（共享、停用、目录信息）还没有结束。 */
  blocked?: boolean
}>()
const emit = defineEmits<{
  updated: [TemplateVersion]
  pending: [boolean]
  dirty: [boolean]
  denied: []
}>()
const version = useTemplateVersion(props, {
  updated: (value) => emit('updated', value),
  denied: () => emit('denied'),
})
const {
  current,
  mapping,
  validation,
  busy,
  error,
  notice,
  pending,
  previewPending,
  mappingDirty,
  draftConflict,
  editable,
  awaitingServer,
  operationLock,
  actionLock,
  validateReason,
  publishReason,
} = version

const reportHeading = ref<HTMLElement>(),
  layoutIndex = ref(0),
  selectedSlot = ref<string>(),
  showPreview = ref(false)

// 同步上报：模板页靠这两项决定能否切换版本、返回列表或换范围，不能晚一拍。
watch(version.engaged, (value) => emit('pending', value), { flush: 'sync' })
watch(mappingDirty, (value) => emit('dirty', value), { flush: 'sync' })
onMounted(() => {
  reportHeading.value?.focus({ preventScroll: true })
  reportHeading.value?.scrollIntoView({ block: 'start' })
})
onBeforeUnmount(() => {
  // 模板页的锁不能依赖已卸载的实例来释放。
  emit('pending', false)
  emit('dirty', false)
})
</script>
<style scoped>
.version-details {
  margin-top: 24px;
  padding-top: 24px;
  border-top: 1px solid #dbe3f1;
}
.version-details header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.version-details h3 {
  margin: 0;
  font-size: 21px;
  scroll-margin-top: 24px;
}
.version-summary,
.parser-details {
  margin: 16px 0;
  color: var(--ui-muted);
  font-size: 15px;
}
.parser-details summary {
  cursor: pointer;
}
.version-issues {
  padding: 20px 20px 20px 40px;
  border: 1px solid #eed7ac;
  border-radius: 8px;
  background: #fff8eb;
}
li {
  margin: 8px 0;
  overflow-wrap: anywhere;
}
small {
  display: block;
  color: #556174;
}
.mapping-workspace {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(320px, 0.9fr);
  gap: 28px;
  align-items: start;
}
.preview-trigger {
  margin-top: 16px;
}
.version-actions {
  margin-top: 20px;
}
</style>
