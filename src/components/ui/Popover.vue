<template>
  <PopoverRoot v-model:open="openModel">
    <PopoverTrigger as-child>
      <slot name="trigger" />
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent
        :align="align"
        :side-offset="8"
        :class="
          cn(
            'z-[60] rounded-xl border border-border bg-popover p-3 text-popover-foreground shadow-[0_4px_20px_rgba(0,0,0,0.06),0_1px_3px_rgba(0,0,0,0.04)] outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95',
            props.class
          )
        "
      >
        <slot />
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>
<script setup lang="ts">
import { computed, ref, type HTMLAttributes } from 'vue'
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'
import { cn } from '@/lib/utils'

const props = withDefaults(
  defineProps<{
    open?: boolean
    align?: 'start' | 'center' | 'end'
    class?: HTMLAttributes['class']
  }>(),
  {
    open: undefined,
    align: 'start',
    class: '',
  }
)

const emit = defineEmits<{ 'update:open': [value: boolean] }>()
const localOpen = ref(false)
const openModel = computed({
  get: () => (props.open !== undefined ? props.open : localOpen.value),
  set: (v: boolean) => {
    localOpen.value = v
    emit('update:open', v)
  },
})
</script>
