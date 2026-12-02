<template>
  <div class="space-y-5">
    <Accordion>
      <AccordionItem value="intro" title="模板与布局使用说明">
        <p class="text-sm text-muted-foreground">
          模板管理配色与品牌，布局承载封面、观点、数据和行动计划。
        </p>
      </AccordionItem>
    </Accordion>
    <div class="template-browse-heading flex flex-wrap items-end justify-between gap-4">
      <div class="w-56 space-y-1.5">
        <label :for="scopeId" class="block text-sm font-medium text-foreground">模板范围</label>
        <Select
          :id="scopeId"
          ref="scopeSelect"
          :model-value="catalog.scope"
          :options="scopeOptions"
          :disabled="!!lock || importing"
          :title="lock || undefined"
          class="w-full"
          @change="catalog.changeScope($event)"
        />
      </div>
      <form class="flex flex-wrap items-center gap-2" @submit.prevent="search">
        <div class="w-64 sm:w-72">
          <Input
            v-model="queryDraft"
            aria-label="搜索模板"
            maxlength="200"
            placeholder="搜索模板名称"
            :disabled="catalog.busy"
          />
        </div>
        <Button :disabled="catalog.busy || !catalog.canRead" type="submit" variant="secondary">
          查询
        </Button>
        <Button
          v-if="catalog.criteria.query || queryDraft || hasFilters || hasDraftFilters"
          variant="outline"
          :disabled="catalog.busy"
          @click="clearSearch"
        >
          清除
        </Button>
        <Button
          variant="outline"
          :aria-expanded="filtersExpanded"
          aria-controls="template-catalog-filters"
          @click="filtersExpanded = !filtersExpanded"
        >
          筛选{{ hasFilters ? ' · 已应用' : '' }}
        </Button>
        <Button variant="outline" :disabled="catalog.busy" @click="catalog.refresh">
          刷新列表
        </Button>
      </form>
    </div>
    <form
      v-show="filtersExpanded"
      id="template-catalog-filters"
      class="space-y-4 rounded-xl border border-border bg-secondary p-4"
      @submit.prevent="search"
    >
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-3 2xl:grid-cols-6">
        <div class="space-y-1.5 min-w-0">
          <label :for="purposeId" class="block text-xs font-medium text-muted-foreground"
            >用途</label
          >
          <Input
            :id="purposeId"
            v-model="filtersDraft.purpose"
            maxlength="200"
            placeholder="用途关键词"
            :disabled="catalog.busy"
          />
        </div>
        <div class="space-y-1.5 min-w-0">
          <label :for="aspectRatioId" class="block text-xs font-medium text-muted-foreground"
            >页面比例</label
          >
          <Select
            :id="aspectRatioId"
            v-model="filtersDraft.aspectRatio"
            :options="aspectRatioOptions"
            placeholder="全部比例"
            :disabled="catalog.busy"
            class="w-full"
          />
        </div>
        <div class="space-y-1.5 min-w-0">
          <label :for="styleId" class="block text-xs font-medium text-muted-foreground">风格</label>
          <Input
            :id="styleId"
            v-model="filtersDraft.style"
            maxlength="200"
            placeholder="风格关键词"
            :disabled="catalog.busy"
          />
        </div>
        <div class="space-y-1.5 min-w-0">
          <label :for="ownerQueryId" class="block text-xs font-medium text-muted-foreground"
            >所有者</label
          >
          <Input
            :id="ownerQueryId"
            v-model="filtersDraft.ownerQuery"
            maxlength="200"
            placeholder="所有者名称"
            :disabled="catalog.busy"
          />
        </div>
        <div class="space-y-1.5 min-w-0">
          <label :for="statusId" class="block text-xs font-medium text-muted-foreground"
            >状态</label
          >
          <Select
            :id="statusId"
            v-model="filtersDraft.status"
            :options="statusFilterOptions"
            placeholder="全部状态"
            :disabled="catalog.busy"
            class="w-full"
          />
        </div>
        <div class="space-y-1.5 min-w-0">
          <label :for="versionNumberId" class="block text-xs font-medium text-muted-foreground"
            >目录版本号</label
          >
          <Input
            :id="versionNumberId"
            v-model="filtersDraft.versionNumber"
            type="number"
            min="1"
            max="100000"
            step="1"
            placeholder="全部版本号"
            :disabled="catalog.busy"
          />
        </div>
      </div>
      <div class="flex flex-wrap items-center justify-between gap-4 border-t border-border/60 pt-3">
        <p class="text-xs text-muted-foreground">
          比例与版本号按当前发布版筛选；没有发布版时使用最新版本。
        </p>
        <Button type="submit" size="sm" :disabled="catalog.busy || !catalog.canRead">
          应用筛选
        </Button>
      </div>
    </form>
    <div class="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
      <p>
        {{
          catalog.workspaceId
            ? '按当前团队授权预览与核验共享模板。'
            : '查看和管理当前账号的个人模板。'
        }}
      </p>
      <LoadMoreButton
        v-if="session.workspaceCursor"
        :disabled="session.busy || !!lock || importing"
        @click="session.moreWorkspaces"
      >
        加载更多团队
      </LoadMoreButton>
    </div>
    <Alert v-if="catalog.error" tone="error">{{ catalog.error }}</Alert>
    <p v-if="catalog.notice" class="text-sm text-muted-foreground" role="status">
      {{ catalog.notice }}
    </p>
    <div class="flex items-center justify-between gap-4">
      <p class="text-sm font-medium text-foreground">
        {{
          catalog.total === null
            ? `本页 ${catalog.items.length} 套模板 · 总数待统计`
            : `找到 ${catalog.total} 套模板`
        }}
      </p>
      <ToggleGroup v-model="layout" :items="layoutOptions" label="显示方式" />
    </div>
    <Table v-if="layout === 'list' && catalog.items.length">
      <TableHeader>
        <TableRow>
          <TableHead class="min-w-[200px]">模板</TableHead>
          <TableHead class="min-w-[120px]">状态</TableHead>
          <TableHead class="min-w-[120px]">范围</TableHead>
          <TableHead class="min-w-[180px]">用途与风格</TableHead>
          <TableHead class="min-w-[260px]">操作</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow v-for="item in catalog.items" :key="item.id">
          <TableCell>
            <button
              type="button"
              class="text-left font-medium text-foreground hover:text-primary disabled:text-muted-foreground disabled:cursor-not-allowed cursor-pointer transition-colors"
              :title="item.name"
              :disabled="!!lock"
              @click="emit('preview', item, $event.currentTarget as HTMLElement)"
            >
              {{ item.name }}
            </button>
          </TableCell>
          <TableCell class="whitespace-nowrap">
            <Badge :tone="templateStatusTones[item.status]">
              {{ templateStatusLabels[item.status] }}
            </Badge>
          </TableCell>
          <TableCell class="whitespace-nowrap text-muted-foreground">
            {{ visibilityLabel(item) }}
          </TableCell>
          <TableCell>
            <span class="text-muted-foreground" :title="catalogLabels(item)">
              {{ catalogLabels(item) || '未填写' }}
            </span>
          </TableCell>
          <TableCell class="whitespace-nowrap">
            <div class="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                :disabled="!!lock"
                @click="emit('preview', item, $event.currentTarget as HTMLElement)"
              >
                在线预览
              </Button>
              <Button
                variant="ghost"
                size="sm"
                :disabled="!!lock"
                @click="emit('versions', item, $event.currentTarget as HTMLElement)"
              >
                查看版本
              </Button>
              <Button
                variant="ghost"
                size="sm"
                class="text-[var(--status-danger-fg)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger-fg)]"
                :disabled="!!lock || !catalog.canManageTemplate(item)"
                :title="deleteTitle(item)"
                @click="emit('delete', item, $event.currentTarget as HTMLElement)"
              >
                删除
              </Button>
            </div>
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
    <div
      v-else-if="layout === 'cards' && catalog.items.length"
      class="catalog-cards grid grid-cols-1 gap-5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6"
    >
      <Card
        v-for="item in catalog.items"
        :key="item.id"
        class="resource-card group flex flex-col overflow-hidden rounded-xl border border-border bg-card transition-colors duration-[180ms] ease-[var(--ease-apple)] hover:border-[#C6C6CC]"
      >
        <button
          type="button"
          class="block w-full text-left focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-ring disabled:cursor-not-allowed cursor-pointer"
          :disabled="!!lock"
          :aria-label="`预览${item.name}`"
          @click="emit('preview', item, $event.currentTarget as HTMLElement)"
        >
          <TemplateCover
            :template="item"
            :workspace-id="catalog.workspaceId"
            :can-read="catalog.canRead"
          />
        </button>
        <div class="resource-card-body flex flex-1 flex-col p-4">
          <h3 class="min-w-0 m-0">
            <button
              type="button"
              class="block w-full truncate text-left text-[15px] font-semibold tracking-[-0.01em] leading-snug text-foreground hover:text-primary disabled:text-muted-foreground disabled:cursor-not-allowed cursor-pointer transition-colors"
              :title="item.name"
              :disabled="!!lock"
              @click="emit('preview', item, $event.currentTarget as HTMLElement)"
            >
              {{ item.name }}
            </button>
          </h3>
          <div class="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Badge :tone="templateStatusTones[item.status]">
              {{ templateStatusLabels[item.status] }}
            </Badge>
            <span>{{ visibilityLabel(item) }}</span>
          </div>
          <p
            v-if="catalogLabels(item)"
            class="mt-1.5 truncate text-xs text-muted-foreground"
            :title="catalogLabels(item)"
          >
            {{ catalogLabels(item) }}
          </p>
          <div class="mt-auto flex flex-wrap items-center gap-1.5 pt-3">
            <Button
              variant="secondary"
              size="sm"
              :disabled="!!lock"
              @click="emit('preview', item, $event.currentTarget as HTMLElement)"
            >
              在线预览
            </Button>
            <Button
              variant="outline"
              size="sm"
              :disabled="!!lock"
              @click="emit('versions', item, $event.currentTarget as HTMLElement)"
            >
              查看版本
            </Button>
            <Button
              variant="ghost"
              size="sm"
              class="ml-auto text-[var(--status-danger-fg)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger-fg)]"
              :disabled="!!lock || !catalog.canManageTemplate(item)"
              :title="deleteTitle(item)"
              @click="emit('delete', item, $event.currentTarget as HTMLElement)"
            >
              删除
            </Button>
          </div>
        </div>
      </Card>
    </div>
    <EmptyState v-if="!catalog.items.length" :title="emptyText" role="status" />
    <CursorPager
      id="template-page-size"
      :page="catalog.page"
      :count="catalog.items.length"
      :total="catalog.total"
      :size="catalog.limit"
      :has-next="catalog.hasNext"
      :disabled="catalog.busy"
      @size="catalog.resize"
      @previous="catalog.previousPage"
      @next="catalog.nextPage"
    />
  </div>
