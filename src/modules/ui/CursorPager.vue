<template>
  <footer ref="pagerRoot" class="cursor-pager">
    <span class="cursor-pager-summary"
      >第 {{ page }} 页 ·
      {{ total === null || total === undefined ? `本页 ${count} 项` : `共 ${total} 项` }}</span
    >
    <div class="cursor-pager-actions">
      <label :for="id">每页</label>
      <ElSelect
        :id="id"
        :model-value="size"
        :disabled="disabled"
        :append-to="popupContainer"
        class="page-size"
        @update:model-value="changeSize"
        aria-label="每页条数"
      >
        <ElOption
          v-for="value in [10, 20, 50]"
          :key="value"
          :value="value"
          :label="`${value} 条`"
        />
      </ElSelect>
      <ElButton :disabled="disabled || page <= 1" @click="emit('previous')"
        ><AppIcon name="back" />上一页</ElButton
      >
      <ElButton :disabled="disabled || !hasNext" @click="emit('next')"
        >下一页<AppIcon name="arrow"
      /></ElButton>
    </div>
  </footer>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { ElButton, ElOption, ElSelect } from 'element-plus'
import AppIcon from './AppIcon.vue'
const pagerRoot = ref<HTMLElement>()
// 原生 dialog 位于浏览器顶层，弹层需挂载到其中；独立页面仍挂载到 body 以免被卡片裁切。
const popupContainer = computed(() => pagerRoot.value?.closest('dialog') ?? undefined)
defineProps<{
  id: string
  page: number
  count: number
  total?: number | null
  size: number
  hasNext: boolean
  disabled?: boolean
}>()
// API 的游标只支持相邻翻页，不能把组件库的任意跳页伪装成已支持能力。
const emit = defineEmits<{
  previous: []
  next: []
  size: [value: number]
  'update:size': [value: number]
}>()
function changeSize(value: unknown) {
  emit('update:size', Number(value))
  emit('size', Number(value))
}
</script>
<style scoped>
.cursor-pager {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 18px 0 0;
  color: var(--ui-muted);
  font-size: 14px;
  flex-wrap: wrap;
}
.cursor-pager-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  white-space: nowrap;
}
.page-size {
  width: 96px;
}
</style>
