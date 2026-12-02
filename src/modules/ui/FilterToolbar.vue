<template>
  <form
    v-if="asForm"
    class="mb-4 flex flex-wrap items-center justify-between gap-2.5"
    role="search"
    @submit.prevent="emit('submit')"
  >
    <div class="flex flex-1 flex-wrap items-center gap-2 min-w-0">
      <slot />
    </div>
    <div v-if="$slots.actions" class="flex flex-wrap items-center gap-2 shrink-0">
      <slot name="actions" />
    </div>
  </form>
  <div
    v-else
    class="mb-4 flex flex-wrap items-center justify-between gap-2.5"
    role="region"
    :aria-label="ariaLabel"
  >
    <div class="flex flex-1 flex-wrap items-center gap-2 min-w-0">
      <slot />
    </div>
    <div v-if="$slots.actions" class="flex flex-wrap items-center gap-2 shrink-0">
      <slot name="actions" />
    </div>
  </div>
</template>
<script setup lang="ts">
withDefaults(
  defineProps<{
    asForm?: boolean
    ariaLabel?: string
  }>(),
  { asForm: true, ariaLabel: '筛选工具栏' }
)

const emit = defineEmits<{ submit: [] }>()
</script>
