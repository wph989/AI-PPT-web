<template>
  <TabsRoot
    :model-value="modelValue"
    :orientation="variant === 'sidebar' ? 'vertical' : 'horizontal'"
    :aria-label="ariaLabel"
    :class="cn('flex flex-col', variant === 'sidebar' ? 'gap-0' : 'gap-3', props.class)"
    @update:model-value="onUpdate"
  >
    <TabsList
      :aria-label="ariaLabel"
      :class="
        cn(
          variant === 'pill'
            ? 'relative isolate inline-flex w-fit items-center gap-0.5 rounded-lg bg-secondary p-[3px] text-[var(--text-secondary)]'
            : variant === 'sidebar'
              ? 'relative isolate flex w-full flex-col gap-0.5'
              : 'relative isolate flex items-center gap-5 border-b border-border',
          listClass
        )
      "
    >
      <TabsIndicator
        :class="
          cn(
            'studio-tabs-indicator',
            variant === 'pill'
              ? 'studio-tabs-pill'
              : variant === 'sidebar'
                ? 'studio-tabs-indicator-vertical'
                : 'studio-tabs-line'
          )
        "
      />
      <TabsTrigger
        v-for="tab in items"
        :key="tab.value"
        :value="tab.value"
        :disabled="tab.disabled"
        :class="
          cn(
            variant === 'pill'
              ? 'relative z-10 inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1 text-control font-medium whitespace-nowrap transition-colors duration-[var(--motion-fast)] cursor-pointer disabled:pointer-events-none disabled:text-[var(--disabled-text)] data-[state=active]:text-foreground data-[state=active]:font-semibold hover:not(:disabled):text-foreground'
              : variant === 'sidebar'
                ? 'relative z-10 flex w-full items-center justify-start gap-2.5 rounded-lg px-3 py-2 text-left text-control font-medium text-[var(--text-secondary)] leading-snug transition-colors duration-[var(--motion-fast)] cursor-pointer disabled:pointer-events-none disabled:text-[var(--disabled-text)] hover:not(:disabled):bg-secondary hover:not(:disabled):text-foreground data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:font-semibold data-[state=active]:shadow-[var(--shadow-xs)]'
                : 'relative z-10 pb-2.5 text-control font-medium text-muted-foreground whitespace-nowrap transition-colors duration-[var(--motion-fast)] cursor-pointer disabled:pointer-events-none disabled:text-[var(--disabled-text)] hover:not(:disabled):text-foreground data-[state=active]:text-foreground data-[state=active]:font-semibold'
          )
        "
      >
        <slot name="icon" :item="tab" />
        {{ tab.label }}
      </TabsTrigger>
    </TabsList>
    <TabsContent
      v-for="tab in items"
      :key="tab.value"
      :value="tab.value"
      class="focus:outline-none empty:hidden"
    >
      <slot :name="tab.value" />
    </TabsContent>
    <slot />
  </TabsRoot>
</template>
<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import {
  TabsContent,
  TabsIndicator,
  TabsList,
  TabsRoot,
  TabsTrigger,
  type AcceptableValue,
} from 'reka-ui'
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
    variant?: 'underline' | 'pill' | 'sidebar'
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
