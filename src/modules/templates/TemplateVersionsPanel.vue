<template>
  <SurfaceCard
    as="aside"
    class="resource-editor"
    role="region"
    aria-labelledby="template-version-title"
  >
    <header>
      <h1 id="template-version-title" ref="heading" tabindex="-1">{{ template.name }} · 版本</h1>
      <div class="row-actions">
        <ElButton
          native-type="button"
          :disabled="!!lock"
          :title="lock || undefined"
          @click="emit('preview', $event.currentTarget as HTMLElement)"
        >
          在线预览
        </ElButton>
        <ElButton
          native-type="button"
          :disabled="!!lock"
          :title="lock || undefined"
          @click="emit('close')"
        >
          返回模板列表
        </ElButton>
      </div>
    </header>
    <details
      class="template-management"
      :open="managementExpanded"
      @toggle="managementExpanded = ($event.target as HTMLDetailsElement).open"
    >
      <summary>共享与模板管理</summary>
      <TemplateLifecyclePanel
        :template="template"
        :can-manage="canManage"
        :workspace-id="workspaceId"
        :blocked="versionPending || detailDirty || metadataPending"
        @pending="lifecyclePending = $event"
        @updated="emit('updated', $event)"
        @changed="reload"
        @denied="emit('denied')"
      />
      <TemplateCatalogMetadataPanel
        :template="template"
        :workspace-id="workspaceId"
        :can-manage="canManage"
        :blocked="versionPending || lifecyclePending || detailDirty"
        @pending="metadataPending = $event"
        @updated="emit('updated', $event)"
        @denied="emit('denied')"
      />
    </details>
    <!-- 已读到的版本在重读、追加和读取失败时都留在原处；只有还没有任何版本时才整块显示读取状态。 -->
    <div class="versions-toolbar">
      <p v-if="busy && !versions.length" role="status">正在读取模板版本…</p>
      <p v-else-if="busy" class="muted" role="status">正在读取版本…</p>
      <p v-else-if="!versions.length && !error" role="status">当前暂无模板版本。</p>
      <ElButton native-type="button" :disabled="busy" @click="reload">刷新版本列表</ElButton>
    </div>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <ResourceTable
      v-if="versions.length"
      class="design-table"
      :data="versions"
      :selected="(version) => version.id === detail?.id"
    >
      <VersionColumn min-width="200">
        <template #header>版本</template>
        <template #default="{ row: version }">
          <div class="template-version-number" :data-version-id="version.id">
            <strong>版本 {{ version.id.slice(-8) }}</strong>
            <details>
              <summary>版本编号</summary>
              {{ version.id }}
            </details>
          </div>
        </template>
      </VersionColumn>
      <VersionColumn min-width="160">
        <template #header>状态</template>
        <template #default="{ row: version }">{{ versionStatusLabels[version.status] }}</template>
      </VersionColumn>
      <VersionColumn min-width="160">
        <template #header>生成就绪</template>
        <template #default="{ row: version }">{{
          readinessLabels[version.generationReadiness.state]
        }}</template>
      </VersionColumn>
      <VersionColumn min-width="240">
        <template #header>操作</template>
        <template #default="{ row: version }">
          <ElButton
            native-type="button"
            :disabled="!!lock"
            :title="lock || undefined"
            :aria-pressed="detail?.id === version.id"
            @click="detail = version"
          >
            查看报告与布局
          </ElButton>
          <ElButton
            native-type="button"
            type="primary"
            :disabled="!!lock || !canStart(version)"
            :title="startTitle(version)"
            @click="emit('start', version.id, $event.currentTarget as HTMLElement)"
          >
            {{ selectionMode === 'change' ? '选择此版本换模板' : '使用此版本创作' }}
          </ElButton>
        </template>
      </VersionColumn>
    </ResourceTable>
    <LoadMoreButton v-if="hasMore" :disabled="busy" @click="more">加载更多模板版本</LoadMoreButton>
    <TemplateVersionDetails
      v-if="detail"
      :key="detail.id"
      :version="detail"
      :can-manage="canManage"
      :workspace-id="workspaceId"
      :actions="actions"
      :blocked="lifecyclePending || metadataPending"
      @updated="updateVersion"
      @pending="versionPending = $event"
      @dirty="detailDirty = $event"
      @denied="emit('denied')"
    />
  </SurfaceCard>
