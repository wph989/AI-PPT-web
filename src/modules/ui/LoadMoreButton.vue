<template>
  <Button variant="outline" size="sm" class="load-more-button">
    <slot />
    <ArrowRight class="size-3.5" aria-hidden="true" />
  </Button>
</template>
<script setup lang="ts">
import { ArrowRight } from '@lucide/vue'
import Button from '@/components/ui/Button.vue'
// 追加式游标没有任意跳页能力；共享控制只透传原请求与禁用状态，保留已有条目和焦点。
</script>
