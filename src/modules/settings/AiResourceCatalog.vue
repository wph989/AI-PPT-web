<template>
  <section class="space-y-4" :aria-labelledby="headingId" :aria-busy="catalog.busy">
    <header class="flex flex-wrap items-start justify-between gap-4">
      <div class="space-y-1">
        <h2 :id="headingId" class="text-base font-semibold tracking-tight text-foreground">
          {{ noun }}
        </h2>
        <p v-if="description" class="text-[13px] text-muted-foreground">{{ description }}</p>
      </div>
      <Button
        :id="createId"
        size="sm"
        :disabled="!canManage || catalog.busy || catalog.editorOpen"
        :title="createTitle"
        @click="catalog.open(null, $event)"
      >
        {{ translate('＋ 新增') }}{{ noun }}
      </Button>
    </header>

    <form
      class="flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-card p-4 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)]"
      @submit.prevent="catalog.search()"
    >
      <div class="grid min-w-[220px] flex-[1_1_280px] max-w-[420px] gap-1.5">
        <label :for="searchId" class="text-xs font-medium text-muted-foreground">
          {{ searchLabel }}
        </label>
        <Input
          :id="searchId"
          v-model="query"
          size="sm"
          maxlength="200"
          :placeholder="searchPlaceholder"
          :disabled="catalog.busy"
        />
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <Button size="sm" :disabled="catalog.busy || !canRead" type="submit">{{
          translate('查询')
        }}</Button>
        <Button
          variant="outline"
          size="sm"
          :disabled="catalog.busy || !canRead"
          type="button"
          @click="catalog.load()"
        >
          {{ translate('刷新列表') }}
        </Button>
      </div>
    </form>

    <slot name="filters" />

    <Alert v-if="catalog.error" tone="error" class="my-0">{{ catalog.error }}</Alert>

    <Card class="ai-table-panel overflow-hidden">
      <Table
        v-if="catalog.items.length"
        class="design-table rounded-none border-0 [&_table]:table-fixed"
      >
        <slot />
      </Table>
      <EmptyState v-if="!catalog.items.length" :title="emptyText" role="status" />
    </Card>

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
import { translate } from './messages'
import { computed, useId } from 'vue'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import Input from '@/components/ui/Input.vue'
import Table from '@/components/ui/Table.vue'
import CursorPager from '../ui/CursorPager.vue'
import type { ResourceCatalog } from './resource-catalog'

/**
 * 供应商、模型两张列表的共用版面：标题与“新增”、搜索栏、表格、空状态和翻页。
 * 翻页条放在表格卡片外面，和其他列表页一致，不贴着卡片边框。
 * 默认插槽放表格结构（TableHeader / TableBody）；filters 插槽放搜索栏下方的筛选；footer 插槽放表格之后的说明和编辑器。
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
const searchId = useId()

const createTitle = computed(() =>
  !props.canManage
    ? translate('需要{value1}管理权限才能新增{value2}', { value1: props.noun, value2: props.noun })
    : props.catalog.busy
      ? translate('正在读取{value1}，请稍候', { value1: props.noun })
      : props.catalog.editorOpen
        ? translate('请先关闭当前{value1}编辑器', { value1: props.noun })
        : translate('新增{value1}', { value1: props.noun })
)
// 无权限、读取中、失败、筛选无结果、确实为空分别说明。
const emptyText = computed(() =>
  !props.canRead
    ? translate('当前范围没有读取{value1}的权限。', { value1: props.noun })
    : props.catalog.busy
      ? translate('正在读取{value1}…', { value1: props.noun })
      : props.catalog.error
        ? translate('{value1}读取失败，请重试。', { value1: props.noun })
        : props.catalog.filtered
          ? translate('没有匹配的{value1}，请调整查询条件。', { value1: props.noun })
          : props.emptyHint
)
</script>
