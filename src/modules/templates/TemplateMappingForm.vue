<template>
  <form class="min-w-0 space-y-4" @submit.prevent="emit('save')">
    <div class="mt-4 space-y-2">
      <div class="space-y-1.5 min-w-0">
        <label :for="layoutSelectId" class="block text-sm font-medium text-foreground"
          >当前布局</label
        >
        <Select
          :id="layoutSelectId"
          v-model="layoutIndex"
          :options="layoutOptions"
          :disabled="!mapping.layouts.length"
          class="w-full"
        />
      </div>
      <p class="text-xs text-muted-foreground">
        共 {{ mapping.layouts.length }} 个布局，修改用途或容量后需重新确认。
      </p>
    </div>
    <p v-if="readonly" class="text-sm text-muted-foreground">
      当前以只读方式查看布局、槽位用途及容量规则。
    </p>
    <Alert v-if="dirty" tone="warning"
      >有未保存的布局修改，请先保存或放弃，再切换版本或范围。</Alert
    >
    <Alert v-if="conflict" tone="error">
      服务端版本已变化。当前修改已保留，请放弃修改后核对最新布局。
    </Alert>
    <fieldset
      :disabled="formDisabled"
      class="space-y-4 rounded-xl border border-border bg-card p-5"
    >
      <legend class="px-1 text-sm font-semibold text-foreground">布局与文字容量</legend>
      <p v-if="!layout" class="text-sm text-muted-foreground">
        原件未包含可编辑槽位布局，当前无法用于生成。
      </p>
      <div v-else :key="layout.layoutId" class="space-y-4">
        <Checkbox v-model="layout.confirmed" :disabled="formDisabled">
          确认布局 {{ layoutIndex + 1 }} 的槽位语义
        </Checkbox>
        <Accordion>
          <AccordionItem value="layout" title="布局身份">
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
              在画面中查看槽位 {{ slotIndex + 1 }}
            </Button>
          </div>
          <div class="space-y-1.5 min-w-0">
            <label
              :for="slotFieldId(slotIndex, 'semantic')"
              class="block text-xs font-medium text-muted-foreground"
            >
              槽位 {{ slotIndex + 1 }} 用途
            </label>
            <Select
              :id="slotFieldId(slotIndex, 'semantic')"
              v-model="slot.semantic"
              :options="slotSemanticOptions"
              :disabled="formDisabled"
              class="w-full"
              @change="layout.confirmed = false"
            />
          </div>
          <div class="space-y-1.5 min-w-0">
            <label
              :for="slotFieldId(slotIndex, 'max')"
              class="block text-xs font-medium text-muted-foreground"
            >
              最大字数
            </label>
            <Input
              :id="slotFieldId(slotIndex, 'max')"
              :model-value="slot.maxCharacters ?? ''"
              type="number"
              min="0"
              max="100000"
              required
              :disabled="formDisabled"
              @update:model-value="updateSlotNumber(layout, slot, 'maxCharacters', $event)"
            />
          </div>
          <div class="space-y-1.5 min-w-0">
            <label
              :for="slotFieldId(slotIndex, 'min')"
              class="block text-xs font-medium text-muted-foreground"
            >
              最小字号（pt）
            </label>
            <Input
              :id="slotFieldId(slotIndex, 'min')"
              :model-value="slot.minFontSizePt ?? ''"
              type="number"
              min="1"
              max="400"
              step="0.5"
              required
              :disabled="formDisabled"
              @update:model-value="updateSlotNumber(layout, slot, 'minFontSizePt', $event)"
            />
          </div>
          <div class="flex items-end pb-1.5">
            <Checkbox
              v-model="slot.fixed"
              :disabled="formDisabled"
              @update:model-value="layout.confirmed = false"
            >
              固定内容
            </Checkbox>
          </div>
          <p class="sm:col-span-2 text-xs text-muted-foreground">
            溢出策略：{{
              slot.overflowActions?.map((action) => overflowActionLabels[action]).join('、') ||
              '未配置'
            }}
          </p>
          <Accordion class="sm:col-span-2">
            <AccordionItem value="object" title="槽位对象身份">
              <span class="break-all font-mono text-xs text-muted-foreground">{{
                slot.objectId
              }}</span>
            </AccordionItem>
          </Accordion>
          <div
            v-if="!readonly"
            class="sm:col-span-2 flex flex-wrap gap-4"
            role="group"
            :aria-label="`槽位 ${slotIndex + 1} 溢出策略`"
          >
            <Checkbox
              v-for="(label, action) in overflowActionLabels"
              :key="action"
              :model-value="slot.overflowActions?.includes(action) ?? false"
              :disabled="formDisabled"
              @update:model-value="setOverflow(layout, slot, action, $event)"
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
        保存布局确认
      </Button>
      <Button
        v-if="dirty"
        variant="outline"
        :disabled="!!lock"
        :title="lock || undefined"
        @click="emit('discard')"
      >
        放弃未保存修改
      </Button>
    </div>
  </form>
</template>
<script setup lang="ts">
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
    label: `布局 ${index + 1} · ${item.confirmed ? '已确认' : '待确认'} · ${item.slots.length} 个槽位`,
    value: index,
  }))
)
const slotSemanticOptions = Object.entries(slotSemanticLabels).map(([value, label]) => ({
  label,
  value: value as TemplateSlot['semantic'],
}))
const layout = computed<LayoutMapping | undefined>(() => mapping.value.layouts[layoutIndex.value])
watch(
  () => mapping.value.layouts.length,
  (length) => {
    layoutIndex.value = Math.min(layoutIndex.value, Math.max(0, length - 1))
  }
)
const saveBlocked = computed(() => {
  if (props.lock) return props.lock
  if (props.conflict) return '服务端版本已变化，请先放弃修改'
  if (!mapping.value.layouts.length) return '原件没有可确认的布局'
  return props.dirty ? '' : '没有需要保存的修改'
})
function updateSlotNumber(
  target: LayoutMapping,
  slot: TemplateSlot,
  field: 'maxCharacters' | 'minFontSizePt',
  raw: string
) {
  const parsed = Number(raw)
  slot[field] = (raw === '' || Number.isNaN(parsed) ? '' : parsed) as unknown as number
  target.confirmed = false
}
function setOverflow(
  target: LayoutMapping,
  slot: TemplateSlot,
  action: OverflowAction,
  checked: boolean
) {
  const selected = new Set(slot.overflowActions)
  if (checked) selected.add(action)
  else selected.delete(action)
  // 未选策略沿用服务端默认处理，不新增协议外的容量规则版本。
  if (selected.size) slot.overflowActions = [...selected]
  else delete slot.overflowActions
  target.confirmed = false
}
</script>
