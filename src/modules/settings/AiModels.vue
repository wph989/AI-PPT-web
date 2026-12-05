<template>
  <AiResourceCatalog
    v-model:query="catalog.draftQuery"
    :catalog="catalog"
    :noun="translate('模型')"
    heading-id="models-title"
    create-id="models-create"
    :search-label="translate('搜索模型名称或标识')"
    :search-placeholder="translate('输入名称或模型标识')"
    :empty-hint="translate('当前范围暂无模型，请先配置供应商，再登记模型。')"
    pager-id="aimodels-page-size"
    :can-read="canRead"
    :can-manage="canManage"
  >
    <template #filters>
      <div
        class="space-y-3 rounded-xl border border-border bg-secondary p-3.5"
        role="group"
        :aria-label="translate('模型筛选')"
      >
        <div class="flex flex-wrap items-end gap-3">
          <FormField
            class="grid min-w-[170px] flex-1 gap-1.5"
            :id="kindId"
            :label="translate('模型种类')"
          >
            <Select
              :id="kindId"
              v-model="filters.kind"
              size="sm"
              class="w-full"
              :options="kindFilterOptions"
              :placeholder="translate('全部类型')"
              :disabled="catalog.busy"
              @change="changeKind"
            />
          </FormField>
          <FormField
            v-if="filters.kind === 'embedding'"
            class="grid min-w-[170px] flex-1 gap-1.5"
            :id="embeddingId"
            :label="translate('Embedding 输入类型')"
          >
            <Select
              :id="embeddingId"
              v-model="filters.embeddingInputType"
              size="sm"
              class="w-full"
              :options="embeddingOptions"
              :placeholder="translate('全部输入类型')"
              :disabled="catalog.busy"
              @change="catalog.resetPage()"
            />
          </FormField>
          <FormField
            class="grid min-w-[170px] flex-1 gap-1.5"
            :id="enabledId"
            :label="translate('启用状态')"
          >
            <Select
              :id="enabledId"
              v-model="filters.enabled"
              size="sm"
              class="w-full"
              :options="enabledOptions"
              :placeholder="translate('全部启用状态')"
              :disabled="catalog.busy"
              @change="catalog.resetPage()"
            />
          </FormField>
          <FormField
            class="grid min-w-[170px] flex-1 gap-1.5"
            :id="availabilityId"
            :label="translate('可用状态')"
          >
            <Select
              :id="availabilityId"
              v-model="filters.availability"
              size="sm"
              class="w-full"
              :options="availabilityOptions"
              :placeholder="translate('全部可用状态')"
              :disabled="catalog.busy"
              @change="catalog.resetPage()"
            />
          </FormField>
          <Button
            variant="outline"
            size="sm"
            type="button"
            :aria-expanded="moreFilters"
            @click="moreFilters = !moreFilters"
          >
            {{ translate('更多筛选') }}{{ filters.access ? translate(' · 已应用') : '' }}
          </Button>
        </div>
        <div
          v-show="moreFilters"
          class="flex flex-wrap items-end gap-3 border-t border-border pt-3"
        >
          <FormField
            class="grid min-w-[180px] max-w-[260px] flex-1 gap-1.5"
            :id="accessId"
            :label="translate('创建者关系')"
          >
            <Select
              :id="accessId"
              v-model="filters.access"
              size="sm"
              class="w-full"
              :options="accessOptions"
              :placeholder="translate('全部创建者')"
              :disabled="catalog.busy"
              @change="catalog.resetPage()"
            />
          </FormField>
        </div>
      </div>
    </template>

    <TableHeader>
      <TableRow>
        <TableHead class="w-[26%]">{{ translate('模型 / 来源') }}</TableHead>
        <TableHead class="w-[26%]">{{ translate('种类与允许能力') }}</TableHead>
        <TableHead class="w-[18%]">{{ translate('状态与请求策略') }}</TableHead>
        <TableHead class="w-[13%]">{{ translate('最近能力测试') }}</TableHead>
        <TableHead class="w-[190px]">{{ translate('操作') }}</TableHead>
      </TableRow>
    </TableHeader>
    <TableBody>
      <TableRow
        v-for="model in catalog.items"
        :key="model.id"
        :data-selected="(catalog.editorOpen && catalog.editingId === model.id) || undefined"
      >
        <TableCell class="space-y-1 min-w-0">
          <strong class="block font-semibold text-foreground [overflow-wrap:anywhere] break-all">
            {{ model.displayName }}
          </strong>
          <span
            class="model-key block font-mono text-xs text-muted-foreground [overflow-wrap:anywhere] break-all"
          >
            {{ model.modelKey }}
          </span>
          <span class="block text-xs text-muted-foreground [overflow-wrap:anywhere]">
            {{ model.providerName }} ·
            {{ model.scope === 'personal' ? translate('个人') : translate('团队共享') }}
          </span>
        </TableCell>
        <TableCell class="space-y-1.5">
          <span class="block text-sm text-foreground">{{ kindLabels[model.kind] }}</span>
          <div class="flex flex-wrap gap-1">
            <Badge v-for="capability in model.capabilities" :key="capability" tone="neutral">
              {{ capabilityLabels[capability] }}
            </Badge>
          </div>
          <span v-if="model.kind === 'embedding'" class="block text-xs text-muted-foreground">
            {{
              model.embeddingInputType === 'multimodal'
                ? translate('文本与图片')
                : translate('纯文本')
            }}
          </span>
        </TableCell>
        <TableCell class="space-y-1">
          <div>
            <Badge :tone="availabilityTones[model.availability]">
              {{ availabilityLabels[model.availability] }}
            </Badge>
          </div>
          <span class="block text-xs text-muted-foreground">
            {{ translate('额外重试') }} {{ model.extraRetries }} {{ translate('次 · 超时') }}
            {{ model.timeoutSeconds }} {{ translate('秒') }}
          </span>
          <span class="block font-mono text-xs text-muted-foreground">{{ model.apiMode }}</span>
        </TableCell>
        <TableCell class="space-y-1">
          <span class="block text-sm text-foreground">
            {{ lastTestText(model.lastTest, translate('不支持所选测试')) }}
          </span>
          <span v-if="model.lastTest" class="block text-xs text-muted-foreground whitespace-nowrap">
            {{ formatDateTime(model.lastTest.startedAt) }}
          </span>
        </TableCell>
        <TableCell class="whitespace-nowrap">
          <div class="provider-row-actions flex flex-wrap items-center gap-1.5">
            <Button
              v-for="action in rowActions(model)"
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
              @click="catalog.open(model.id, $event, action.mode)"
            >
              {{ action.text }}
            </Button>
          </div>
        </TableCell>
      </TableRow>
    </TableBody>

    <template #footer>
      <p
        class="rounded-xl border border-border bg-secondary px-4 py-2.5 text-xs leading-relaxed text-muted-foreground"
      >
        {{
          translate(
            '保存配置不会发起收费请求。能力声明与测试结论分别记录；目录导入的模型默认停用，测试不会自动启用或调整顺序。'
          )
        }}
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
import FormField from '@/components/ui/FormField.vue'
import { translate } from './messages'

