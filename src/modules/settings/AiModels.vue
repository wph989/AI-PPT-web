<template>
  <AiResourceCatalog
    v-model:query="catalog.draftQuery"
    :catalog="catalog"
    noun="模型"
    heading-id="models-title"
    description="管理允许能力、请求策略和最近测试。模型使用范围继承供应商。"
    create-id="models-create"
    search-label="搜索模型名称或标识"
    search-placeholder="输入名称或模型标识"
    empty-hint="当前范围暂无模型，请先配置供应商，再登记模型。"
    pager-id="aimodels-page-size"
    :can-read="canRead"
    :can-manage="canManage"
  >
    <template #filters>
      <div class="resource-toolbar" role="group" aria-label="模型筛选">
        <label
          >模型种类<select v-model="filters.kind" :disabled="catalog.busy" @change="changeKind">
            <option value="">全部类型</option>
            <option v-for="(label, key) in kindLabels" :key="key" :value="key">{{ label }}</option>
          </select></label
        >
        <label v-if="filters.kind === 'embedding'"
          >Embedding 输入类型<select
            v-model="filters.embeddingInputType"
            :disabled="catalog.busy"
            @change="catalog.resetPage()"
          >
            <option value="">全部输入类型</option>
            <option value="text">纯文本</option>
            <option value="multimodal">文本与图片</option>
          </select></label
        >
        <label
          >启用状态<select
            v-model="filters.enabled"
            :disabled="catalog.busy"
            @change="catalog.resetPage()"
          >
            <option value="">全部启用状态</option>
            <option value="true">已启用</option>
            <option value="false">已停用</option>
          </select></label
        >
        <label
          >可用状态<select
            v-model="filters.availability"
            :disabled="catalog.busy"
            @change="catalog.resetPage()"
          >
            <option value="">全部可用状态</option>
            <option v-for="(label, key) in availabilityLabels" :key="key" :value="key">
              {{ label }}
            </option>
          </select></label
        >
        <label
          >创建者关系<select
            v-model="filters.access"
            :disabled="catalog.busy"
            @change="catalog.resetPage()"
          >
            <option value="">全部创建者</option>
            <option value="owned">本人创建</option>
            <option value="shared">他人共享</option>
          </select></label
        >
      </div>
    </template>
    <ModelColumn label="模型 / 来源" min-width="200">
      <template #default="{ row: model }">
        <strong>{{ model.displayName }}</strong><small class="model-key">{{
          model.modelKey
        }}</small>
        <small
          >{{ model.providerName }} · {{ model.scope === 'personal' ? '个人' : '团队共享' }}</small
        >
      </template>
    </ModelColumn>
    <ModelColumn label="种类与允许能力" min-width="160">
      <template #default="{ row: model }">
        {{ kindLabels[model.kind] }}
        <div class="model-capability-tags">
          <span v-for="capability in model.capabilities" :key="capability">{{
            capabilityLabels[capability]
          }}</span>
        </div>
        <small v-if="model.kind === 'embedding'">{{
          model.embeddingInputType === 'multimodal' ? '文本与图片' : '纯文本'
        }}</small>
      </template>
    </ModelColumn>
    <ModelColumn label="状态与请求策略" min-width="160">
      <template #default="{ row: model }">
        <span class="design-pill" :class="{ failed: model.availability !== 'available' }">{{
          availabilityLabels[model.availability]
        }}</span><small
          >额外重试 {{ model.extraRetries }} 次 · 超时 {{ model.timeoutSeconds }} 秒</small
        ><small>{{ model.apiMode }}</small>
      </template>
    </ModelColumn>
    <ModelColumn label="最近能力测试" min-width="160">
      <template #default="{ row: model }">
        {{ lastTestText(model.lastTest, '不支持所选测试')
        }}<small v-if="model.lastTest">{{ formatDateTime(model.lastTest.startedAt) }}</small>
      </template>
    </ModelColumn>
    <ModelColumn label="操作" min-width="240">
      <template #default="{ row: model }">
        <div class="row-actions provider-row-actions">
          <ElButton
            v-for="action in rowActions(model)"
            :key="action.mode"
            class="text-button"
            :aria-label="action.label"
            :title="action.title"
            :disabled="action.disabled"
            native-type="button"
            link
            @click="catalog.open(model.id, $event, action.mode)"
          >
            {{ action.text }}
          </ElButton>
        </div>
      </template>
    </ModelColumn>
    <template #footer>
      <p class="design-notice">
        保存配置不会发起收费请求。能力声明与测试结论分别记录；目录导入的模型默认停用，测试不会自动启用或调整顺序。
      </p>
      <AiModelEditor
        v-if="catalog.editorOpen"
        :key="catalog.editingId ?? 'new'"
        :model-id="catalog.editingId"
        :mode="catalog.editorMode"
        :workspace-id="workspaceId"
        :actions="actions"
        @close="catalog.close()"
        @changed="catalog.changed()"
      />
    </template>
  </AiResourceCatalog>
