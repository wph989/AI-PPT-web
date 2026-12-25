<template>
  <div
    v-if="visible"
    class="flex flex-wrap items-center justify-between gap-3 pt-2 text-[12px] text-muted-foreground select-none"
  >
    <div class="flex items-center gap-2.5 tabular-nums">
      <span v-if="total !== null && total !== undefined">
        {{ isEn ? `${total} item${total === 1 ? '' : 's'}` : `共 ${total} 项` }}
      </span>
      <span v-if="total !== null && total !== undefined" class="text-border-strong">·</span>
      <span>
        {{
          totalPages
            ? isEn
              ? `Page ${page} of ${totalPages}`
              : `第 ${page} / ${totalPages} 页`
            : isEn
              ? `Page ${page}`
              : `第 ${page} 页`
        }}
      </span>
    </div>

    <div class="flex flex-wrap items-center gap-2">
      <div v-if="showSizePicker" class="flex items-center gap-1.5">
        <label :for="selectId" class="sr-only">
          {{ isEn ? 'Rows per page' : '每页条数' }}
        </label>
        <select
          :id="selectId"
          :value="pageSize"
          :disabled="disabled"
          class="h-7 cursor-pointer rounded-md border border-border bg-card px-2 text-[12px] tabular-nums font-medium text-foreground outline-none transition-colors hover:border-outline-hover-border disabled:opacity-50"
          @change="onSizeChange"
        >
          <option v-for="opt in sizeOptions" :key="opt" :value="opt">
            {{ isEn ? `${opt} / page` : `${opt} 条/页` }}
          </option>
        </select>
      </div>

      <div class="inline-flex items-center gap-1">
        <button
          type="button"
          :disabled="disabled || page <= 1"
          :aria-label="isEn ? 'First page' : '第一页'"
          class="inline-flex size-7 cursor-pointer items-center justify-center rounded-md border border-border bg-card text-foreground transition-colors hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-40"
          @click="goTo(1, 'first')"
        >
          <ChevronsLeft class="size-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          :disabled="disabled || page <= 1"
          :aria-label="isEn ? 'Previous page' : '上一页'"
          class="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-border bg-card px-2 text-[12px] font-medium text-foreground transition-colors hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-40"
          @click="goTo(page - 1, 'prev')"
        >
          <ChevronLeft class="size-3.5" aria-hidden="true" />
          <span>{{ isEn ? 'Prev' : '上一页' }}</span>
        </button>

        <template v-if="numberedPages.length">
          <template v-for="(token, idx) in numberedPages" :key="`${token}-${idx}`">
            <span v-if="token === '...'" class="px-1 text-muted-foreground">…</span>
            <button
              v-else
              type="button"
              :disabled="disabled"
              :aria-current="token === page ? 'page' : undefined"
              :class="[
                'inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-[12px] font-medium tabular-nums transition-colors',
                token === page
                  ? 'bg-primary text-primary-foreground shadow-2xs'
                  : 'border border-transparent text-muted-foreground hover:border-border hover:bg-card hover:text-foreground',
              ]"
              @click="emit('update:page', token)"
            >
              {{ token }}
            </button>
          </template>
        </template>

        <button
          type="button"
          :disabled="disabled || !canNext"
          :aria-label="isEn ? 'Next page' : '下一页'"
          class="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-border bg-card px-2 text-[12px] font-medium text-foreground transition-colors hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-40"
          @click="goTo(page + 1, 'next')"
        >
          <span>{{ isEn ? 'Next' : '下一页' }}</span>
          <ChevronRight class="size-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, useId } from 'vue'
import { ChevronLeft, ChevronRight, ChevronsLeft } from '@lucide/vue'
import { useLocale } from '@/modules/i18n'

const props = withDefaults(
  defineProps<{
    page: number
    pageSize?: number
    total?: number | null
    hasNext?: boolean
    disabled?: boolean
    interactivePageNumbers?: boolean
    showSizePicker?: boolean
    sizes?: number[]
    alwaysShow?: boolean
  }>(),
  {
    pageSize: 10,
    total: null,
    hasNext: undefined,
    disabled: false,
    interactivePageNumbers: false,
    showSizePicker: true,
    sizes: () => [10, 20, 50],
    alwaysShow: false,
  }
)

const emit = defineEmits<{
  'update:page': [page: number]
  'update:pageSize': [size: number]
  first: []
  prev: []
  next: []
}>()

const { locale } = useLocale()
const isEn = computed(() => locale.value === 'en-US')
const selectId = useId()

// 保留各目录实际使用的初始页大小，避免原生下拉框找不到选中值。
const sizeOptions = computed(() =>
  [...new Set([...props.sizes, props.pageSize])].sort((a, b) => a - b)
)

const totalPages = computed(() => {
  if (props.total === null || props.total === undefined) return null
  return Math.max(1, Math.ceil(props.total / Math.max(1, props.pageSize)))
})

const canNext = computed(() => {
  if (props.hasNext !== undefined) return props.hasNext
  if (totalPages.value !== null) return props.page < totalPages.value
  return false
})

const visible = computed(() => {
  if (props.alwaysShow) return true
  if (props.page > 1 || canNext.value) return true
  if (props.total !== null && props.total !== undefined && props.total > 0) return true
  return false
})

const numberedPages = computed<(number | '...')[]>(() => {
  if (!props.interactivePageNumbers || !totalPages.value || totalPages.value <= 1) return []
  const max = totalPages.value
  const cur = props.page
  if (max <= 7) return Array.from({ length: max }, (_, i) => i + 1)
  const pages: (number | '...')[] = [1]
  if (cur > 3) pages.push('...')
  for (let p = Math.max(2, cur - 1); p <= Math.min(max - 1, cur + 1); p += 1) {
    pages.push(p)
  }
  if (cur < max - 2) pages.push('...')
  pages.push(max)
  return pages
})

function goTo(target: number, action: 'first' | 'prev' | 'next') {
  emit('update:page', target)
  if (action === 'first') emit('first')
  else if (action === 'prev') emit('prev')
  else emit('next')
}

function onSizeChange(event: Event) {
  const next = Number((event.target as HTMLSelectElement).value)
  if (Number.isFinite(next) && next > 0) {
    emit('update:pageSize', next)
  }
}
</script>