import { computed, reactive, ref, useId } from 'vue'
import type { AiModel } from '@aippt/protocol/types'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Select from '@/components/ui/Select.vue'
import TableBody from '@/components/ui/TableBody.vue'
import TableCell from '@/components/ui/TableCell.vue'
import TableHead from '@/components/ui/TableHead.vue'
import TableHeader from '@/components/ui/TableHeader.vue'
import TableRow from '@/components/ui/TableRow.vue'
import { formatDateTime } from '../shared/format'
import { useAiAccess } from './ai-access'
import {
  availabilityLabels,
  availabilityTones,
  capabilityLabels,
  kindLabels,
  lastTestText,
} from './ai-labels'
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
const moreFilters = ref(false),
  kindId = useId(),
  embeddingId = useId(),
  enabledId = useId(),
  availabilityId = useId(),
  accessId = useId()
const kindFilterOptions = computed(() => [
  {
    get label() {
      return translate('全部类型')
    },
    value: '',
  },
  ...Object.entries(kindLabels).map(([value, label]) => ({ label, value })),
])
const embeddingOptions = [
  {
    get label() {
      return translate('全部输入类型')
    },
    value: '',
  },
  {
    get label() {
      return translate('纯文本')
    },
    value: 'text',
  },
  {
    get label() {
      return translate('文本与图片')
    },
    value: 'multimodal',
  },
]
const enabledOptions = [
  {
    get label() {
      return translate('全部启用状态')
    },
    value: '',
  },
  {
    get label() {
      return translate('已启用')
    },
    value: 'true',
  },
  {
    get label() {
      return translate('已停用')
    },
    value: 'false',
  },
]
const availabilityOptions = computed(() => [
  {
    get label() {
      return translate('全部可用状态')
    },
    value: '',
  },
  ...Object.entries(availabilityLabels).map(([value, label]) => ({ label, value })),
])
const accessOptions = [
  {
    get label() {
      return translate('全部创建者')
    },
    value: '',
  },
  {
    get label() {
      return translate('本人创建')
    },
    value: 'owned',
  },
  {
    get label() {
      return translate('他人共享')
    },
    value: 'shared',
  },
]
const catalog = useResourceCatalog<AiModel, Mode>({
  path: '/ai/models',
  schema: 'AiModelList',
  get failureText() {
    return translate('模型读取失败')
  },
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
  const occupied = catalog.editorOpen ? translate('请先关闭当前模型编辑器') : ''
  return [
    {
      mode: 'config',
      text: own ? translate('配置') : translate('查看'),
      label: own ? translate('编辑配置') : translate('查看配置'),
      title: occupied || (own ? translate('编辑模型配置') : translate('查看模型配置')),
      disabled: catalog.editorOpen,
    },
    {
      mode: 'test',
      get text() {
        return translate('测试')
      },
      title:
        occupied || (canTest.value ? translate('测试模型能力') : translate('需要模型测试权限')),
      disabled: catalog.editorOpen || !canTest.value,
    },
    {
      mode: 'delete',
      get text() {
        return translate('删除')
      },
      title:
        occupied ||
        (!canManage.value
          ? translate('需要模型管理权限才能删除')
          : own
            ? translate('删除模型')
            : translate('只能管理本人创建的模型，团队共享模型需团队管理员操作')),
      disabled: catalog.editorOpen || !own,
    },
  ]
}
</script>
