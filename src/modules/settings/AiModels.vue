<template>
  <section class="space-y-3" :aria-labelledby="headingId" :aria-busy="catalog.busy">
    <DataToolbar>
      <template #search>
        <form class="flex items-center gap-2" @submit.prevent="catalog.search()">
          <div class="relative min-w-[200px] flex-1">
            <Search
              class="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              :id="searchId"
              v-model="catalog.draftQuery"
              size="sm"
              clearable
              maxlength="200"
              class="pl-8"
              :aria-label="translate('搜索模型名称或标识')"
              :placeholder="translate('搜索模型名称或 ID…')"
              :disabled="catalog.busy"
              @clear="catalog.search()"
            />
          </div>
          <Button variant="outline" size="sm" :disabled="catalog.busy || !canRead" type="submit">
            {{ translate('查询') }}
          </Button>
        </form>
      </template>

      <template #filters>
        <Select
          :id="kindId"
          v-model="filters.kind"
          size="sm"
          class="w-[124px]"
          :aria-label="translate('模型种类')"
          :options="kindFilterOptions"
          :disabled="catalog.busy"
          @change="changeKind"
        />
        <Select
          :id="enabledId"
          v-model="filters.enabled"
          size="sm"
          class="w-[116px]"
          :aria-label="translate('启用状态')"
          :options="enabledOptions"
          :disabled="catalog.busy"
          @change="catalog.resetPage()"
        />
        <Select
          v-if="!provider"
          :id="availabilityId"
          v-model="filters.availability"
          size="sm"
          class="w-[132px]"
          :aria-label="translate('可用状态')"
          :options="availabilityOptions"
          :disabled="catalog.busy"
          @change="catalog.resetPage()"
        />
      </template>

      <template #actions>
        <h2 :id="headingId" class="sr-only">{{ translate('模型列表') }}</h2>
        <Button
          variant="ghost"
          size="icon-sm"
          type="button"
          :disabled="catalog.busy || !canRead"
          :aria-label="translate('刷新模型列表')"
          :title="translate('刷新列表')"
          @click="catalog.load()"
        >
          <RefreshCw :class="['size-3.5', catalog.busy ? 'animate-spin' : '']" aria-hidden="true" />
        </Button>
        <Button
          v-if="provider"
          variant="outline"
          size="sm"
          type="button"
          :disabled="!provider.enabled || catalog.editorOpen"
          :title="
            !provider.enabled
              ? translate('请先启用当前服务商后再拉取模型')
              : translate('从服务商拉取全量模型目录')
          "
          @click="emit('openCatalog', $event)"
        >
          <Download class="size-3.5" aria-hidden="true" />
          {{ translate('拉取模型') }}
        </Button>
        <Button
          :id="createId"
          size="sm"
          type="button"
          :disabled="!canCreateModel || catalog.busy || catalog.editorOpen"
          :title="createTitle"
          @click="catalog.open(null, $event)"
        >
          <Plus class="size-3.5" aria-hidden="true" />
          {{ provider ? translate('手动添加') : translate('新增模型') }}
        </Button>
      </template>
    </DataToolbar>

    <Alert v-if="toggleError || catalog.error" tone="error" class="my-0">
      {{ toggleError || catalog.error }}
    </Alert>

    <div class="data-table-frame">
      <table v-if="catalog.items.length" class="data-table">
        <thead>
          <tr>
            <th class="w-[30%]">{{ translate('模型名称 / ID') }}</th>
            <th v-if="!provider" class="w-[15%]">{{ translate('服务商') }}</th>
            <th class="w-[24%]">{{ translate('类型与能力') }}</th>
            <th class="w-[14%]">{{ translate('状态') }}</th>
            <th class="w-[12%]">{{ translate('最近测试') }}</th>
            <th class="w-[88px] text-right">{{ translate('启用') }}</th>
            <th class="w-[116px] text-right">{{ translate('操作') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="model in catalog.items"
            :key="model.id"
            :data-selected="(catalog.editorOpen && catalog.editingId === model.id) || undefined"
          >
            <td class="max-w-0">
              <div class="flex items-center gap-2 min-w-0">
                <span class="truncate font-medium text-foreground" :title="model.displayName">
                  {{ model.displayName }}
                </span>
                <span
                  v-if="model.modelKey !== model.displayName"
                  class="hidden truncate rounded bg-secondary px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground xl:inline-block max-w-[180px]"
                  :title="model.modelKey"
                >
                  {{ model.modelKey }}
                </span>
              </div>
            </td>
            <td v-if="!provider" class="max-w-0">
              <span
                class="block truncate text-[13px] text-muted-foreground"
                :title="model.providerName"
              >
                {{ model.providerName }}
              </span>
            </td>
            <td>
              <div class="flex flex-nowrap items-center gap-1 overflow-hidden">
                <Badge tone="neutral">{{ shortKindLabel(model.kind) }}</Badge>
                <Badge v-if="model.capabilities.includes('image_input')" tone="brand">
                  {{ translate('视觉') }}
                </Badge>
                <Badge v-if="model.capabilities.includes('tool_calling')" tone="neutral">
                  {{ translate('工具') }}
                </Badge>
                <Badge v-if="model.capabilities.includes('structured_output')" tone="neutral">
                  JSON
                </Badge>
              </div>
            </td>
            <td class="whitespace-nowrap">
              <Badge :tone="availabilityTones[model.availability]">
                {{ availabilityLabels[model.availability] }}
              </Badge>
            </td>
            <td class="whitespace-nowrap text-[12px] text-muted-foreground">
              {{ lastTestText(model.lastTest, translate('不支持')) }}
            </td>
            <td class="text-right whitespace-nowrap">
              <div class="inline-flex justify-end">
                <Switch
                  :model-value="model.enabled"
                  :disabled="!manages(model) || togglingId === model.id || catalog.editorOpen"
                  :aria-label="
                    translate('切换模型 {value1} 启用状态', { value1: model.displayName })
                  "
                  @update:model-value="toggleModelEnabled(model, $event)"
                />
              </div>
            </td>
            <td class="text-right whitespace-nowrap">
              <div class="inline-flex items-center justify-end gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  class="h-7 px-2 text-[12px]"
                  type="button"
                  :disabled="catalog.editorOpen || !canTest"
                  :title="canTest ? translate('测试模型能力') : translate('需要测试权限')"
                  @click="catalog.open(model.id, $event, 'test')"
                >
                  {{ translate('测试') }}
                </Button>
                <RowActionMenu
                  :label="translate('{value1} 更多操作', { value1: model.displayName })"
                  :items="menuItems(model)"
                  @select="(key, ev) => onMenuSelect(model, key, ev)"
                />
              </div>
            </td>
          </tr>
        </tbody>
      </table>
      <EmptyState v-else :title="emptyText" role="status" class="border-0 py-10" />
    </div>

    <CursorPager
      id="aimodels-page-size"
      :page="catalog.pageIndex + 1"
      :count="catalog.items.length"
      :total="catalog.total"
      :size="catalog.limit"
      :has-next="!!catalog.nextCursor"
      :disabled="catalog.busy"
      @size="catalog.resize"
      @first="catalog.first()"
      @previous="catalog.previous()"
      @next="catalog.next()"
    />

    <AiModelEditor
      v-if="catalog.editorOpen"
      :key="catalog.editingId ?? `new-${provider?.id ?? 'all'}`"
      :model-id="catalog.editingId"
      :default-provider-id="provider?.id ?? null"
      :mode="catalog.editorMode"
      :workspace-id="workspaceId"
      :actions="actions"
      @close="catalog.close()"
      @changed="onEditorChanged"
    />
  </section>
</template>

<script setup lang="ts">
import { computed, reactive, ref, useId, watch } from 'vue'
import { Download, Plus, RefreshCw, Search } from '@lucide/vue'
import type { AiModel, AiModelPatch, AiProvider } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import Input from '@/components/ui/Input.vue'
import Select from '@/components/ui/Select.vue'
import Switch from '@/components/ui/Switch.vue'
import { api } from '../shared/api'
import CursorPager from '../ui/CursorPager.vue'
import DataToolbar from '../ui/DataToolbar.vue'
import RowActionMenu, { type RowActionItem } from '../ui/RowActionMenu.vue'
import { useAiAccess } from './ai-access'
import { availabilityLabels, availabilityTones, kindLabels, lastTestText } from './ai-labels'
import AiModelEditor from './AiModelEditor.vue'
import { translate } from './messages'
import { useResourceCatalog } from './resource-catalog'

type Mode = 'config' | 'test' | 'delete'

const props = withDefaults(
  defineProps<{
    workspaceId: string | null
    actions: string[]
    provider?: AiProvider | null
  }>(),
  {
    provider: null,
  }
)

const emit = defineEmits<{
  editing: [boolean]
  loading: [boolean]
  openCatalog: [origin: Event | HTMLElement | null]
  changed: []
}>()

const { canRead, canManage, canTest, manages } = useAiAccess(() => props.actions)

const filters = reactive({
  providerId: props.provider?.id ?? '',
  kind: '',
  embeddingInputType: '',
  enabled: '',
  availability: '',
})

const searchId = useId()
const kindId = useId()
const enabledId = useId()
const availabilityId = useId()
const headingId = computed(() =>
  props.provider ? `provider-models-${props.provider.id}` : 'models-title'
)
const createId = computed(() => (props.provider ? 'provider-models-create' : 'models-create'))

const togglingId = ref<string | null>(null)
const toggleError = ref('')

const canCreateModel = computed(() => (props.provider ? manages(props.provider) : canManage.value))

const createTitle = computed(() =>
  !canCreateModel.value
    ? translate('需要管理权限才能添加模型')
    : catalog.editorOpen
      ? translate('请先关闭当前模型编辑器')
      : translate('添加模型')
)

const kindFilterOptions = computed(() => [
  { label: translate('全部类型'), value: '' },
  ...Object.entries(kindLabels).map(([value, label]) => ({ label, value })),
])

const enabledOptions = computed(() => [
  { label: translate('全部状态'), value: '' },
  { label: translate('已启用'), value: 'true' },
  { label: translate('已停用'), value: 'false' },
])

const availabilityOptions = computed(() => [
  { label: translate('全部可用性'), value: '' },
  ...Object.entries(availabilityLabels).map(([value, label]) => ({ label, value })),
])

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
  refreshOnActivate: true,
  editing: (open) => emit('editing', open),
  loading: (busy) => emit('loading', busy),
})

