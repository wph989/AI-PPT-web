<template>
  <div ref="browser" class="template-browser space-y-5">
    <div class="template-browse-heading flex flex-wrap items-center gap-3">
      <Badge v-if="catalog.guest" tone="brand" effect="outline" class="h-8 px-3">
        {{ translate('templates.publicScope') }}
      </Badge>
      <FormField
        v-else
        :id="scopeId"
        :label="translate('templates.scope')"
        class="!flex items-center gap-3 [&>label]:sr-only"
      >
        <Select
          :id="scopeId"
          ref="scopeSelect"
          :model-value="catalog.scope"
          :options="scopeOptions"
          :disabled="!!lock || importing"
          :title="lock || undefined"
          class="w-48 sm:w-52"
          @change="catalog.changeScope($event)"
        />
      </FormField>
      <form class="flex flex-wrap items-center gap-2" @submit.prevent="search">
        <div class="w-56 sm:w-64">
          <Input
            v-model="queryDraft"
            :aria-label="translate('templates.search')"
            maxlength="200"
            :placeholder="translate('templates.searchPlaceholder')"
            :disabled="catalog.busy"
          />
        </div>
        <Button :disabled="catalog.busy || !catalog.canRead" type="submit" variant="secondary">
          {{ translate('templates.searchAction') }}
        </Button>
        <Button
          v-if="catalog.criteria.query || queryDraft || hasFilters || hasDraftFilters"
          variant="outline"
          :disabled="catalog.busy"
          @click="clearSearch"
        >
          {{ translate('templates.clearSearch') }}
        </Button>
        <Button
          ref="filterButton"
          variant="outline"
          :aria-expanded="filtersExpanded"
          aria-controls="template-catalog-filters"
          @click="filtersExpanded = !filtersExpanded"
        >
          {{ translate('templates.filter')
          }}{{ hasFilters ? ` · ${translate('templates.applied')}` : '' }}
        </Button>
        <Button variant="outline" :disabled="catalog.busy" @click="catalog.refresh">
          {{ translate('templates.refresh') }}
        </Button>
      </form>
      <ToggleGroup
        :model-value="layout"
        :items="layoutOptions"
        :label="translate('templates.displayMode')"
        class="ml-auto"
        @update:model-value="changeLayout"
      >
        <template #item="{ item }">
          <AppIcon :name="item.value === 'list' ? 'list' : 'grid'" />
          <span>{{ item.label }}</span>
        </template>
      </ToggleGroup>
    </div>
    <form
      id="template-catalog-filters"
      class="studio-disclosure @container/filters rounded-2xl border border-border bg-card shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)]"
      :data-state="filtersExpanded ? 'open' : 'closed'"
      :aria-hidden="!filtersExpanded || undefined"
      :inert="!filtersExpanded || undefined"
      @submit.prevent="search"
    >
      <div class="space-y-4 p-4">
        <div class="grid grid-cols-1 gap-4 @md/filters:grid-cols-2 @2xl/filters:grid-cols-3">
          <FormField :id="purposeId" :label="translate('templates.purpose')" class="min-w-0">
            <Input
              :id="purposeId"
              v-model="filtersDraft.purpose"
              maxlength="200"
              :placeholder="translate('templates.purposePlaceholder')"
              :disabled="catalog.busy"
            />
          </FormField>
          <FormField
            :id="aspectRatioId"
            :label="translate('templates.aspectRatio')"
            class="min-w-0"
          >
            <Select
              :id="aspectRatioId"
              v-model="filtersDraft.aspectRatio"
              :options="aspectRatioOptions"
              :placeholder="translate('templates.allRatios')"
              :disabled="catalog.busy"
              class="w-full"
            />
          </FormField>
          <FormField :id="styleId" :label="translate('templates.style')" class="min-w-0">
            <Input
              :id="styleId"
              v-model="filtersDraft.style"
              maxlength="200"
              :placeholder="translate('templates.stylePlaceholder')"
              :disabled="catalog.busy"
            />
          </FormField>
        </div>
        <details v-if="!catalog.guest" class="template-advanced-filters group">
          <summary
            class="w-fit cursor-pointer rounded-md text-control text-[var(--text-secondary)]"
          >
            {{ translate('templates.advancedFilters') }}
            <span v-if="advancedFilterCount" class="tabular-nums">
              · {{ advancedFilterCount }}</span
            >
          </summary>
          <div class="mt-3 grid grid-cols-1 gap-4 @md/filters:grid-cols-2 @2xl/filters:grid-cols-3">
            <FormField :id="ownerQueryId" :label="translate('templates.owner')" class="min-w-0">
              <Input
                :id="ownerQueryId"
                v-model="filtersDraft.ownerQuery"
                maxlength="200"
                :placeholder="translate('templates.ownerPlaceholder')"
                :disabled="catalog.busy"
              />
            </FormField>
            <FormField :id="statusId" :label="translate('templates.status')" class="min-w-0">
              <Select
                :id="statusId"
                v-model="filtersDraft.status"
                :options="statusFilterOptions"
                :placeholder="translate('templates.allStatuses')"
                :disabled="catalog.busy"
                class="w-full"
              />
            </FormField>
            <FormField
              :id="versionNumberId"
              :label="translate('templates.versionNumber')"
              class="min-w-0"
            >
              <Input
                :id="versionNumberId"
                v-model="filtersDraft.versionNumber"
                type="number"
                min="1"
                max="100000"
                step="1"
                :placeholder="translate('templates.allVersions')"
                :disabled="catalog.busy"
              />
            </FormField>
          </div>
        </details>
        <div
          class="flex flex-wrap items-center justify-between gap-4 border-t border-border/60 pt-3"
        >
          <p class="text-xs text-muted-foreground">
            {{ translate('templates.filterNote') }}
          </p>
          <Button type="submit" size="sm" :disabled="catalog.busy || !catalog.canRead">
            {{ translate('templates.applyFilters') }}
          </Button>
        </div>
      </div>
    </form>
    <div
      v-if="appliedFilters.length"
      class="flex flex-wrap items-center gap-2"
      :aria-label="translate('templates.appliedFilters')"
    >
      <Button
        v-for="filter in appliedFilters"
        :key="filter.key"
        variant="secondary"
        size="sm"
        :disabled="catalog.busy || !!lock"
        :aria-label="translate('templates.removeFilter', { label: filter.label })"
        @click="removeFilter(filter.key)"
      >
        <span class="max-w-64 truncate">{{ filter.label }}：{{ filter.value }}</span>
        <X class="size-3.5" aria-hidden="true" />
      </Button>
    </div>
    <div class="flex flex-wrap items-center justify-end gap-3 text-xs text-muted-foreground">
      <LoadMoreButton
        v-if="session.workspaceCursor"
        :disabled="session.busy || !!lock || importing"
        @click="session.moreWorkspaces"
      >
        {{ translate('templates.loadTeams') }}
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
            ? translate('templates.pageCount').replace('{count}', String(catalog.items.length))
            : translate('templates.totalCount').replace('{count}', String(catalog.total))
        }}
      </p>
    </div>
    <Table v-if="renderedLayout === 'list' && catalog.items.length">
      <TableHeader>
        <TableRow>
          <TableHead class="min-w-[200px]">{{ translate('templates.template') }}</TableHead>
          <TableHead class="min-w-[120px]">{{ translate('templates.status') }}</TableHead>
          <TableHead class="min-w-[120px]">{{ translate('templates.scopeColumn') }}</TableHead>
          <TableHead class="min-w-[180px]">{{ translate('templates.purposeStyle') }}</TableHead>
          <TableHead class="min-w-[260px]">{{ translate('templates.actions') }}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow v-for="item in catalog.items" :key="item.id" :data-motion-id="item.id">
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
              {{ statusLabels[item.status] }}
            </Badge>
          </TableCell>
          <TableCell class="whitespace-nowrap text-muted-foreground">
            {{ visibilityLabel(item) }}
          </TableCell>
          <TableCell>
            <span class="text-muted-foreground" :title="catalogLabels(item)">
              {{ catalogLabels(item) || translate('templates.notProvided') }}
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
                {{ translate('templates.preview') }}
              </Button>
              <Button
                v-if="!catalog.guest"
                variant="ghost"
                size="sm"
                :disabled="!!lock"
                @click="emit('versions', item, $event.currentTarget as HTMLElement)"
              >
                {{ translate('templates.versions') }}
              </Button>
              <Button
                v-if="!catalog.guest"
                variant="ghost"
                size="sm"
                class="text-[var(--status-danger-fg)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger-fg)]"
                :disabled="!!lock || !catalog.canManageTemplate(item)"
                :title="deleteTitle(item)"
                @click="emit('delete', item, $event.currentTarget as HTMLElement)"
              >
                {{ translate('templates.delete') }}
              </Button>
            </div>
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
    <div
      v-else-if="renderedLayout === 'cards' && catalog.items.length"
      class="catalog-cards grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-x-5 gap-y-0"
    >
      <Card
        v-for="item in catalog.items"
        :key="item.id"
        :data-motion-id="item.id"
        class="resource-card group mb-5 grid [grid-row:span_2] grid-rows-subgrid overflow-hidden rounded-xl border border-border bg-card transition-colors duration-[180ms] ease-[var(--ease-apple)] hover:border-[#C6C6CC]"
      >
        <button
          type="button"
          class="block w-full text-left focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-ring disabled:cursor-not-allowed cursor-pointer"
          :disabled="!!lock"
          :aria-label="`${translate('templates.preview')}: ${item.name}`"
          @click="emit('preview', item, $event.currentTarget as HTMLElement)"
        >
          <TemplateCover
            :template="item"
            :workspace-id="catalog.workspaceId"
            :can-read="catalog.canRead"
            :guest="catalog.guest"
          />
        </button>
        <div class="resource-card-body flex flex-1 flex-col p-4">
          <h3 class="min-w-0 min-h-[2.625rem] m-0">
            <button
              type="button"
              class="block w-full line-clamp-2 text-left text-[15px] font-semibold tracking-[-0.01em] leading-snug text-foreground hover:text-primary disabled:text-muted-foreground disabled:cursor-not-allowed cursor-pointer transition-colors"
              :title="item.name"
              :disabled="!!lock"
              @click="emit('preview', item, $event.currentTarget as HTMLElement)"
            >
              {{ item.name }}
            </button>
          </h3>
          <div class="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Badge :tone="templateStatusTones[item.status]">
              {{ statusLabels[item.status] }}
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
          <div class="mt-auto flex items-center justify-between gap-2 pt-3">
            <template v-if="catalog.guest">
              <Button
                variant="outline"
                size="sm"
                class="w-full"
                :disabled="!!lock"
                @click="emit('preview', item, $event.currentTarget as HTMLElement)"
                >{{ translate('templates.preview') }}</Button
              >
            </template>
            <template v-else>
              <Button
                variant="outline"
                size="sm"
                :disabled="!!lock"
                @click="emit('versions', item, $event.currentTarget as HTMLElement)"
                >{{ translate('templates.versions') }}</Button
              >
              <DropdownMenu
                :label="translate('templates.moreActions', { name: item.name })"
                :items="[
                  {
                    key: 'delete',
                    label: translate('templates.delete'),
                    danger: true,
                    title: deleteTitle(item),
                    disabled: !!lock || !catalog.canManageTemplate(item),
                  },
                ]"
                @select="(_, trigger) => emit('delete', item, trigger)"
              />
            </template>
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
import FormField from '@/components/ui/FormField.vue'
import { computed, nextTick, ref, useId, watch } from 'vue'
import { X } from '@lucide/vue'
import DropdownMenu from '@/components/ui/DropdownMenu.vue'
import type { Template } from '@aippt/protocol/types'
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
import { useLocale } from './messages'
import { useSession } from '../identity/session'
import AppIcon from '../ui/AppIcon.vue'
import CursorPager from '../ui/CursorPager.vue'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import { templateStatusTones } from './template-labels'
import TemplateCover from './TemplateCover.vue'
import {
  emptyTemplateFilters,
  type TemplateCatalogModel,
  type TemplateFilters,
} from './use-template-catalog'
import { useResourceLayout } from '../ui/view-transition'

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
const { translate } = useLocale()

