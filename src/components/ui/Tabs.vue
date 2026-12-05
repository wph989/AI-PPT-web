<template>
  <TabsRoot
    :model-value="modelValue"
    :aria-label="ariaLabel"
    :class="cn('flex flex-col gap-3', props.class)"
    @update:model-value="onUpdate"
  >
    <TabsList
      :aria-label="ariaLabel"
      :class="
        cn(
          variant === 'pill'
            ? 'inline-flex w-fit items-center gap-0.5 rounded-lg border border-black/[0.04] bg-black/[0.05] p-[3px] text-[var(--text-secondary)]'
            : 'flex items-center gap-6 border-b border-border',
          listClass
        )
      "
    >
      <TabsTrigger
        v-for="tab in items"
        :key="tab.value"
        :value="tab.value"
        :disabled="tab.disabled"
        :class="
          cn(
            variant === 'pill'
              ? 'inline-flex items-center justify-center gap-1.5 rounded-sm px-3 py-1 text-control font-medium whitespace-nowrap transition-[background-color,color,box-shadow] duration-[180ms] ease-[var(--ease-apple)] cursor-pointer disabled:pointer-events-none disabled:text-[var(--disabled-text)] data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[0_1px_3px_rgba(0,0,0,0.08)] hover:not(:disabled):text-foreground'
              : 'relative pb-2.5 text-control font-medium text-muted-foreground whitespace-nowrap transition-colors duration-[180ms] ease-[var(--ease-apple)] cursor-pointer disabled:pointer-events-none disabled:text-[var(--disabled-text)] hover:not(:disabled):text-foreground data-[state=active]:text-primary after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-full after:bg-primary after:opacity-0 data-[state=active]:after:opacity-100'
          )
        "
      >
        {{ tab.label }}
      </TabsTrigger>
    </TabsList>
    <TabsContent
      v-for="tab in items"
      :key="tab.value"
      :value="tab.value"
      class="focus:outline-none"
    >
      <slot :name="tab.value" />
    </TabsContent>
    <slot />
  </TabsRoot>
</template>
<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { TabsContent, TabsList, TabsRoot, TabsTrigger, type AcceptableValue } from 'reka-ui'
import { cn } from '@/lib/utils'

export interface TabItem {
  value: string
  label: string
  disabled?: boolean
}

const props = withDefaults(
  defineProps<{
    modelValue: string
    items: TabItem[]
    variant?: 'underline' | 'pill'
    ariaLabel?: string
    class?: HTMLAttributes['class']
    listClass?: HTMLAttributes['class']
  }>(),
  {
    variant: 'underline',
    class: '',
    listClass: '',
  }
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  tabChange: [value: string]
}>()

function onUpdate(val: AcceptableValue) {
  const next = String(val ?? '')
  emit('update:modelValue', next)
  emit('tabChange', next)
}
</script>
