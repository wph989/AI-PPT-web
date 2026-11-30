<template>
  <SettingPanel
    :setting="setting"
    :heading-id="definition.headingId"
    :title="definition.title"
    :description="definition.description"
    :legend="`${definition.title}数值`"
    :save-label="definition.saveLabel"
  >
    <template v-if="definition.revisionText" #revision="{ data }">
      {{ definition.revisionText(data) }}
    </template>
    <template v-if="definition.notes?.length" #intro>
      <p v-for="note in definition.notes" :key="note" class="muted">{{ note }}</p>
    </template>
    <template #default="{ draft, current, comparing }">
      <component
        :is="group.advanced ? 'details' : 'section'"
        v-for="(group, index) in definition.groups"
        :key="index"
        class="field-group"
        :open="group.advanced && comparing ? true : undefined"
      >
        <summary v-if="group.advanced">{{ group.advanced }}</summary>
        <h3 v-else-if="group.title">{{ group.title }}</h3>
        <p v-if="group.description" class="muted">{{ group.description }}</p>
        <div class="fields">
          <label v-for="field in group.fields" :key="field.key">
            <span
              >{{ field.label }} <small>{{ unit(field) }}</small></span
            >
            <input
              v-model.number="draft[field.key]"
              type="number"
              required
              :min="shown(field.min, field)"
              :max="shown(field.max, field)"
              :step="field.shown ? 'any' : 1"
            />
            <small v-if="current[field.key] !== draft[field.key]">
              当前保存值：{{ current[field.key] }} {{ unit(field) }}
            </small>
          </label>
        </div>
      </component>
    </template>
  </SettingPanel>
</template>
<script setup lang="ts" generic="Data extends { revision: number }">
import SettingPanel from './SettingPanel.vue'
import type { NumericField, NumericSettingDefinition } from './numeric-settings'
import { useVersionedSetting } from './versioned-setting'

/** 数值型设置面板：字段、分组、权限和约束都来自定义对象，读—改—存的状态由 useVersionedSetting 负责。 */
const props = defineProps<{ definition: NumericSettingDefinition<Data> }>()
const { definition } = props
const fields = definition.groups.flatMap((group) => group.fields)
const scale = (field: NumericField) => field.shown?.scale ?? 1
const unit = (field: NumericField) => field.shown?.unit ?? field.unit
// 草稿按界面单位保存，输入框可以直接双向绑定；换算回协议单位只在检查和提交时做。
const shown = (stored: number, field: NumericField) => Number((stored / scale(field)).toFixed(8))
const stored = (draft: Record<string, number>) =>
  Object.fromEntries(
    fields.map((field) => [field.key, Math.round(draft[field.key]! * scale(field))])
  )
const setting = useVersionedSetting<Data, Record<string, number>>({
  path: definition.path,
  schema: definition.schema,
  noun: definition.noun,
  canRead: definition.canRead,
  canManage: definition.canManage,
  values(data) {
    const source = definition.source(data)
    return Object.fromEntries(fields.map((field) => [field.key, shown(source[field.key]!, field)]))
  },
  check(draft) {
    for (const field of fields) {
      // 清空的输入框绑定出来的是空串，不是数值。
      const typed: unknown = draft[field.key]
      const value = typeof typed === 'number' ? typed * scale(field) : Number.NaN
      const rounded = Math.round(value)
      if (
        !Number.isFinite(value) ||
        Math.abs(value - rounded) > 0.000001 ||
        rounded < field.min ||
        rounded > field.max
      )
        return `${field.label}超出允许范围，或不是 1 ${field.unit}的整数倍。`
    }
    return definition.rule?.(stored(draft)) ?? ''
  },
  // 只提交面板上有的字段：其余契约值不由这里改动。
  body: stored,
  savedText: definition.savedText,
})
</script>
<style scoped>
.field-group + .field-group {
  margin-top: 24px;
  padding-top: 20px;
  border-top: 1px solid var(--ui-border);
}
.field-group summary {
  padding-block: 4px;
  font-size: 15px;
  cursor: pointer;
}
.fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px 24px;
  margin-top: 12px;
}
.fields label {
  display: grid;
  gap: 7px;
  align-content: start;
}
.fields small {
  color: var(--ui-muted);
  font-size: 15px;
}
</style>
