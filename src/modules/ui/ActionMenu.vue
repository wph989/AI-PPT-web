<template>
  <ElDropdown
    ref="dropdown"
    trigger="click"
    placement="bottom-end"
    :persistent="false"
    @command="select"
    @keydown.esc.stop.prevent="close"
  >
    <ElButton ref="trigger" text class="row-menu-trigger" :aria-label="label">
      <AppIcon name="more" />
    </ElButton>
    <template #dropdown>
      <ElDropdownMenu @keydown.esc.stop.prevent="close">
        <ElDropdownItem
          v-for="item in items"
          :key="item.key"
          :command="item.key"
          :disabled="item.disabled"
          :class="{ 'danger-action': item.danger }"
          >{{ item.label }}</ElDropdownItem
        >
      </ElDropdownMenu>
    </template>
  </ElDropdown>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import { ElButton, ElDropdown, ElDropdownItem, ElDropdownMenu } from 'element-plus'
import AppIcon from './AppIcon.vue'
export type MenuAction = { key: string; label: string; disabled?: boolean; danger?: boolean }
defineProps<{ label: string; items: MenuAction[] }>()
const emit = defineEmits<{ select: [key: string, trigger: HTMLElement] }>()
const trigger = ref<InstanceType<typeof ElButton>>()
const dropdown = ref<InstanceType<typeof ElDropdown>>()
function close() {
  // 入口也接收 Escape，确保展开动画尚未交接焦点时仍能立即收起菜单。
  dropdown.value?.handleClose()
  trigger.value?.$el.focus()
}
function select(key: string) {
  // 弹层会在选择后销毁，编辑器必须把焦点还给列表中的稳定触发按钮。
  if (trigger.value) emit('select', key, trigger.value.$el)
}
</script>
