<template>
  <Input
    v-bind="$attrs"
    v-model="query"
    :disabled="disabled"
    :readonly="readonly"
    class="search-field w-[var(--search-width)] max-w-full rounded-lg shadow-[var(--shadow-card)]"
    clearable
    enterkeyhint="search"
    autocorrect="off"
  >
    <template #prefix><Search class="size-[17px]" aria-hidden="true" /></template>
    <template v-if="submitLabel" #action>
      <button
        type="submit"
        :disabled="disabled || readonly"
        class="mr-1 inline-flex min-h-[30px] shrink-0 cursor-pointer items-center rounded-sm bg-[var(--status-brand-bg)] px-3 text-sm font-semibold text-[var(--status-brand-fg)] transition-colors hover:enabled:bg-primary hover:enabled:text-primary-foreground focus-visible:outline-offset-1 disabled:cursor-not-allowed disabled:bg-muted disabled:text-[var(--disabled-text)]"
      >
        {{ submitLabel }}
      </button>
    </template>
  </Input>
</template>
<script setup lang="ts">
import { Search } from '@lucide/vue'
import Input from './Input.vue'

defineOptions({ inheritAttrs: false })
defineProps<{ submitLabel?: string; disabled?: boolean; readonly?: boolean }>()
const query = defineModel<string>({ required: true })
</script>
