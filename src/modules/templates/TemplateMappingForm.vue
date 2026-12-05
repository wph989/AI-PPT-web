<template>
  <form class="min-w-0 space-y-4" @submit.prevent="emit('save')">
    <div class="mt-4 space-y-2">
      <FormField
        :id="layoutSelectId"
        :label="translate('templates.detail.currentLayout')"
        class="min-w-0"
      >
        <Select
          :id="layoutSelectId"
          v-model="layoutIndex"
          :options="layoutOptions"
          :disabled="!mapping.layouts.length"
          class="w-full"
        />
      </FormField>
      <p class="text-xs text-muted-foreground">
        {{ translate('templates.detail.layoutCount', { count: mapping.layouts.length }) }}
      </p>
    </div>
    <p v-if="readonly" class="text-sm text-muted-foreground">
      {{ translate('templates.detail.readonlyLayout') }}
    </p>
    <Alert v-if="dirty" tone="warning">{{ translate('templates.detail.layoutDirty') }}</Alert>
    <Alert v-if="conflict" tone="error">
      {{ translate('templates.detail.layoutConflict') }}
    </Alert>
    <fieldset
      :disabled="formDisabled"
      class="space-y-4 rounded-xl border border-border bg-card p-5"
    >
      <legend class="px-1 text-sm font-semibold text-foreground">
        {{ translate('templates.detail.layoutCapacity') }}
      </legend>
      <p v-if="!layout" class="text-sm text-muted-foreground">
        {{ translate('templates.detail.noEditableLayouts') }}
      </p>
      <div v-else :key="layout.layoutId" class="space-y-4">
        <Accordion>
          <AccordionItem value="layout" :title="translate('templates.detail.layoutId')">
            <span class="break-all font-mono text-xs text-muted-foreground">{{
              layout.layoutId
            }}</span>
          </AccordionItem>
        </Accordion>
        <div
          v-for="(slot, slotIndex) in layout.slots"
          :key="slot.objectId"
          class="grid grid-cols-1 gap-4 rounded-xl border border-border bg-secondary p-4 sm:grid-cols-2"
        >
          <div class="sm:col-span-2 flex items-center justify-between gap-2">
            <Button
              variant="outline"
              size="sm"
              :class="
                selectedSlot === slot.objectId
                  ? 'border-[var(--status-brand-border)] text-[var(--status-brand-fg)] bg-[var(--status-brand-bg)]'
                  : ''
              "
              :aria-pressed="selectedSlot === slot.objectId"
              @click="selectedSlot = slot.objectId"
            >
              {{ translate('templates.detail.viewSlot', { number: slotIndex + 1 }) }}
            </Button>
          </div>
          <FormField
            :id="slotFieldId(slotIndex, 'semantic')"
            :label="translate('templates.detail.slotUsage', { number: slotIndex + 1 })"
            class="min-w-0"
          >
            <Select
              :id="slotFieldId(slotIndex, 'semantic')"
              v-model="slot.semantic"
              :options="slotSemanticOptions"
              :disabled="formDisabled"
              class="w-full"
            />
          </FormField>
          <FormField
            :id="slotFieldId(slotIndex, 'max')"
            :label="translate('templates.detail.maxCharacters')"
            class="min-w-0"
          >
            <Input
              :id="slotFieldId(slotIndex, 'max')"
              :model-value="slot.maxCharacters ?? ''"
              type="number"
              min="0"
              max="100000"
              required
              :disabled="formDisabled"
              @update:model-value="updateSlotNumber(slot, 'maxCharacters', $event)"
            />
          </FormField>
          <FormField
            :id="slotFieldId(slotIndex, 'min')"
            :label="translate('templates.detail.minFontSize')"
            class="min-w-0"
          >
            <Input
              :id="slotFieldId(slotIndex, 'min')"
              :model-value="slot.minFontSizePt ?? ''"
              type="number"
              min="1"
              max="400"
              step="0.5"
              required
              :disabled="formDisabled"
              @update:model-value="updateSlotNumber(slot, 'minFontSizePt', $event)"
            />
          </FormField>
          <div class="flex items-end pb-1.5">
            <Checkbox v-model="slot.fixed" :disabled="formDisabled">
              {{ translate('templates.detail.fixedContent') }}
            </Checkbox>
          </div>
          <p class="sm:col-span-2 text-xs text-muted-foreground">
            {{ translate('templates.detail.overflowLabel')
            }}{{
              slot.overflowActions
                ?.map((action) => overflowActionLabels[action])
                .join(translate('templates.detail.overflowSeparator')) ||
              translate('templates.detail.notConfigured')
            }}
          </p>
          <Accordion class="sm:col-span-2">
            <AccordionItem value="object" :title="translate('templates.detail.slotId')">
              <span class="break-all font-mono text-xs text-muted-foreground">{{
                slot.objectId
              }}</span>
            </AccordionItem>
          </Accordion>
          <div
            v-if="!readonly"
            class="sm:col-span-2 flex flex-wrap gap-4"
            role="group"
            :aria-label="translate('templates.detail.slotOverflow', { number: slotIndex + 1 })"
          >
            <Checkbox
              v-for="(label, action) in overflowActionLabels"
              :key="action"
              :model-value="slot.overflowActions?.includes(action) ?? false"
              :disabled="formDisabled"
              @update:model-value="setOverflow(slot, action, $event)"
            >
              {{ label }}
            </Checkbox>
          </div>
        </div>
      </div>
    </fieldset>
    <div class="flex flex-wrap items-center gap-2.5">
      <Button
        v-if="!readonly"
        :disabled="!!saveBlocked"
        :title="saveBlocked || undefined"
        type="submit"
      >
        {{ translate('templates.detail.saveLayout') }}
      </Button>
      <Button
        v-if="dirty"
        variant="outline"
        :disabled="!!lock"
        :title="lock || undefined"
        @click="emit('discard')"
      >
        {{ translate('templates.detail.discardLayout') }}
      </Button>
    </div>
  </form>
