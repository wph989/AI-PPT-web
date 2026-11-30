<template>
  <div class="template-browser">
    <details class="template-introduction">
      <summary>模板与布局使用说明</summary>
      <p>模板管理配色与品牌，布局承载封面、观点、数据和行动计划。</p>
    </details>
    <div class="template-browse-heading">
      <label class="template-scope-field"
        >模板范围<select
          ref="scopeSelect"
          :value="catalog.scope"
          :disabled="!!lock || importing"
          :title="lock || undefined"
          @change="catalog.changeScope(($event.target as HTMLSelectElement).value)"
        >
          <option value="personal">我的模板</option>
          <option v-for="team in session.workspaces" :key="team.id" :value="team.id">
            {{ team.name }}
          </option>
        </select>
      </label>
      <form class="resource-toolbar template-search" @submit.prevent="search">
        <label class="search-field"
          ><span class="sr-only">搜索模板</span
          ><input
            v-model="queryDraft"
            maxlength="200"
            placeholder="搜索模板名称"
            :disabled="catalog.busy"
        /></label>
        <ElButton :disabled="catalog.busy || !catalog.canRead" native-type="submit">查询</ElButton>
        <ElButton
          v-if="catalog.criteria.query || queryDraft || hasFilters || hasDraftFilters"
          native-type="button"
          :disabled="catalog.busy"
          @click="clearSearch"
        >
          清除
        </ElButton>
        <ElButton
          native-type="button"
          :aria-expanded="filtersExpanded"
          aria-controls="template-catalog-filters"
          @click="filtersExpanded = !filtersExpanded"
        >
          筛选{{ hasFilters ? ' · 已应用' : '' }}
        </ElButton>
        <ElButton native-type="button" :disabled="catalog.busy" @click="catalog.refresh"
          >刷新列表</ElButton
        >
      </form>
    </div>
    <form
      v-show="filtersExpanded"
      id="template-catalog-filters"
      class="template-catalog-filters"
      @submit.prevent="search"
    >
      <div class="template-filter-fields">
        <label
          >用途<input
            v-model="filtersDraft.purpose"
            maxlength="200"
            placeholder="用途关键词"
            :disabled="catalog.busy"
        /></label>
        <label
          >页面比例<select v-model="filtersDraft.aspectRatio" :disabled="catalog.busy">
            <option value="">全部比例</option>
            <option value="16:9">16:9 宽屏</option>
            <option value="4:3">4:3 标准</option>
          </select></label
        >
        <label
          >风格<input
            v-model="filtersDraft.style"
            maxlength="200"
            placeholder="风格关键词"
            :disabled="catalog.busy"
        /></label>
        <label
          >所有者<input
            v-model="filtersDraft.ownerQuery"
            maxlength="200"
            placeholder="所有者名称"
            :disabled="catalog.busy"
        /></label>
        <label
          >状态<select v-model="filtersDraft.status" :disabled="catalog.busy">
            <option value="">全部状态</option>
            <option v-for="(label, status) in templateStatusLabels" :key="status" :value="status">
              {{ label }}
            </option>
          </select></label
        >
        <label
          >目录版本号<input
            v-model="filtersDraft.versionNumber"
            type="number"
            min="1"
            max="100000"
            step="1"
            placeholder="全部版本号"
            :disabled="catalog.busy"
        /></label>
      </div>
      <div class="template-filter-actions">
        <p class="muted">比例与版本号按当前发布版筛选；没有发布版时使用最新版本。</p>
        <ElButton native-type="submit" type="primary" :disabled="catalog.busy || !catalog.canRead"
          >应用筛选</ElButton
        >
      </div>
    </form>
    <div class="template-scope-note">
      <p class="muted">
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
    <p v-if="catalog.error" class="error" role="alert">{{ catalog.error }}</p>
    <p v-if="catalog.notice" role="status">{{ catalog.notice }}</p>
    <div class="template-results-heading">
      <p>
        {{
          catalog.total === null
            ? `本页 ${catalog.items.length} 套模板 · 总数待统计`
            : `找到 ${catalog.total} 套模板`
        }}
      </p>
      <CollectionViewToggle v-model="layout" label="显示方式" :disabled="!!lock" />
    </div>
    <ResourceTable v-if="layout === 'list'" class="design-table" :data="catalog.items" hide-empty>
      <TemplateColumn min-width="200">
        <template #header>模板</template>
        <template #default="{ row: item }">
          <ElButton
            class="template-name"
            link
            native-type="button"
            :title="item.name"
            :disabled="!!lock"
            @click="emit('preview', item, $event.currentTarget as HTMLElement)"
          >
            {{ item.name }}
          </ElButton>
        </template>
      </TemplateColumn>
      <TemplateColumn min-width="160">
        <template #header>状态</template>
        <template #default="{ row: item }">{{ templateStatusLabels[item.status] }}</template>
      </TemplateColumn>
      <TemplateColumn min-width="160">
        <template #header>范围</template>
        <template #default="{ row: item }">{{ visibilityLabel(item) }}</template>
      </TemplateColumn>
      <TemplateColumn min-width="200">
        <template #header>用途与风格</template>
        <template #default="{ row: item }">
          <span :title="catalogLabels(item)">{{ catalogLabels(item) || '未填写' }}</span>
        </template>
      </TemplateColumn>
      <TemplateColumn min-width="240">
        <template #header>操作</template>
        <template #default="{ row: item }">
          <ElButton
            native-type="button"
            :disabled="!!lock"
            @click="emit('preview', item, $event.currentTarget as HTMLElement)"
          >
            在线预览
          </ElButton>
          <ElButton
            native-type="button"
            :disabled="!!lock"
            @click="emit('versions', item, $event.currentTarget as HTMLElement)"
          >
            查看版本
          </ElButton>
        </template>
      </TemplateColumn>
    </ResourceTable>
    <ResourceGrid v-else class="catalog-cards">
      <ResourceCard v-for="item in catalog.items" :key="item.id">
        <template #cover>
          <ElButton
            class="template-cover-trigger"
            text
            native-type="button"
            :disabled="!!lock"
            :aria-label="`预览${item.name}`"
            @click="emit('preview', item, $event.currentTarget as HTMLElement)"
          >
            <TemplateCover
              :template="item"
              :workspace-id="catalog.workspaceId"
              :can-read="catalog.canRead"
            />
          </ElButton>
        </template>
        <div class="template-card-body">
          <h3>
            <ElButton
              class="template-name"
              link
              native-type="button"
              :title="item.name"
              :disabled="!!lock"
              @click="emit('preview', item, $event.currentTarget as HTMLElement)"
            >
              {{ item.name }}
            </ElButton>
          </h3>
          <p>{{ templateStatusLabels[item.status] }} · {{ visibilityLabel(item) }}</p>
          <p
            v-if="catalogLabels(item)"
            class="template-catalog-labels"
            :title="catalogLabels(item)"
          >
            {{ catalogLabels(item) }}
          </p>
          <div class="template-card-actions">
            <ElButton
              native-type="button"
              type="primary"
              :disabled="!!lock"
              @click="emit('preview', item, $event.currentTarget as HTMLElement)"
            >
              在线预览
            </ElButton>
            <ElButton
              native-type="button"
              :disabled="!!lock"
              @click="emit('versions', item, $event.currentTarget as HTMLElement)"
            >
              查看版本
            </ElButton>
          </div>
        </div>
      </ResourceCard>
    </ResourceGrid>
    <p v-if="!catalog.items.length" class="design-empty" role="status">{{ emptyText }}</p>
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
import { computed, ref, watch } from 'vue'
import { ElButton, ElTableColumn } from 'element-plus'
import type { Template } from '@aippt/protocol/types'
import { useSession } from '../identity/session'
import CollectionViewToggle from '../ui/CollectionViewToggle.vue'
import CursorPager from '../ui/CursorPager.vue'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import ResourceCard from '../ui/ResourceCard.vue'
import ResourceGrid from '../ui/ResourceGrid.vue'
import ResourceTable from '../ui/ResourceTable.vue'
import { templateStatusLabels } from './template-labels'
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
}>()
const session = useSession()
// 列组件独立于表格推导类型，显式绑定协议行类型才能保留单元格的严格检查。
const TemplateColumn = ElTableColumn<Template>