</template>
<script setup lang="ts">
import { reactive } from 'vue'
import { ElButton, ElTableColumn } from 'element-plus'
import type { AiModel } from '@aippt/protocol/types'
import { formatDateTime } from '../shared/format'
import { useAiAccess } from './ai-access'
import { availabilityLabels, capabilityLabels, kindLabels, lastTestText } from './ai-labels'
import AiModelEditor from './AiModelEditor.vue'
import AiResourceCatalog from './AiResourceCatalog.vue'
import { useResourceCatalog } from './resource-catalog'

type Mode = 'config' | 'test' | 'delete'
const props = defineProps<{ workspaceId: string | null; actions: string[] }>()
const emit = defineEmits<{ editing: [boolean]; loading: [boolean] }>()
const { canRead, canManage, canTest, manages } = useAiAccess(() => props.actions)
// 筛选交给服务端筛完再分页，避免只筛当前页造成漏项。
const filters = reactive({
  kind: '',
  embeddingInputType: '',
  enabled: '',
  availability: '',
  access: '',
})
const catalog = useResourceCatalog<AiModel, Mode>({
  path: '/ai/models',
  schema: 'AiModelList',
  failureText: '模型读取失败',
  defaultMode: 'config',
  workspaceId: () => props.workspaceId,
  canRead: () => canRead.value,
  filters,
  fallbackFocusId: 'models-create',
  // 其他页面（例如供应商的目录导入）可能刚新增了模型。
  refreshOnActivate: true,
  editing: (open) => emit('editing', open),
  loading: (busy) => emit('loading', busy),
})
function changeKind() {
  if (filters.kind !== 'embedding') filters.embeddingInputType = ''
  catalog.resetPage()
}

interface RowAction {
  mode: Mode
  text: string
  label?: string
  title: string
  disabled: boolean
}
// 置灰的按钮没法用键盘聚焦，悬停说明要覆盖三种原因：编辑器占用、没有测试权限、资源不归自己管。
function rowActions(model: AiModel): RowAction[] {
  const own = manages(model)
  const occupied = catalog.editorOpen ? '请先关闭当前模型编辑器' : ''
  return [
    {
      mode: 'config',
      text: own ? '配置' : '查看',
      label: own ? '编辑配置' : '查看配置',
      title: occupied || (own ? '编辑模型配置' : '查看模型配置'),
      disabled: catalog.editorOpen,
    },
    {
      mode: 'test',
      text: '测试',
      title: occupied || (canTest.value ? '测试模型能力' : '需要模型测试权限'),
      disabled: catalog.editorOpen || !canTest.value,
    },
    {
      mode: 'delete',
      text: '删除',
      title:
        occupied ||
        (!canManage.value
          ? '需要模型管理权限才能删除'
          : own
            ? '删除模型'
            : '只能管理本人创建的模型，团队共享模型需团队管理员操作'),
      disabled: catalog.editorOpen || !own,
    },
  ]
}
// 列组件独立于表格推导类型，显式绑定行类型才能保留单元格的严格检查。
const ModelColumn = ElTableColumn<AiModel>
</script>
<style scoped>
.model-capability-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin: 6px 0;
}
.model-capability-tags > span {
  padding: 2px 7px;
  border-radius: 4px;
  background: #eef1f6;
  color: #52647d;
  font-size: 13px;
}
</style>
