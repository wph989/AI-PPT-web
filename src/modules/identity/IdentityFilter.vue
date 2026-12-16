<template>
  <div class="workspace-toolbar" role="search">
    <SearchField
      v-model="filter"
      :aria-label="label"
      :aria-describedby="countId"
      :placeholder="placeholder"
    />
    <slot />
    <span
      :id="countId"
      class="whitespace-nowrap text-sm tabular-nums text-muted-foreground"
      aria-live="polite"
      aria-atomic="true"
    >
      {{
        filter.trim() || filtered
          ? translate('identity.matchCount', { count: matches, total })
          : loaded
      }}
    </span>
  </div>
</template>
<script setup lang="ts">
import { useId } from 'vue'
import SearchField from '@/components/ui/SearchField.vue'
import { translate } from './messages'

defineProps<{
  label: string
  placeholder: string
  loaded: string
  total: number
  matches: number
  filtered?: boolean
}>()
const filter = defineModel<string>({ required: true })
const countId = useId()
</script>