</template>
<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import type { Template } from '@aippt/protocol/types'
import Accordion from '@/components/ui/Accordion.vue'
import AccordionItem from '@/components/ui/AccordionItem.vue'
import Alert from '@/components/ui/Alert.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import Input from '@/components/ui/Input.vue'
import Select from '@/components/ui/Select.vue'
import Table from '@/components/ui/Table.vue'
import TableBody from '@/components/ui/TableBody.vue'
import TableCell from '@/components/ui/TableCell.vue'
import TableHead from '@/components/ui/TableHead.vue'
import TableHeader from '@/components/ui/TableHeader.vue'
import TableRow from '@/components/ui/TableRow.vue'
import ToggleGroup from '@/components/ui/ToggleGroup.vue'
import { useSession } from '../identity/session'
import CursorPager from '../ui/CursorPager.vue'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import { templateStatusLabels, templateStatusTones } from './template-labels'
import TemplateCover from './TemplateCover.vue'
import { emptyTemplateFilters, type TemplateCatalogModel } from './use-template-catalog'

/**
 * 模板库的列表视图：选择范围、查询与筛选、卡片或表格、翻页。
 * 范围与列表状态由模板页持有；这里只保存还没有应用的输入和显示方式。
 */
const props = defineProps<{
  catalog: TemplateCatalogModel
  /** 版本区还有未保存或未结束的内容时的说明；此时不能打开别的模板，也不能换范围。 */
  lock: string
  /** 正在导入模板：期间不换范围。 */
  importing: boolean
}>()
const emit = defineEmits<{
  preview: [template: Template, trigger: HTMLElement]
  versions: [template: Template, trigger: HTMLElement]
  delete: [template: Template, trigger: HTMLElement]
}>()
const session = useSession()