const scopeSelect = ref<{ focus: () => void }>(),
  browser = ref<HTMLElement>(),
  filterButton = ref<InstanceType<typeof Button>>(),
  scopeId = useId(),
  purposeId = useId(),
  aspectRatioId = useId(),
  styleId = useId(),
  ownerQueryId = useId(),
  statusId = useId(),
  versionNumberId = useId(),
  filtersExpanded = ref(false),
  queryDraft = ref(''),
  filtersDraft = ref(emptyTemplateFilters())
const { layout, renderedLayout, changeLayout } = useResourceLayout('cards', browser)
const layoutOptions = computed(() => [
  { value: 'cards', label: translate('templates.cards'), disabled: !!props.lock },
  { value: 'list', label: translate('templates.list'), disabled: !!props.lock },
])
const scopeOptions = computed(() => [
  { label: translate('templates.myTemplates'), value: 'personal' },
  ...session.workspaces.map((team) => ({ label: team.name, value: team.id })),
])
const statusLabels = computed(() => ({
  draft: translate('templates.statusDraft'),
  published: translate('templates.statusPublished'),
  inactive: translate('templates.statusInactive'),
}))
const aspectRatioOptions = computed(() => [
  { label: translate('templates.allRatios'), value: '' },
  { label: translate('templates.wide'), value: '16:9' },
  { label: translate('templates.standard'), value: '4:3' },
])
const statusFilterOptions = computed(() => [
  { label: translate('templates.allStatuses'), value: '' },
  ...Object.entries(statusLabels.value).map(([value, label]) => ({ label, value })),
])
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
const advancedFilterCount = computed(
  () =>
    ['ownerQuery', 'status', 'versionNumber'].filter(
      (key) => props.catalog.criteria.filters[key as keyof TemplateFilters]
    ).length
)
const appliedFilters = computed(() => {
  const labels: Record<keyof TemplateFilters, string> = {
    purpose: translate('templates.purpose'),
    style: translate('templates.style'),
    aspectRatio: translate('templates.aspectRatio'),
    ownerQuery: translate('templates.owner'),
    status: translate('templates.status'),
    versionNumber: translate('templates.versionNumber'),
  }
  return (Object.entries(props.catalog.criteria.filters) as [keyof TemplateFilters, string][])
    .filter(([, value]) => value)
    .map(([key, value]) => ({
      key,
      label: labels[key],
      value:
        key === 'status' ? statusLabels.value[value as keyof typeof statusLabels.value] : value,
    }))
})
async function removeFilter(key: keyof TemplateFilters) {
  props.catalog.apply({
    query: props.catalog.criteria.query,
    filters: { ...props.catalog.criteria.filters, [key]: '' },
  })
  await nextTick()
  filterButton.value?.focus()
}
function search() {
  const fromFilterForm = !!document.activeElement?.closest('#template-catalog-filters')
  const previous = props.catalog.criteria
  props.catalog.apply({ query: queryDraft.value, filters: filtersDraft.value })
  if (props.catalog.criteria === previous) return
  filtersExpanded.value = false
  if (fromFilterForm) void nextTick(() => filterButton.value?.focus())
}
function clearSearch() {
  if (props.catalog.busy) return
  queryDraft.value = ''
  filtersDraft.value = emptyTemplateFilters()
  search()
}
const emptyText = computed(() => {
  const { catalog } = props
  if (catalog.busy) return translate('templates.loading')
  if (catalog.scopeFailed) return translate('templates.permissionCheckFailed')
  if (!catalog.canRead) return translate('templates.readDenied')
  if (catalog.error) return translate('templates.readFailed')
  return catalog.filtered ? translate('templates.noMatch') : translate('templates.empty')
})
const visibilityLabel = (item: Template) =>
  translate(item.visibility === 'private' ? 'templates.personal' : 'templates.teamShared')
const catalogLabels = (item: Template) =>
  [item.catalogMetadata?.purpose, item.catalogMetadata?.style].filter(Boolean).join(' · ')
const deleteTitle = (item: Template) => {
  if (props.lock) return props.lock
  if (props.catalog.canManageTemplate(item)) return translate('templates.detail.delete')
  return translate('templates.deletePermission')
}

defineExpose({
  /** 模板离开当前范围后，把焦点交还范围选择。 */
  focusScope: () => scopeSelect.value?.focus(),
})
</script>
