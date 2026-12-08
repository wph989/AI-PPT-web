<template>
  <AccordionRoot
    v-model="model"
    :type="type"
    :collapsible="collapsible"
    :unmount-on-hide="false"
    :class="cn('divide-y divide-border rounded-xl border border-border bg-card', props.class)"
  >
    <slot />
  </AccordionRoot>
</template>
<script setup lang="ts">
import { computed, type HTMLAttributes } from 'vue'
import { AccordionRoot } from 'reka-ui'
import { cn } from '@/lib/utils'

const props = withDefaults(
  defineProps<{
    modelValue?: string | string[]
    type?: 'single' | 'multiple'
    collapsible?: boolean
    class?: HTMLAttributes['class']
  }>(),
  {
    type: 'multiple',
    collapsible: true,
    class: '',
  }
)

const emit = defineEmits<{ 'update:modelValue': [value: string | string[] | undefined] }>()

const model = computed({
  get: () => props.modelValue,
  set: (v) => emit('update:modelValue', v),
})
</script>
