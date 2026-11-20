<template>
  <Table :data="data" class="resource-table">
    <slot />
    <template #empty><slot name="empty">暂无数据</slot></template>
    <template v-if="$slots.append" #append><slot name="append" /></template>
  </Table>
</template>
<script setup lang="ts" generic="Row extends Record<string, unknown>">
import { ElTable } from 'element-plus'
// 列定义仍使用Element Plus的类型化列；行事件、选择和排序通过根组件属性原样传递。
defineProps<{ data: Row[] }>()
const Table = ElTable<Row>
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
.resource-table :deep(small) {
  display: block;
  color: var(--ui-muted);
  font-size: 13px;
  line-height: 1.7;
}
.resource-table :deep(.el-table__empty-block:has(.table-empty-placeholder)) {
  display: none;
}
</style>
