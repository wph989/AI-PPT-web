<template>
  <div
    class="tabs"
    :class="{
      card: card,
      'space-around': spaceAround,
      'space-between': spaceBetween,
    }"
    :style="tabsStyle || {}"
  >
    <button
      type="button"
      class="tab"
      :class="{ active: tab.key === value, disabled: tab.disabled }"
      v-for="tab in tabs"
      :key="tab.key"
      :disabled="tab.disabled"
      :aria-pressed="tab.key === value"
      :title="tab.disabled ? tab.disabledReason || `${tab.label}暂未开放` : tab.label"
      :style="{
        ...(tabStyle || {}),
        '--color': tab.color,
      }"
      @click="!tab.disabled && emit('update:value', tab.key)"
    >
      {{ tab.label }}
    </button>
  </div>
</template>

<script lang="ts" setup>
import { type CSSProperties } from 'vue'

interface TabItem {
  key: string
  label: string
  color?: string
  disabled?: boolean
  disabledReason?: string
}

withDefaults(
  defineProps<{
    value: string
    tabs: TabItem[]
    card?: boolean
    tabsStyle?: CSSProperties
    tabStyle?: CSSProperties
    spaceAround?: boolean
    spaceBetween?: boolean
  }>(),
  {
    card: false,
    spaceAround: false,
    spaceBetween: false,
  }
)

const emit = defineEmits<{
  (event: 'update:value', payload: string): void
}>()
</script>

<style lang="scss" scoped>
.tabs {
  display: flex;
  user-select: none;
  line-height: 1;

  .tab {
    min-height: 32px;
    font: inherit;
    color: inherit;
    background: transparent;
    border: 0;
    border-radius: 0;
  }

  &:not(.card) {
    font-size: 13px;
    align-items: center;
    justify-content: flex-start;
    border-bottom: 1px solid $borderColor;

    &.space-around {
      justify-content: space-around;
    }
    &.space-between {
      justify-content: space-between;
    }

    .tab {
      text-align: center;
      border-bottom: 2px solid transparent;
      padding: 8px 10px;
      cursor: pointer;

      &.active {
        border-bottom: 2px solid var(--color, $themeColor);
      }
      &.disabled {
        opacity: 0.35;
        cursor: default;
      }
    }
  }

  &.card {
    height: 40px;
    font-size: 12px;
    flex-shrink: 0;

    .tab {
      flex: 1;
      display: flex;
      justify-content: center;
      align-items: center;
      background-color: $lightGray;
      border-bottom: 1px solid $borderColor;
      cursor: pointer;

      &.active {
        background-color: transparent;
        border-bottom-color: transparent;
      }

      & + .tab {
        border-left: 1px solid $borderColor;
      }
    }
  }
}
</style>
