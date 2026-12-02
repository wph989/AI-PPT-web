<template>
  <footer
    class="cursor-pager flex flex-wrap items-center justify-between gap-4 pt-5 text-sm text-muted-foreground"
  >
    <span class="cursor-pager-summary tabular-nums">
      第 {{ page }} 页 ·
      {{ total === null || total === undefined ? `本页 ${count} 项` : `共 ${total} 项` }}
    </span>
    <div class="cursor-pager-actions flex items-center gap-2.5 whitespace-nowrap">
      <label :for="id" class="text-xs font-medium text-muted-foreground">每页</label>
      <Select
        :id="id"
        :model-value="String(size)"
        :disabled="disabled"
        :options="pageSizeOptions"
        aria-label="每页条数"
        size="sm"
        class="w-24"
        @update:model-value="changeSize"
      />
      <Button
        ref="previousButton"
        variant="outline"
        size="sm"
        :disabled="disabled || page <= 1"
        @click="move('previous')"
      >
        <ArrowLeft class="size-3.5" aria-hidden="true" />
        上一页
      </Button>
      <Button
        ref="nextButton"
        variant="outline"
        size="sm"
        :disabled="disabled || !hasNext"
        @click="move('next')"
      >
        下一页
        <ArrowRight class="size-3.5" aria-hidden="true" />
      </Button>
    </div>
  </footer>
</template>
<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { ArrowLeft, ArrowRight } from '@lucide/vue'
import Button from '@/components/ui/Button.vue'
import Select from '@/components/ui/Select.vue'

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

const pageSizeOptions = [
  { label: '10 条', value: '10' },
  { label: '20 条', value: '20' },
  { label: '50 条', value: '50' },
]

type Direction = 'previous' | 'next'

const previousButton = ref<InstanceType<typeof Button>>()
const nextButton = ref<InstanceType<typeof Button>>()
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
    if (document.activeElement && document.activeElement !== document.body) return
    const buttons = { previous: previousButton.value?.el, next: nextButton.value?.el }
    const target = buttons[direction]?.disabled
      ? buttons[direction === 'next' ? 'previous' : 'next']
      : buttons[direction]
    target?.focus()
  }
)

function changeSize(value: string) {
  emit('update:size', Number(value))
  emit('size', Number(value))
}
</script>
