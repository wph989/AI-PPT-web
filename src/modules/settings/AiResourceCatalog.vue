<template>
  <section class="ai-catalog" :aria-labelledby="headingId" :aria-busy="catalog.busy">
    <header class="design-heading">
      <div>
        <h2 :id="headingId">{{ noun }}</h2>
        <p v-if="description" class="muted">{{ description }}</p>
      </div>
      <ElButton
        :id="createId"
        type="primary"
        :disabled="!canManage || catalog.busy || catalog.editorOpen"
        :title="createTitle"
        @click="catalog.open(null, $event)"
      >
        ＋ 新增{{ noun }}
      </ElButton>
    </header>
    <form class="resource-toolbar" @submit.prevent="catalog.search()">
      <label class="search-field"
        >{{ searchLabel
        }}<input
          v-model="query"
          maxlength="200"
          :placeholder="searchPlaceholder"
          :disabled="catalog.busy"
      /></label>
      <ElButton :disabled="catalog.busy || !canRead" native-type="submit">查询</ElButton>
      <ElButton :disabled="catalog.busy || !canRead" native-type="button" @click="catalog.load()">
        刷新列表
      </ElButton>
    </form>
    <slot name="filters" />
    <p v-if="catalog.error" class="error" role="alert">{{ catalog.error }}</p>
    <SurfaceCard as="div" variant="resource" class="ai-table-panel">
      <ResourceTable class="design-table" :data="catalog.items" hide-empty :selected="editing">
        <slot />
      </ResourceTable>
      <div v-if="!catalog.items.length" class="design-empty" role="status">{{ emptyText }}</div>
    </SurfaceCard>
    <CursorPager
      :id="pagerId"
      :page="catalog.pageIndex + 1"
      :count="catalog.items.length"
      :size="catalog.limit"
      :has-next="!!catalog.nextCursor"
      :disabled="catalog.busy"
      @size="catalog.resize"
      @previous="catalog.previous()"
      @next="catalog.next()"
    />
    <slot name="footer" />
  </section>
</template>
<script
  setup
  lang="ts"
  generic="Item extends { id: string } & Record<string, unknown>, Mode extends string"
>
import { computed } from 'vue'
import { ElButton } from 'element-plus'
import CursorPager from '../ui/CursorPager.vue'
import ResourceTable from '../ui/ResourceTable.vue'
import SurfaceCard from '../ui/SurfaceCard.vue'
import type { ResourceCatalog } from './resource-catalog'

/**
 * 供应商、模型两张列表的共用版面：标题与“新增”、搜索栏、表格、空状态和翻页。
 * 翻页条放在表格卡片外面，和其他列表页一致，不贴着卡片边框。
 * 默认插槽放表格列；filters 插槽放搜索栏下方的筛选；footer 插槽放表格之后的说明和编辑器。
 */
const props = defineProps<{
  catalog: ResourceCatalog<Item, Mode>
  /** 资源的称呼，也是标题：供应商、模型。 */
  noun: string
  headingId: string
  description?: string
  createId: string
  searchLabel: string
  searchPlaceholder: string
  /** 没有任何条目、也没有筛选条件时的引导。 */
  emptyHint: string
  pagerId: string
  canRead: boolean
  canManage: boolean
}>()
/** 搜索框里的输入；提交后才成为查询条件。 */
const query = defineModel<string>('query', { required: true })

const editing = (row: Item) => props.catalog.editorOpen && props.catalog.editingId === row.id
const createTitle = computed(() =>
  !props.canManage
    ? `需要${props.noun}管理权限才能新增${props.noun}`
    : props.catalog.busy
      ? `正在读取${props.noun}，请稍候`
      : props.catalog.editorOpen
        ? `请先关闭当前${props.noun}编辑器`
        : `新增${props.noun}`
)
// 无权限、读取中、失败、筛选无结果、确实为空分别说明。
const emptyText = computed(() =>
  !props.canRead
    ? `当前范围没有读取${props.noun}的权限。`
    : props.catalog.busy
      ? `正在读取${props.noun}…`
      : props.catalog.error
        ? `${props.noun}读取失败，请重试。`
        : props.catalog.filtered
          ? `没有匹配的${props.noun}，请调整查询条件。`
          : props.emptyHint
)
</script>