watch(
  () => props.provider?.id ?? '',
  (nextProviderId, prevProviderId) => {
    if (nextProviderId === prevProviderId) return
    filters.providerId = nextProviderId
    catalog.draftQuery = ''
    toggleError.value = ''
    catalog.search()
  }
)

const emptyText = computed(() =>
  !canRead.value
    ? translate('当前范围没有读取模型的权限。')
    : catalog.busy
      ? translate('正在加载模型列表…')
      : catalog.error
        ? translate('模型列表读取失败，请刷新重试。')
        : catalog.filtered &&
            (!props.provider || filters.kind || filters.enabled || catalog.draftQuery)
          ? translate('没有匹配的模型，请调整筛选条件。')
          : props.provider
            ? translate('该服务商下暂未登记模型，可点击右上角「拉取模型」一键导入。')
            : translate('当前空间暂无已登记模型，请先选择服务商拉取或添加模型。')
)

function shortKindLabel(kind: AiModel['kind']): string {
  if (kind === 'language') return translate('对话')
  if (kind === 'embedding') return translate('向量')
  if (kind === 'rerank') return translate('重排')
  return translate('图像')
}

function changeKind() {
  if (filters.kind !== 'embedding') filters.embeddingInputType = ''
  catalog.resetPage()
}

function menuItems(model: AiModel): RowActionItem[] {
  const own = manages(model)
  return [
    {
      key: 'config',
      label: own ? translate('配置参数') : translate('查看配置'),
      disabled: catalog.editorOpen,
    },
    {
      key: 'test',
      label: translate('能力测试'),
      disabled: catalog.editorOpen || !canTest.value,
    },
    {
      key: 'delete',
      label: translate('删除模型'),
      danger: true,
      separatorBefore: true,
      disabled: catalog.editorOpen || !own,
    },
  ]
}

