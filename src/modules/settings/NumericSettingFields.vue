<template>
  <div class="space-y-3">
    <p v-if="group.description" class="text-xs text-muted-foreground">{{ group.description }}</p>
    <div class="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
      <div v-for="field in group.fields" :key="field.key" class="min-w-0 space-y-1.5">
        <label :for="fieldId(field.key)" class="block text-sm font-medium text-foreground">
          {{ field.label }}
          <small class="ml-1 font-normal text-muted-foreground">{{ unit(field) }}</small>
        </label>
        <Input
          :id="fieldId(field.key)"
          :model-value="draft[field.key] ?? ''"
          type="number"
          required
          :min="shown(field.min, field)"
          :max="shown(field.max, field)"
          :step="field.shown ? 'any' : 1"
          :disabled="disabled"
          @update:model-value="updateField(field.key, $event)"
        />
        <small
          v-if="current[field.key] !== draft[field.key]"
          class="block text-xs text-muted-foreground"
        >
          当前保存值：{{ current[field.key] }} {{ unit(field) }}
        </small>
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
import { useId } from 'vue'
import Input from '@/components/ui/Input.vue'
import type { NumericField, NumericGroup } from './numeric-settings'

defineProps<{
  group: NumericGroup
  draft: Record<string, number>
  current: Record<string, number>
  disabled: boolean
}>()

const emit = defineEmits<{
  updateField: [key: string, value: number]
}>()

const prefix = useId()
const fieldId = (key: string) => `${prefix}-${key}`
const scale = (field: NumericField) => field.shown?.scale ?? 1
const unit = (field: NumericField) => field.shown?.unit ?? field.unit
const shown = (stored: number, field: NumericField) => Number((stored / scale(field)).toFixed(8))

function updateField(key: string, raw: string) {
  const parsed = Number(raw)
  emit('updateField', key, (raw === '' || Number.isNaN(parsed) ? '' : parsed) as unknown as number)
}
</script>