const scopeSelect = ref<{ focus: () => void }>(),
  scopeId = useId(),
  purposeId = useId(),
  aspectRatioId = useId(),
  styleId = useId(),
  ownerQueryId = useId(),
  statusId = useId(),
  versionNumberId = useId(),
  layout = ref<'cards' | 'list'>('cards'),
  filtersExpanded = ref(false),
  queryDraft = ref(''),
  filtersDraft = ref(emptyTemplateFilters())
const layoutOptions = computed(() => [
  { value: 'cards', label: '卡片', disabled: !!props.lock },
  { value: 'list', label: '列表', disabled: !!props.lock },
])
const scopeOptions = computed(() => [
  { label: '我的模板', value: 'personal' },
  ...session.workspaces.map((team) => ({ label: team.name, value: team.id })),
])
const aspectRatioOptions = [
  { label: '全部比例', value: '' },
  { label: '16:9 宽屏', value: '16:9' },
  { label: '4:3 标准', value: '4:3' },
]
const statusFilterOptions = [
  { label: '全部状态', value: '' },
  ...Object.entries(templateStatusLabels).map(([value, label]) => ({ label, value })),
]
// 生效的条件每次变化（应用、清除、换范围）后，输入框都以它为准。
watch(
  () => props.catalog.criteria,
  (criteria) => {
    queryDraft.value = criteria.query
    filtersDraft.value = { ...criteria.filters }
  }
)
const hasFilters = computed(() => Object.values(props.catalog.criteria.filters).some(Boolean))
const hasDraftFilters = computed(() => Object.values(filtersDraft.value).some(Boolean))
function search() {
  props.catalog.apply({ query: queryDraft.value, filters: filtersDraft.value })
}
function clearSearch() {
  if (props.catalog.busy) return
  queryDraft.value = ''
  filtersDraft.value = emptyTemplateFilters()
  search()
}
const emptyText = computed(() => {
  const { catalog } = props
  if (catalog.busy) return '正在读取模板…'
  if (catalog.scopeFailed) return '团队权限没有读取成功，请点击“刷新列表”重试。'
  if (!catalog.canRead) return '当前范围没有读取模板的权限。'
  if (catalog.error) return '模板读取失败，请重试。'
  return catalog.filtered ? '没有匹配的模板，请调整查询。' : '当前暂无可用模板。'
})
const visibilityLabel = (item: Template) => (item.visibility === 'private' ? '个人' : '团队共享')
const catalogLabels = (item: Template) =>
  [item.catalogMetadata?.purpose, item.catalogMetadata?.style].filter(Boolean).join(' · ')
const deleteTitle = (item: Template) => {
  if (props.lock) return props.lock
  if (props.catalog.canManageTemplate(item)) return '删除模板'
  return '只有模板创建者或团队管理员且具备模板管理权限才可删除'
}

defineExpose({
  /** 模板离开当前范围后，把焦点交还范围选择。 */
  focusScope: () => scopeSelect.value?.focus(),
})
</script>
