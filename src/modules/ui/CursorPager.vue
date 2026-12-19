<template>
  <footer
    v-if="count > 0 || page > 1 || hasNext || (total ?? 0) > 0"
    class="cursor-pager flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5 border-t border-border pt-3.5 text-supporting text-muted-foreground"
  >
    <div class="cursor-pager-summary flex items-center gap-2 tabular-nums">
      <span
        v-if="selectedCount !== undefined && selectedCount > 0"
        class="font-medium text-foreground"
      >
        {{ isEn ? `${selectedCount} selected ·` : `已选 ${selectedCount} 项 ·` }}
      </span>
      <span>
        {{
          total !== null && total !== undefined
            ? translate('pager.total', { total })
            : translate('pager.count', { count })
        }}
      </span>
    </div>

    <div class="cursor-pager-actions flex flex-wrap items-center gap-3 whitespace-nowrap">
      <div class="flex items-center gap-2">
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
          class="w-[92px]"
          @update:model-value="changeSize"
        />
      </div>

      <span class="min-w-[72px] text-center font-medium text-foreground tabular-nums">
        <template v-if="totalPages !== null">
          {{ isEn ? `Page ${page} of ${totalPages}` : `第 ${page} / ${totalPages} 页` }}
        </template>
        <template v-else>
          {{ translate('pager.page', { page }) }}
        </template>
      </span>

      <div class="flex items-center gap-1">
        <Button
          v-if="hasFirstListener"
          variant="outline"
          size="icon-sm"
          :aria-label="isEn ? 'First page' : '第一页'"
          :title="isEn ? 'First page' : '第一页'"
          :disabled="disabled || page <= 1"
          @click="emit('first')"
        >
          <ChevronsLeft class="size-3.5" aria-hidden="true" />
        </Button>
        <Button
          ref="previousButton"
          variant="outline"
          size="sm"
          class="h-8 px-2.5"
          :aria-label="translate('pager.previous')"
          :disabled="disabled || page <= 1"
          @click="move('previous')"
        >
          <ChevronLeft class="size-3.5" aria-hidden="true" />
          <span>{{ translate('pager.previous') }}</span>
        </Button>
        <Button
          ref="nextButton"
          variant="outline"
          size="sm"
          class="h-8 px-2.5"
          :aria-label="translate('pager.next')"
          :disabled="disabled || !hasNext"
          @click="move('next')"
        >
          <span>{{ translate('pager.next') }}</span>
          <ChevronRight class="size-3.5" aria-hidden="true" />
        </Button>
      </div>
    </div>
  </footer>
</template>
<script setup lang="ts">
import { computed, getCurrentInstance, nextTick, ref, watch } from 'vue'
import { useLocale } from '../i18n'
import { ChevronLeft, ChevronRight, ChevronsLeft } from '@lucide/vue'
import Button from '@/components/ui/Button.vue'
import Select from '@/components/ui/Select.vue'

const props = defineProps<{
  id: string
  page: number
  count: number
  total?: number | null
  selectedCount?: number
  size: number
  hasNext: boolean
  disabled?: boolean
}>()

const emit = defineEmits<{
  first: []
  previous: []
  next: []
  size: [value: number]
  'update:size': [value: number]
}>()

const { locale, translate } = useLocale()
const isEn = computed(() => locale.value === 'en-US')
const instance = getCurrentInstance()
const hasFirstListener = computed(() => Boolean(instance?.vnode.props?.onFirst))

const totalPages = computed(() => {
  if (props.total === null || props.total === undefined) return null
  return Math.max(1, Math.ceil(props.total / Math.max(1, props.size)))
})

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
