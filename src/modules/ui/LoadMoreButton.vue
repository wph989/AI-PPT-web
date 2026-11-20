<template>
  <ElButton class="load-more-button" native-type="button"
    ><slot /><AppIcon name="arrow"
  /></ElButton>
</template>
<script setup lang="ts">
import { ElButton } from 'element-plus'
import AppIcon from './AppIcon.vue'
// 追加式游标没有任意跳页能力；共享控制只透传原请求与禁用状态，保留已有条目和焦点。
</script>