</template>
<script setup lang="ts">
import FormField from '@/components/ui/FormField.vue'
import { translate } from './messages'

import { computed, useId, watch } from 'vue'
import type { LayoutMapping, TemplateMapping, TemplateSlot } from '@aippt/protocol/types'
import Accordion from '@/components/ui/Accordion.vue'
import AccordionItem from '@/components/ui/AccordionItem.vue'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Checkbox from '@/components/ui/Checkbox.vue'
import Input from '@/components/ui/Input.vue'
import Select from '@/components/ui/Select.vue'
import { overflowActionLabels, slotSemanticLabels, type OverflowAction } from './template-labels'

/**
 * 布局确认表单：逐个布局确认槽位用途、文字容量和溢出策略。
 * 草稿由版本详情持有，这里直接在草稿上修改；改动用途或容量会取消该布局的确认。
 */
const props = defineProps<{
  /** 没有管理权限，或版本当前状态不允许修改。 */
  readonly: boolean
  /** 版本上有正在进行或待核对的操作时的说明；空串表示可以操作。 */
  lock: string
  dirty: boolean
  /** 草稿所依据的修订已被服务端更新。 */
  conflict: boolean
}>()
const emit = defineEmits<{ save: []; discard: [] }>()
const mapping = defineModel<TemplateMapping>({ required: true })
const layoutIndex = defineModel<number>('layoutIndex', { required: true })
/** 在预览画面里高亮的槽位。 */
const selectedSlot = defineModel<string | undefined>('selectedSlot')

const formDisabled = computed(() => Boolean(props.lock || props.readonly || props.conflict))
const layoutSelectId = useId(),
  fieldIdPrefix = useId()
const slotFieldId = (index: number, kind: string) => `${fieldIdPrefix}-${index}-${kind}`
const layoutOptions = computed(() =>
  mapping.value.layouts.map((item, index) => ({
    label: translate('templates.detail.layoutOption', {
      number: index + 1,
      count: item.slots.length,
    }),
    value: index,
  }))
)
const slotSemanticOptions = computed(() =>
  Object.entries(slotSemanticLabels).map(([value, label]) => ({
    label,
    value: value as TemplateSlot['semantic'],
  }))
)
const layout = computed<LayoutMapping | undefined>(() => mapping.value.layouts[layoutIndex.value])
watch(
  () => mapping.value.layouts.length,
  (length) => {
    layoutIndex.value = Math.min(layoutIndex.value, Math.max(0, length - 1))
  }
)
const saveBlocked = computed(() => {
  if (props.lock) return props.lock
  if (props.conflict) return translate('templates.detail.discardConflict')
  if (!mapping.value.layouts.length) return translate('templates.detail.noLayouts')
  return props.dirty ? '' : translate('templates.detail.noChanges')
})
function updateSlotNumber(
  slot: TemplateSlot,
  field: 'maxCharacters' | 'minFontSizePt',
  raw: string
) {
  const parsed = Number(raw)
  slot[field] = (raw === '' || Number.isNaN(parsed) ? '' : parsed) as unknown as number
}
function setOverflow(slot: TemplateSlot, action: OverflowAction, checked: boolean) {
  const selected = new Set(slot.overflowActions)
  if (checked) selected.add(action)
  else selected.delete(action)
  // 未选策略沿用服务端默认处理，不新增协议外的容量规则版本。
  if (selected.size) slot.overflowActions = [...selected]
  else delete slot.overflowActions
}
</script>
