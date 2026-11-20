<template>
  <button type="button" class="popover-menu-item" :class="{ 'center': center }" @click="emit('click')">
    <slot></slot>
  </button>
</template>

<script lang="ts" setup>
withDefaults(defineProps<{
  center?: boolean
}>(), {
  center: false,
})

const emit = defineEmits<{
  (event: 'click'): void
}>()
</script>

<style lang="scss" scoped>
.popover-menu-item {
  display: block;
  width: 100%;
  border: 0;
  background: transparent;
  color: inherit;
  text-align: left;
  min-width: 80px;
  padding: 6px 10px;
  border-radius: $borderRadius;
  font-size: 13px;
  cursor: pointer;

  &.center {
    text-align: center;
  }

  &:hover {
    background-color: #f1f1f1;
  }
  &:focus-visible {
    outline: 2px solid $themeColor;
    outline-offset: -2px;
  }
  & + .popover-menu-item {
    margin-top: 2px;
  }
}
</style>
