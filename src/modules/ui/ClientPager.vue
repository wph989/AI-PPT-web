<template>
  <footer
    v-if="total > 0"
    class="client-pager flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5 border-t border-border pt-3.5 text-supporting text-muted-foreground"
  >
    <div class="flex items-center gap-2 tabular-nums">
      <span
        v-if="selectedCount !== undefined && selectedCount > 0"
        class="font-medium text-foreground"
      >
        {{ isEn ? `${selectedCount} selected ·` : `已选 ${selectedCount} 项 ·` }}
      </span>
      <span>{{ translate('pager.total', { total }) }}</span>
    </div>

    <div class="flex flex-wrap items-center gap-3 whitespace-nowrap">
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
          @update:model-value="onSizeChange"
        />
      </div>

      <span class="min-w-[72px] text-center font-medium text-foreground tabular-nums">
        {{ isEn ? `Page ${page} of ${totalPages}` : `第 ${page} / ${totalPages} 页` }}
      </span>

      <div class="flex items-center gap-1">
        <Button
          variant="outline"
          size="icon-sm"
          :aria-label="isEn ? 'First page' : '第一页'"
          :title="isEn ? 'First page' : '第一页'"
          :disabled="disabled || page <= 1"
          @click="emit('update:page', 1)"
        >
          <ChevronsLeft class="size-3.5" aria-hidden="true" />
        </Button>
        <Button
          variant="outline"
          size="sm"
          class="h-8 px-2.5"
          :aria-label="translate('pager.previous')"
          :disabled="disabled || page <= 1"
          @click="emit('update:page', Math.max(1, page - 1))"
        >
          <ChevronLeft class="size-3.5" aria-hidden="true" />
          <span>{{ translate('pager.previous') }}</span>
        </Button>
        <Button
          variant="outline"
          size="sm"
          class="h-8 px-2.5"
          :aria-label="translate('pager.next')"
          :disabled="disabled || page >= totalPages"
          @click="emit('update:page', Math.min(totalPages, page + 1))"
        >
          <span>{{ translate('pager.next') }}</span>
          <ChevronRight class="size-3.5" aria-hidden="true" />
        </Button>
        <Button
          variant="outline"
          size="icon-sm"
          :aria-label="isEn ? 'Last page' : '最后一页'"
          :title="isEn ? 'Last page' : '最后一页'"
          :disabled="disabled || page >= totalPages"
          @click="emit('update:page', totalPages)"
        >
          <ChevronsRight class="size-3.5" aria-hidden="true" />
        </Button>
      </div>
    </div>
  </footer>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from '@lucide/vue'
import Button from '@/components/ui/Button.vue'
import Select from '@/components/ui/Select.vue'
import { useLocale } from '../i18n'

const props = withDefaults(
  defineProps<{
    id: string
    page: number
    size: number
    total: number
    selectedCount?: number
    pageSizes?: number[]
    disabled?: boolean
  }>(),
  {
    pageSizes: () => [10, 20, 50],
    disabled: false,
  }
)

const emit = defineEmits<{
  'update:page': [value: number]
  'update:size': [value: number]
}>()

const { locale, translate } = useLocale()
const isEn = computed(() => locale.value === 'en-US')

const totalPages = computed(() => Math.max(1, Math.ceil(props.total / Math.max(1, props.size))))

const pageSizeOptions = computed(() =>
  props.pageSizes.map((size) => ({
    label: translate('pager.size', { size }),
    value: String(size),
  }))
)

function onSizeChange(next: string) {
  emit('update:size', Number(next))
  emit('update:page', 1)
}
</script>