const scopeSelect = ref<HTMLSelectElement>(),
  layout = ref<'cards' | 'list'>('cards'),
  filtersExpanded = ref(false),
  queryDraft = ref(''),
  filtersDraft = ref(emptyTemplateFilters())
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

defineExpose({
  /** 模板离开当前范围后，把焦点交还范围选择。 */
  focusScope: () => scopeSelect.value?.focus(),
})
</script>
<style scoped>
.template-introduction {
  margin: 0 0 16px;
  color: #52647d;
  font-size: 14px;
}
.template-introduction summary {
  width: fit-content;
  cursor: pointer;
}
.template-introduction p {
  margin: 6px 0 0;
  color: #52647d;
  font-size: 15px;
}
.template-browse-heading {
  display: flex;
  align-items: flex-end;
  gap: 16px;
  margin-bottom: 18px;
  padding: 16px 0;
}
.template-scope-field {
  display: grid;
  flex: 0 0 220px;
  gap: 7px;
}
.template-browse-heading .template-search {
  flex-wrap: nowrap;
  margin: 0;
  padding: 0;
  border: 0;
}
.template-search .search-field {
  flex: none;
  width: min(300px, 25vw);
}
.template-catalog-filters {
  margin: 16px 0;
  padding: 20px;
  border-radius: 12px;
  background: var(--ui-surface-muted, #f4f6f8);
}
.template-filter-fields {
  display: grid;
  /* 六项条件使用完整行，避免桌面窄屏自动排成五项加孤立的一项。 */
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}
@media (min-width: 1800px) {
  .template-filter-fields {
    grid-template-columns: repeat(6, minmax(0, 1fr));
  }
}
.template-filter-fields label {
  display: grid;
  gap: 6px;
  min-width: 0;
}
.template-filter-fields input,
.template-filter-fields select {
  width: 100%;
  min-width: 0;
}
.template-filter-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  margin-top: 16px;
}
.template-filter-actions p {
  margin: 0;
}
.template-scope-note {
  display: flex;
  align-items: center;
  gap: 16px;
  margin: 0 0 18px;
  font-size: 14px;
}
.template-scope-note p {
  margin: 0;
}
.template-results-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
}
.template-results-heading p {
  margin: 0;
  font-size: 15px;
}
.template-card-body {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: flex-start;
}
.template-card-body h3 {
  width: 100%;
  min-height: 0;
  margin: 0;
  font-size: 16px;
  overflow-wrap: anywhere;
}
.template-card-body p {
  margin: 10px 0 0;
  color: var(--ui-muted);
  font-size: 13px;
}
.template-catalog-labels {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow-wrap: anywhere;
}
.template-card-actions {
  display: flex;
  gap: 12px;
  margin-top: 12px;
}
.template-cover-trigger {
  display: block;
  width: 100%;
  height: auto;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: #f5f7fb;
  text-align: left;
}
.template-cover-trigger :deep(> span) {
  display: block;
  width: 100%;
}
.template-name {
  min-height: 0;
  padding: 0;
  border: 0;
  border-radius: 2px;
  background: transparent;
  color: #203450;
  font-size: inherit;
  font-weight: 600;
  line-height: 1.5;
  text-align: left;
  white-space: normal;
  overflow-wrap: anywhere;
}
.template-name:hover {
  color: #3157d5;
}
.template-card-body .template-name {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}
</style>
