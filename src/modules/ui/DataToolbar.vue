<template>
  <div class="data-toolbar flex flex-wrap items-center justify-between gap-2.5">
    <div class="flex min-w-0 flex-1 flex-wrap items-center gap-2">
      <div v-if="searchable" class="w-full sm:w-64">
        <Input
          :id="searchId"
          :model-value="modelValue"
          size="sm"
          clearable
          :disabled="disabled"
          :placeholder="placeholder"
          :aria-label="searchLabel || placeholder"
          @update:model-value="onInput"
          @keydown.enter.prevent="emit('search')"
        >
          <template #prefix>
            <Search class="size-3.5 text-muted-foreground" aria-hidden="true" />
          </template>
        </Input>
      </div>
      <slot name="filters" />
    </div>

    <div v-if="$slots.actions" class="flex shrink-0 flex-wrap items-center gap-2">
      <slot name="actions" />
    </div>
  </div>
</template>
<script setup lang="ts">
import { Search } from '@lucide/vue'
import Input from '@/components/ui/Input.vue'

withDefaults(
  defineProps<{
    modelValue?: string
    searchable?: boolean
    searchId?: string
    placeholder?: string
    searchLabel?: string
    disabled?: boolean
  }>(),
  {
    modelValue: '',
    searchable: true,
    disabled: false,
  }
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  search: []
}>()

function onInput(val: string | number) {
  emit('update:modelValue', String(val))
}
</script>
