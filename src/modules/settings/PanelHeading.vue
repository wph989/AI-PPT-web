<template>
  <header class="mb-4 flex items-start justify-between gap-5">
    <div class="min-w-0">
      <h2
        :id="id"
        tabindex="-1"
        class="text-title font-semibold text-foreground focus:outline-none"
      >
        {{ title }}
      </h2>
      <p v-if="description" class="mt-1.5 text-control text-muted-foreground">{{ description }}</p>
    </div>
    <slot />
  </header>
</template>
<script setup lang="ts">
// 管理中心各面板共用的标题行：左边标题和一句说明，右边放版本徽标或刷新按钮。
defineProps<{ id: string; title: string; description?: string }>()
</script>
