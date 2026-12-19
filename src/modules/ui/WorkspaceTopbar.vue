<template>
  <header
    class="workspace-topbar sticky top-0 z-20 flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border bg-card/90 px-6 py-2 backdrop-blur-md"
  >
    <div class="flex min-w-0 items-center gap-2">
      <button
        v-if="backLabel"
        type="button"
        class="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-control font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground cursor-pointer"
        @click="emit('back')"
      >
        <ArrowLeft class="size-3.5 shrink-0" aria-hidden="true" />
        <span class="truncate max-w-44">{{ backLabel }}</span>
      </button>
      <span v-if="backLabel" class="text-muted-foreground/60 select-none" aria-hidden="true"
        >/</span
      >
      <template v-else-if="breadcrumb">
        <span class="shrink-0 text-[12px] font-medium text-muted-foreground">{{ breadcrumb }}</span>
        <span class="text-muted-foreground/50 select-none" aria-hidden="true">/</span>
      </template>

      <h1
        :id="id"
        tabindex="-1"
        class="m-0 truncate text-[15px] font-semibold tracking-[-0.016em] text-foreground focus:not(:focus-visible):outline-none"
      >
        <slot>{{ title }}</slot>
      </h1>
      <slot name="badge" />
    </div>

    <div v-if="$slots.center" class="flex items-center">
      <slot name="center" />
    </div>

    <div v-if="$slots.actions" class="flex shrink-0 flex-wrap items-center gap-2">
      <slot name="actions" />
    </div>
  </header>
</template>
<script setup lang="ts">
import { ArrowLeft } from '@lucide/vue'

defineProps<{
  id?: string
  title?: string
  backLabel?: string
  breadcrumb?: string
}>()

const emit = defineEmits<{
  back: []
}>()
</script>
