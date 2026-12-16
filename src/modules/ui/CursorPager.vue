<template>
  <footer
    v-if="count > 0 || page > 1 || hasNext"
    class="cursor-pager flex flex-wrap items-center justify-end gap-x-6 gap-y-3 border-t border-border pt-4 text-sm text-muted-foreground"
  >
    <span class="cursor-pager-summary tabular-nums">
      {{ translate('pager.page', { page }) }} ·
      {{
        total === null || total === undefined
          ? translate('pager.count', { count })
          : translate('pager.total', { total })
      }}
    </span>
    <div class="cursor-pager-actions flex items-center gap-2.5 whitespace-nowrap">
      <label :for="id" class="text-supporting font-medium text-muted-foreground">{{
        translate('pager.perPage')
      }}</label>
      <Select
        :id="id"
        :model-value="String(size)"
        :disabled="disabled"
        :options="pageSizeOptions"
        :aria-label="translate('pager.pageSize')"
        size="sm"
        class="w-28"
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
        {{ translate('pager.previous') }}
      </Button>
      <Button
        ref="nextButton"
        variant="outline"
        size="sm"
        :disabled="disabled || !hasNext"
        @click="move('next')"
      >
        {{ translate('pager.next') }}
        <ArrowRight class="size-3.5" aria-hidden="true" />
      </Button>
    </div>
  </footer>
</template>
<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { translate } from '../i18n'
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

const pageSizeOptions = computed(() =>
  [10, 20, 50].map((size) => ({
    get label() {
      return translate('pager.size', { size })
    },
    value: String(size),
  }))
)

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
