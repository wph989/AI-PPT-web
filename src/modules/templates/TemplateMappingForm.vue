<template>
  <form class="mapping-form" @submit.prevent="emit('save')">
    <div class="mapping-heading">
      <label
        >当前布局<select v-model.number="layoutIndex" :disabled="!mapping.layouts.length">
          <option v-for="(layout, index) in mapping.layouts" :key="layout.layoutId" :value="index">
            布局 {{ index + 1 }} · {{ layout.confirmed ? '已确认' : '待确认' }} ·
            {{ layout.slots.length }} 个槽位
          </option>
        </select></label
      >
      <p class="muted">共 {{ mapping.layouts.length }} 个布局，修改用途或容量后需重新确认。</p>
    </div>
    <p v-if="readonly" class="muted">当前以只读方式查看布局、槽位用途及容量规则。</p>
    <p v-if="dirty" class="draft-note">有未保存的布局修改，请先保存或放弃，再切换版本或范围。</p>
    <p v-if="conflict" class="error" role="alert">
      服务端版本已变化。当前修改已保留，请放弃修改后核对最新布局。
    </p>
    <fieldset :disabled="!!lock || readonly || conflict">
      <legend>布局与文字容量</legend>
      <p v-if="!layout">原件未包含可编辑槽位布局，当前无法用于生成。</p>
      <div v-else :key="layout.layoutId" class="layout-mapping">
        <label class="confirm-layout"
          ><input v-model="layout.confirmed" type="checkbox" />确认布局
          {{ layoutIndex + 1 }} 的槽位语义</label
        >
        <details>
          <summary>布局身份</summary>
          {{ layout.layoutId }}
        </details>
        <div v-for="(slot, slotIndex) in layout.slots" :key="slot.objectId" class="slot-fields">
          <ElButton
            native-type="button"
            class="slot-preview-button"
            :aria-pressed="selectedSlot === slot.objectId"
            @click="selectedSlot = slot.objectId"
          >
            在画面中查看槽位 {{ slotIndex + 1 }}
          </ElButton>
          <label
            >槽位 {{ slotIndex + 1 }} 用途<select
              v-model="slot.semantic"
              @change="layout.confirmed = false"
            >
              <option v-for="(label, key) in slotSemanticLabels" :key="key" :value="key">
                {{ label }}
              </option>
            </select></label
          >
          <label
            >最大字数<input
              v-model.number="slot.maxCharacters"
              type="number"
              min="0"
              max="100000"
              required
              @input="layout.confirmed = false"
          /></label>
          <label
            >最小字号（pt）<input
              v-model.number="slot.minFontSizePt"
              type="number"
              min="1"
              max="400"
              step="0.5"
              required
              @input="layout.confirmed = false"
          /></label>
          <label class="confirm-layout"
            ><input
              v-model="slot.fixed"
              type="checkbox"
              @change="layout.confirmed = false"
            />固定内容</label
          >
          <p class="slot-rule">
            溢出策略：{{
              slot.overflowActions?.map((action) => overflowActionLabels[action]).join('、') ||
              '未配置'
            }}
          </p>
          <details>
            <summary>槽位对象身份</summary>
            {{ slot.objectId }}
          </details>
          <div
            v-if="!readonly"
            class="overflow-options"
            role="group"
            :aria-label="`槽位 ${slotIndex + 1} 溢出策略`"
          >
            <label
              v-for="(label, action) in overflowActionLabels"
              :key="action"
              class="confirm-layout"
            >
              <input
                type="checkbox"
                :checked="slot.overflowActions?.includes(action)"
                @change="setOverflow(layout, slot, action, $event)"
              />{{ label }}
            </label>
          </div>
        </div>
      </div>
    </fieldset>
    <div class="row-actions">
      <ElButton
        v-if="!readonly"
        :disabled="!!saveBlocked"
        :title="saveBlocked || undefined"
        native-type="submit"
        type="primary"
      >
        保存布局确认
      </ElButton>
      <ElButton
        v-if="dirty"
        native-type="button"
        :disabled="!!lock"
        :title="lock || undefined"
        @click="emit('discard')"
      >
        放弃未保存修改
      </ElButton>
    </div>
  </form>
</template>
<script setup lang="ts">
import { computed, watch } from 'vue'
import { ElButton } from 'element-plus'
import type { LayoutMapping, TemplateMapping, TemplateSlot } from '@aippt/protocol/types'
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
function setOverflow(
  target: LayoutMapping,
  slot: TemplateSlot,
  action: OverflowAction,
  event: Event
) {
  const selected = new Set(slot.overflowActions)
  if ((event.target as HTMLInputElement).checked) selected.add(action)
  else selected.delete(action)
  // 未选策略沿用服务端默认处理，不新增协议外的容量规则版本。
  if (selected.size) slot.overflowActions = [...selected]
  else delete slot.overflowActions
  target.confirmed = false
}
</script>
<style scoped>
.mapping-form {
  min-width: 0;
}
.mapping-heading {
  margin-top: 24px;
}
.mapping-heading label {
  display: grid;
  gap: 8px;
  min-width: 0;
}
.mapping-heading p {
  margin: 0 0 10px;
  font-size: 15px;
}
.draft-note {
  padding: 12px 16px;
  background: #fff8eb;
  border-left: 1px solid #c59124;
}
fieldset {
  margin: 20px 0;
  padding: 20px;
  border: 1px solid #dbe3f1;
  border-radius: 8px;
}
.layout-mapping p {
  overflow-wrap: anywhere;
}
.slot-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
  margin-top: 16px;
}
.slot-fields label {
  display: grid;
  gap: 8px;
  min-width: 0;
}
.slot-fields input,
.slot-fields select {
  width: 100%;
  min-width: 0;
}
.slot-preview-button {
  grid-column: 1 / -1;
  justify-self: start;
}
.slot-preview-button[aria-pressed='true'] {
  color: var(--ui-brand);
  border-color: var(--ui-brand);
}
.slot-rule {
  grid-column: 1 / -1;
  margin: 0;
  color: #556174;
  font-size: 15px;
}
.overflow-options {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  grid-column: 1 / -1;
}
/* 复选框与文字同行；覆盖上面给槽位字段设的纵向排布。 */
.slot-fields .confirm-layout,
.confirm-layout {
  display: flex;
  align-items: center;
  gap: 10px;
}
.confirm-layout input {
  width: auto;
}
</style>
