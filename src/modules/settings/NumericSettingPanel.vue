<template>
  <SettingPanel
    :setting="setting"
    :heading-id="definition.headingId"
    :title="definition.title"
    :description="definition.description"
    :legend="translate('{value1}数值', { value1: definition.title })"
    :save-label="definition.saveLabel"
  >
    <template v-if="definition.revisionText" #revision="{ data }">
      {{ definition.revisionText(data) }}
    </template>
    <template v-if="definition.notes?.length" #intro>
      <p v-for="note in definition.notes" :key="note" class="text-xs text-muted-foreground">
        {{ note }}
      </p>
    </template>
    <template #default="{ draft, current, comparing, disabled }">
      <div class="space-y-5 [&>*+*]:border-t [&>*+*]:border-border/80">
        <template v-for="(group, index) in definition.groups" :key="index">
          <Accordion
            v-if="group.advanced"
            :model-value="openAdvanced(index, comparing)"
            class="pt-4 first:pt-0"
            @update:model-value="setAdvanced(index, $event)"
          >
            <AccordionItem value="advanced" :title="group.advanced">
              <NumericSettingFields
                :group="group"
                :draft="draft"
                :current="current"
                :disabled="disabled"
                @update-field="(key, value) => (draft[key] = value)"
              />
            </AccordionItem>
          </Accordion>
          <section v-else class="space-y-3 pt-4 first:pt-0">
            <h3 v-if="group.title" class="text-sm font-semibold text-foreground">
              {{ group.title }}
            </h3>
            <NumericSettingFields
              :group="group"
              :draft="draft"
              :current="current"
              :disabled="disabled"
              @update-field="(key, value) => (draft[key] = value)"
            />
          </section>
        </template>
      </div>
    </template>
  </SettingPanel>
</template>
<script setup lang="ts" generic="Data extends { revision: number }">
import { translate } from './messages'

import { reactive } from 'vue'
import Accordion from '@/components/ui/Accordion.vue'
import AccordionItem from '@/components/ui/AccordionItem.vue'
import NumericSettingFields from './NumericSettingFields.vue'
import SettingPanel from './SettingPanel.vue'
import type { NumericField, NumericSettingDefinition } from './numeric-settings'
import { useVersionedSetting } from './versioned-setting'

/** 数值型设置面板：字段、分组、权限和约束都来自定义对象，读—改—存的状态由 useVersionedSetting 负责。 */
const props = defineProps<{ definition: NumericSettingDefinition<Data> }>()
const { definition } = props
const fields = definition.groups.flatMap((group) => group.fields)
const scale = (field: NumericField) => field.shown?.scale ?? 1
const expandedGroups = reactive<Record<number, string[]>>({})
const openAdvanced = (index: number, comparing: boolean) =>
  comparing ? ['advanced'] : (expandedGroups[index] ?? [])
function setAdvanced(index: number, value: string | string[] | undefined) {
  if (!value) expandedGroups[index] = []
  else expandedGroups[index] = Array.isArray(value) ? value : [value]
}
// 草稿按界面单位保存，输入框可以直接双向绑定；换算回协议单位只在检查和提交时做。
const shown = (stored: number, field: NumericField) => Number((stored / scale(field)).toFixed(8))
const stored = (draft: Record<string, number>) =>
  Object.fromEntries(
    fields.map((field) => [field.key, Math.round(draft[field.key]! * scale(field))])
  )
const setting = useVersionedSetting<Data, Record<string, number>>({
  path: definition.path,
  schema: definition.schema,
  get noun() {
    return definition.noun
  },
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
        return translate('{value1}超出允许范围，或不是 1 {value2}的整数倍。', {
          value1: field.label,
          value2: field.unit,
        })
    }
    return definition.rule?.(stored(draft)) ?? ''
  },
  // 只提交面板上有的字段：其余契约值不由这里改动。
  body: stored,
  get savedText() {
    return definition.savedText
  },
})
</script>
