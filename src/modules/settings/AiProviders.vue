<template>
  <AiResourceCatalog
    v-model:query="catalog.draftQuery"
    :catalog="catalog"
    :noun="translate('供应商')"
    heading-id="providers-title"
    create-id="providers-create"
    :search-label="translate('搜索供应商名称或身份')"
    :search-placeholder="translate('输入名称或供应商 ID')"
    :empty-hint="translate('当前范围暂无供应商，可新增连接后配置模型。')"
    pager-id="aiproviders-page-size"
    :can-read="canRead"
    :can-manage="canManage"
  >
    <TableHeader>
      <TableRow>
        <TableHead class="w-[22%]">{{ translate('供应商') }}</TableHead>
        <TableHead class="w-[24%]">{{ translate('协议 / API 根地址') }}</TableHead>
        <TableHead class="w-[18%]">{{ translate('凭证状态') }}</TableHead>
        <TableHead class="w-[14%]">{{ translate('最近测试') }}</TableHead>
        <TableHead class="w-[22%] min-w-[220px]">{{ translate('操作') }}</TableHead>
      </TableRow>
    </TableHeader>
    <TableBody>
      <TableRow
        v-for="provider in catalog.items"
        :key="provider.id"
        :data-selected="(catalog.editorOpen && catalog.editingId === provider.id) || undefined"
      >
        <TableCell class="space-y-1 min-w-0">
          <strong class="block font-semibold text-foreground [overflow-wrap:anywhere] break-all">
            {{ provider.name }}
          </strong>
          <div>
            <Badge :tone="provider.enabled ? 'success' : 'neutral'">
              {{ provider.enabled ? translate('已启用') : translate('已停用') }}
            </Badge>
          </div>
          <p class="text-xs text-muted-foreground">
            {{ translate('配置 v') }}{{ provider.revision }} ·
            {{ provider.scope === 'personal' ? translate('个人') : translate('团队共享') }}
          </p>
        </TableCell>
        <TableCell class="space-y-1 min-w-0">
          <span class="block text-sm text-foreground">{{ protocols[provider.protocol] }}</span>
          <span
            class="provider-endpoint block text-xs text-muted-foreground [overflow-wrap:anywhere] break-all"
          >
            {{ provider.baseUrl }}
          </span>
        </TableCell>
        <TableCell class="space-y-1">
          <span
            :class="[
              'block text-sm font-medium',
              provider.credentialState === 'unreadable'
                ? 'text-[var(--status-danger-fg)]'
                : 'text-foreground',
            ]"
          >
            {{ credentialLabels[provider.credentialState] }}
          </span>
          <span v-if="provider.apiKeyHint" class="block font-mono text-xs text-muted-foreground">
            {{ provider.apiKeyHint }}
          </span>
          <span class="block text-xs text-muted-foreground">
            {{
              provider.apiKeyUpdatedAt
                ? translate('更新于 ') + formatDateTime(provider.apiKeyUpdatedAt)
                : translate('尚无密钥更新时间')
            }}
          </span>
        </TableCell>
        <TableCell class="space-y-1">
          <span class="block text-sm text-foreground">
            {{ lastTestText(provider.lastTest, translate('不支持连接测试')) }}
          </span>
          <span
            v-if="provider.lastTest"
            class="block text-xs text-muted-foreground whitespace-nowrap"
          >
            {{ formatDateTime(provider.lastTest.startedAt) }}
          </span>
        </TableCell>
        <TableCell class="whitespace-nowrap">
          <div class="provider-row-actions flex flex-wrap items-center gap-1.5">
            <Button
              v-for="action in rowActions(provider)"
              :key="action.mode"
              :variant="action.mode === 'delete' ? 'ghost' : 'outline'"
              size="sm"
              :class="
                action.mode === 'delete'
                  ? 'text-[var(--status-danger-fg)] hover:bg-[var(--status-danger-bg)]'
                  : ''
              "
              :aria-label="action.label"
              :title="action.title"
              :disabled="action.disabled"
              type="button"
              @click="catalog.open(provider.id, $event, action.mode)"
            >
              {{ action.text }}
            </Button>
          </div>
        </TableCell>
      </TableRow>
    </TableBody>
    <template #footer>
      <Accordion type="multiple" class="mt-2">
        <AccordionItem value="help" :title="translate('连接、密钥与测试说明')">
          <div class="space-y-1.5 text-[13px] text-muted-foreground">
            <p>{{ translate('密钥只写不回显。连接测试与模型能力测试分别记录。') }}</p>
            <p>
              {{
                translate(
                  '保存连接不会发起收费请求。可在供应商面板测试连接、拉取模型并导入所选模型；能力测试在模型面板单独发起。'
                )
              }}
            </p>
          </div>
        </AccordionItem>
      </Accordion>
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
import { translate } from './messages'

import type { AiProvider } from '@aippt/protocol/types'
import Accordion from '@/components/ui/Accordion.vue'
import AccordionItem from '@/components/ui/AccordionItem.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import TableBody from '@/components/ui/TableBody.vue'
import TableCell from '@/components/ui/TableCell.vue'
import TableHead from '@/components/ui/TableHead.vue'
import TableHeader from '@/components/ui/TableHeader.vue'
import TableRow from '@/components/ui/TableRow.vue'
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
  get failureText() {
    return translate('供应商读取失败')
  },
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
  const occupied = catalog.editorOpen ? translate('请先关闭当前供应商编辑器') : ''
  return [
    {
      mode: 'config',
      text: own ? translate('配置') : translate('查看'),
      label: own ? translate('编辑配置') : translate('查看配置'),
      title: occupied || (own ? translate('编辑供应商配置') : translate('查看供应商配置')),
      disabled: catalog.editorOpen,
    },
    {
      mode: 'test',
      get text() {
        return translate('测试')
      },
      title: occupied || (canTest.value ? translate('测试供应商连接') : translate('需要测试权限')),
      disabled: catalog.editorOpen || !canTest.value,
    },
    {
      mode: 'catalog',
      get text() {
        return translate('拉取模型')
      },
      title: occupied || translate('拉取供应商模型列表'),
      disabled: catalog.editorOpen,
    },
    {
      mode: 'delete',
      get text() {
        return translate('删除')
      },
      title:
        occupied ||
        (!canManage.value
          ? translate('需要供应商管理权限才能删除')
          : own
            ? translate('删除供应商')
            : translate('只能管理本人创建的供应商，团队共享供应商需团队管理员操作')),
      disabled: catalog.editorOpen || !own,
    },
  ]
}
</script>