</template>
<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ElButton, ElTableColumn } from 'element-plus'
import type { Template, TemplateVersion } from '@aippt/protocol/types'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import ResourceTable from '../ui/ResourceTable.vue'
import SurfaceCard from '../ui/SurfaceCard.vue'
import { readinessLabels, versionStatusLabels } from './template-labels'
import TemplateCatalogMetadataPanel from './TemplateCatalogMetadataPanel.vue'
import TemplateLifecyclePanel from './TemplateLifecyclePanel.vue'
import TemplateVersionDetails from './TemplateVersionDetails.vue'
import { useTemplateVersions } from './use-template-versions'

/**
 * 一个模板的版本区：共享与管理、版本列表、所选版本的报告与布局确认。
 * 它替换模板列表显示在主区；有未保存或未结束的内容时把原因上报给模板页，由模板页锁住离开和换范围。
 */
const props = defineProps<{
  template: Template
  workspaceId?: string
  actions: string[]
  canRead: boolean
  canManage: boolean
  selectionMode?: 'create' | 'change'
}>()
const emit = defineEmits<{
  /** 模板本身有变化：共享范围、状态、目录信息，或随版本发布变为可选。 */
  updated: [Template]
  /** 版本区被占用的原因；空串表示可以离开。 */
  locked: [string]
  denied: []
  preview: [trigger: HTMLElement]
  close: []
  start: [versionId: string, trigger: HTMLElement]
}>()
const {
  versions,
  busy,
  error,
  hasMore,
  reload,
  more,
  detail,
  versionPending,
  detailDirty,
  lifecyclePending,
  metadataPending,
  lock,
  updateVersion,
  canStart,
  startTitle,
} = useTemplateVersions(props, {
  updated: (template) => emit('updated', template),
  denied: () => emit('denied'),
})
// 列组件独立于表格推导类型，显式绑定协议行类型才能保留单元格的严格检查。
const VersionColumn = ElTableColumn<TemplateVersion>

const heading = ref<HTMLElement>(),
  managementExpanded = ref(false)
watch(
  () => lifecyclePending.value || metadataPending.value,
  (pending) => {
    // 待核对的共享、停用或目录保存必须看得到核对入口；结束后保留用户的展开状态。
    if (pending) managementExpanded.value = true
  }
)
// 同步上报：模板页靠它决定能否返回列表、换范围或关闭外层窗口，不能晚一拍。
watch(lock, (value) => emit('locked', value), { flush: 'sync' })
onMounted(() => {
  // 版本区替换了列表：焦点跟到新的工作上下文，返回时由模板页交还原入口。
  heading.value?.focus({ preventScroll: true })
  heading.value?.scrollIntoView({ block: 'start' })
})
onBeforeUnmount(() => emit('locked', ''))
</script>
<style scoped>
.resource-editor {
  /* 版本区与其它完整面板共用外观，仅保留返回列表所需的滚动定位。 */
  margin-top: 0;
  scroll-margin-top: 24px;
}
.resource-editor header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.template-management {
  margin: 20px 0;
  padding: 12px 0;
  border-block: 1px solid var(--ui-border);
}
.template-management > summary {
  color: var(--ui-muted);
  font-size: 15px;
  cursor: pointer;
}
/* 目录信息表单是子组件的根元素，在这里限制宽度。 */
.template-management form {
  display: grid;
  gap: 16px;
  max-width: 680px;
}
.versions-toolbar {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 16px;
  margin-bottom: 12px;
}
.versions-toolbar p {
  margin: 0 auto 0 0;
}
</style>
