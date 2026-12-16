<template>
  <div class="space-y-3">
    <p v-if="group.description" class="text-supporting text-muted-foreground">
      {{ group.description }}
    </p>
    <div class="grid grid-cols-[repeat(auto-fit,minmax(220px,280px))] gap-x-6 gap-y-3">
      <FormField
        v-for="field in group.fields"
        :id="fieldId(field.key)"
        :key="field.key"
        :label="field.label"
        required
        class="row-span-3 grid-rows-subgrid items-start [&>label]:self-end"
        :description="
          current[field.key] !== draft[field.key]
            ? translate('当前保存值：{value1} {value2}', {
                value1: current[field.key],
                value2: unit(field),
              })
            : undefined
        "
      >
        <template #label-suffix>
          <small class="ml-1 text-supporting font-normal text-muted-foreground">{{
            unit(field)
          }}</small>
        </template>
        <template #default="{ describedBy }">
          <Input
            :id="fieldId(field.key)"
            :model-value="draft[field.key] ?? ''"
            type="number"
            required
            :aria-describedby="describedBy"
            :min="shown(field.min, field)"
            :max="shown(field.max, field)"
            :step="field.shown ? 'any' : 1"
            :disabled="disabled"
            @update:model-value="updateField(field.key, $event)"
          />
        </template>
      </FormField>
    </div>
  </div>
</template>
<script setup lang="ts">
import { translate } from './messages'

import { useId } from 'vue'
import FormField from '@/components/ui/FormField.vue'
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