function onMenuSelect(model: AiModel, key: string, event: Event | HTMLElement | null) {
  catalog.open(model.id, event, key as Mode)
}

async function toggleModelEnabled(model: AiModel, nextEnabled: boolean) {
  if (!manages(model) || togglingId.value) return
  togglingId.value = model.id
  toggleError.value = ''
  const scope = props.workspaceId ? { workspaceId: props.workspaceId } : {}
  try {
    const fresh = await api.request<AiModel>(`/ai/models/${model.id}`, {
      schema: 'AiModel',
      ...scope,
    })
    if (!fresh.etag) throw new Error(translate('未能获取模型版本号'))
    const body: AiModelPatch = { enabled: nextEnabled }
    await api.request<AiModel>(`/ai/models/${model.id}`, {
      method: 'PATCH',
      body,
      etag: fresh.etag,
      schema: 'AiModel',
      ...scope,
    })
    await catalog.load()
    emit('changed')
  } catch (failure) {
    toggleError.value = failure instanceof Error ? failure.message : translate('更新模型状态失败')
  } finally {
    togglingId.value = null
  }
}

function onEditorChanged() {
  catalog.changed()
  emit('changed')
}

defineExpose({
  reload: () => catalog.load(),
  items: computed(() => catalog.items),
})
</script>
