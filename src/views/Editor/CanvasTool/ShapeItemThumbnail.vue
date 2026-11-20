<template>
  <div class="shape-item-thumbnail">
    <div class="shape-content">
      <svg 
        overflow="visible" 
        :width="size"
        :height="size"
        aria-hidden="true"
      >
        <g 
          :transform="`scale(${size / shape.viewBox[0]}, ${size / shape.viewBox[1]})`"
        >
          <path 
            class="shape-path"
            :class="{ 'outlined': shape.outlined }"
            vector-effect="non-scaling-stroke" 
            stroke-linecap="butt" 
            stroke-miterlimit="8"
            :fill="shape.outlined ? '#667085' : 'transparent'"
            :stroke="shape.outlined ? 'transparent' : '#667085'"
            stroke-width="2" 
            :d="shape.path"
          ></path>
        </g>
      </svg>
    </div>
  </div>
</template>

<script lang="ts" setup>
import type { ShapePoolItem } from '@/configs/shapes'

withDefaults(defineProps<{
  shape: ShapePoolItem
  size?: number
}>(), { size: 18 })
</script>

<style lang="scss" scoped>
.shape-item-thumbnail {
  position: relative;
  cursor: pointer;
}
.shape-content {
  @include absolute-0();

  display: flex;
  justify-content: center;
  align-items: center;

  &:hover .shape-path {
    &:not(.outlined) {
      stroke: $themeColor;
    }
    &.outlined {
      fill: $themeColor;
    }
  }

  svg:not(:root) {
    overflow: visible;
  }
}
</style>
