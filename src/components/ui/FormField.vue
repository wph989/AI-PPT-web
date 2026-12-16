<template>
  <div :class="cn('grid min-w-0 content-start gap-1.5', props.class)">
    <label :for="id" class="block text-control font-medium text-foreground">
      {{ label }}
      <slot name="label-suffix" />
      <span v-if="required" class="text-muted-foreground" aria-hidden="true">*</span>
    </label>
    <slot :described-by="describedBy" :invalid="!!error" />
    <p
      v-if="description"
      :id="descriptionId"
      class="text-supporting leading-relaxed text-muted-foreground"
    >
      {{ description }}
    </p>
    <p
      v-if="error"
      :id="errorId"
      class="text-supporting leading-relaxed text-[var(--status-danger-fg)]"
      role="alert"
    >
      {{ error }}
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed, type HTMLAttributes } from 'vue'
import { cn } from '@/lib/utils'

const props = withDefaults(
  defineProps<{
    id: string
    label: string
    description?: string
    error?: string
    required?: boolean
    class?: HTMLAttributes['class']
  }>(),
  { required: false, class: '' }
)
defineSlots<{
  default(props: { describedBy?: string; invalid: boolean }): unknown
  'label-suffix'?(): unknown
}>()

const descriptionId = computed(() => (props.description ? `${props.id}-description` : undefined))
const errorId = computed(() => (props.error ? `${props.id}-error` : undefined))
const describedBy = computed(
  () => [descriptionId.value, errorId.value].filter(Boolean).join(' ') || undefined
)
</script>
