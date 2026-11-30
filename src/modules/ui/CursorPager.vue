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
      <ElButton ref="previousButton" :disabled="disabled || page <= 1" @click="move('previous')"
        ><AppIcon name="back" />上一页</ElButton
      >
      <ElButton ref="nextButton" :disabled="disabled || !hasNext" @click="move('next')"
        >下一页<AppIcon name="arrow"
      /></ElButton>
    </div>
  </footer>
</template>
<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { ElButton, ElOption, ElSelect } from 'element-plus'
import AppIcon from './AppIcon.vue'
const pagerRoot = ref<HTMLElement>()
// 原生 dialog 位于浏览器顶层，弹层需挂载到其中；独立页面仍挂载到 body 以免被卡片裁切。
const popupContainer = computed(() => pagerRoot.value?.closest('dialog') ?? undefined)
const props = defineProps<{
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
type Direction = 'previous' | 'next'
const previousButton = ref<InstanceType<typeof ElButton>>(),
  nextButton = ref<InstanceType<typeof ElButton>>()
/** 正在读取的那次翻页；读取期间按钮被禁用，焦点会掉回页面，读完要还回来。 */
let moving: Direction | null = null
async function move(direction: Direction) {
  if (direction === 'next') emit('next')
  else emit('previous')
  await nextTick()
  moving = props.disabled ? direction : null
}
watch(
  () => props.disabled,
  async (disabled) => {
    const direction = moving
    if (disabled || !direction) return
    moving = null
    await nextTick()
    // 焦点已被别处接走（例如读取失败的提示）时不抢。
    if (document.activeElement && document.activeElement !== document.body) return
    const buttons = { previous: previousButton.value?.ref, next: nextButton.value?.ref }
    // 翻到头时原按钮已禁用，交给另一个方向。
    const target = buttons[direction]?.disabled
      ? buttons[direction === 'next' ? 'previous' : 'next']
      : buttons[direction]
    target?.focus()
  }
)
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
