<template>
  <Table
    :data="data"
    class="resource-table"
    :class="{ 'hide-empty': hideEmpty }"
    :row-class-name="rowClass"
  >
    <slot />
    <template #empty><slot name="empty">暂无数据</slot></template>
    <template v-if="$slots.append" #append><slot name="append" /></template>
  </Table>
</template>
<script setup lang="ts" generic="Row extends Record<string, unknown>">
import { ElTable } from 'element-plus'
// 列定义仍使用Element Plus的类型化列；行事件、选择和排序通过根组件属性原样传递。
const props = defineProps<{
  data: Row[]
  /** 标出正在查看或编辑的那一行。 */
  selected?: (row: Row) => boolean
  /** 页面自己呈现空状态时，不显示表格内的“暂无数据”。 */
  hideEmpty?: boolean
}>()
const Table = ElTable<Row>
const rowClass = ({ row }: { row: Row }) => (props.selected?.(row) ? 'is-selected' : '')
</script>
<style scoped>
.resource-table {
  --el-table-header-bg-color: #f8f9fb;
  --el-table-header-text-color: #536173;
  --el-table-row-hover-bg-color: #f4f7fb;
  --el-table-border-color: #e7ebf0;
  width: 100%;
  font-size: 15px;
  border-radius: 8px;
}
.resource-table :deep(.cell) {
  padding: 0 16px;
  line-height: 1.7;
  overflow-wrap: anywhere;
}
.resource-table :deep(.cell:has(> .el-button + .el-button)) {
  /* 相邻操作统一留出点击间距并允许换行；显式操作组继续使用其自身布局。 */
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.resource-table :deep(th.el-table__cell) {
  padding: 12px 0;
  font-weight: 500;
}
.resource-table :deep(td.el-table__cell) {
  padding: 16px 0;
  vertical-align: middle;
}
/* 选中行与组件库的“当前行”同色；悬停时仍让位给悬停色。 */
.resource-table :deep(tr.is-selected > td.el-table__cell) {
  background-color: var(--el-table-current-row-bg-color);
}
.resource-table :deep(small) {
  display: block;
  color: var(--ui-muted);
  font-size: 13px;
  line-height: 1.7;
}
.resource-table.hide-empty :deep(.el-table__empty-block) {
  display: none;
}
</style>
