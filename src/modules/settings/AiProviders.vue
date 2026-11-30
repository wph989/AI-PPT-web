<template>
  <AiResourceCatalog
    v-model:query="catalog.draftQuery"
    :catalog="catalog"
    noun="供应商"
    heading-id="providers-title"
    create-id="providers-create"
    search-label="搜索供应商名称或身份"
    search-placeholder="输入名称或供应商 ID"
    empty-hint="当前范围暂无供应商，可新增连接后配置模型。"
    pager-id="aiproviders-page-size"
    :can-read="canRead"
    :can-manage="canManage"
  >
    <ProviderColumn label="供应商" min-width="200">
      <template #default="{ row: provider }">
        <strong>{{ provider.name }}</strong><span
          class="provider-status"
          :class="{ enabled: provider.enabled }"
          >{{ provider.enabled ? '已启用' : '已停用' }}</span
        >
        <small
          >配置 v{{ provider.revision }} ·
          {{ provider.scope === 'personal' ? '个人' : '团队共享' }}</small
        >
      </template>
    </ProviderColumn>
    <ProviderColumn label="协议 / API 根地址" min-width="160">
      <template #default="{ row: provider }">
        {{ protocols[provider.protocol]
        }}<small class="provider-endpoint">{{ provider.baseUrl }}</small>
      </template>
    </ProviderColumn>
    <ProviderColumn label="凭证状态" min-width="160">
      <template #default="{ row: provider }">
        <span :class="{ 'provider-credential-error': provider.credentialState === 'unreadable' }">{{
          credentialLabels[provider.credentialState]
        }}</span><small v-if="provider.apiKeyHint">{{ provider.apiKeyHint }}</small>
        <small>{{
          provider.apiKeyUpdatedAt
            ? '更新于 ' + formatDateTime(provider.apiKeyUpdatedAt)
            : '尚无密钥更新时间'
        }}</small>
      </template>
    </ProviderColumn>
    <ProviderColumn label="最近测试" min-width="160">
      <template #default="{ row: provider }">
        {{ lastTestText(provider.lastTest, '不支持连接测试')
        }}<small v-if="provider.lastTest">{{ formatDateTime(provider.lastTest.startedAt) }}</small>
      </template>
    </ProviderColumn>
    <ProviderColumn label="操作" min-width="240">
      <template #default="{ row: provider }">
        <div class="row-actions provider-row-actions">
          <ElButton
            v-for="action in rowActions(provider)"
            :key="action.mode"
            class="text-button"
            :aria-label="action.label"
            :title="action.title"
            :disabled="action.disabled"
            native-type="button"
            link
            @click="catalog.open(provider.id, $event, action.mode)"
          >
            {{ action.text }}
          </ElButton>
        </div>
      </template>
    </ProviderColumn>
    <template #footer>
      <details>
        <summary>连接、密钥与测试说明</summary>
        <p class="muted">密钥只写不回显。连接测试与模型能力测试分别记录。</p>
        <p class="muted">
          保存连接不会发起收费请求。可在供应商面板测试连接、拉取模型并导入所选模型；能力测试在模型面板单独发起。
        </p>
      </details>
      <AiProviderEditor
        v-if="catalog.editorOpen"
        :key="catalog.editingId ?? 'new'"
        :provider-id="catalog.editingId"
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
import { ElButton, ElTableColumn } from 'element-plus'
import type { AiProvider } from '@aippt/protocol/types'
import { formatDateTime } from '../shared/format'
import { useAiAccess } from './ai-access'
import { credentialLabels, lastTestText, protocols } from './ai-labels'
import AiProviderEditor from './AiProviderEditor.vue'
import AiResourceCatalog from './AiResourceCatalog.vue'
import { useResourceCatalog } from './resource-catalog'

type Mode = 'config' | 'test' | 'catalog' | 'delete'
const props = defineProps<{ workspaceId: string | null; actions: string[] }>()
const emit = defineEmits<{ editing: [boolean]; loading: [boolean] }>()
const { canRead, canManage, canTest, manages } = useAiAccess(() => props.actions)
const catalog = useResourceCatalog<AiProvider, Mode>({
  path: '/ai/providers',
  schema: 'AiProviderList',
  failureText: '供应商读取失败',
  defaultMode: 'config',
  workspaceId: () => props.workspaceId,
  canRead: () => canRead.value,
  fallbackFocusId: 'providers-create',
  editing: (open) => emit('editing', open),
  loading: (busy) => emit('loading', busy),
})

interface RowAction {
  mode: Mode
  text: string
  label?: string
  title: string
  disabled: boolean
}
// 置灰的按钮没法用键盘聚焦，悬停说明要覆盖三种原因：编辑器占用、没有测试权限、资源不归自己管。
function rowActions(provider: AiProvider): RowAction[] {
  const own = manages(provider)
  const occupied = catalog.editorOpen ? '请先关闭当前供应商编辑器' : ''
  return [
    {
      mode: 'config',
      text: own ? '配置' : '查看',
      label: own ? '编辑配置' : '查看配置',
      title: occupied || (own ? '编辑供应商配置' : '查看供应商配置'),
      disabled: catalog.editorOpen,
    },
    {
      mode: 'test',
      text: '测试',
      title: occupied || (canTest.value ? '测试供应商连接' : '需要测试权限'),
      disabled: catalog.editorOpen || !canTest.value,
    },
    {
      mode: 'catalog',
      text: '拉取模型',
      title: occupied || '拉取供应商模型列表',
      disabled: catalog.editorOpen,
    },
    {
      mode: 'delete',
      text: '删除',
      title:
        occupied ||
        (!canManage.value
          ? '需要供应商管理权限才能删除'
          : own
            ? '删除供应商'
            : '只能管理本人创建的供应商，团队共享供应商需团队管理员操作'),
      disabled: catalog.editorOpen || !own,
    },
  ]
}
// 列组件独立于表格推导类型，显式绑定行类型才能保留单元格的严格检查。
const ProviderColumn = ElTableColumn<AiProvider>
</script>
<style scoped>
.provider-status {
  display: inline-block;
  margin: 5px 0;
  padding: 2px 7px;
  border-radius: 4px;
  color: #52647d;
  background: #eef1f6;
  font-size: 13px;
}
.provider-status.enabled {
  color: #23776c;
  background: #e8f5ee;
}
.provider-credential-error {
  color: #9b2c26;
}
</style>
