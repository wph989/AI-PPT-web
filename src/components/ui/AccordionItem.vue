<template>
  <AccordionItem
    v-slot="{ open }"
    :value="value"
    :disabled="disabled"
    :class="cn('group', props.class)"
  >
    <AccordionHeader as="div">
      <AccordionTrigger
        class="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-control font-medium text-foreground hover:bg-accent/50 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:text-[var(--disabled-text)]"
      >
        <span class="min-w-0 truncate">
          <slot name="title">{{ title }}</slot>
        </span>
        <ChevronDown
          class="studio-chevron size-4 shrink-0 text-muted-foreground transition-transform duration-[var(--motion-standard)] group-data-[state=open]:rotate-180"
          aria-hidden="true"
        />
      </AccordionTrigger>
    </AccordionHeader>
    <!-- 由 Reka 的 until-found 保留子组件并处理查找展开，避免重复切换及 inert 屏蔽查找。 -->
    <AccordionContent :aria-hidden="!open || undefined" class="studio-disclosure text-control">
      <div class="px-4 pb-3.5 pt-0.5"><slot /></div>
    </AccordionContent>
  </AccordionItem>
</template>
<script setup lang="ts">
import { AccordionContent, AccordionHeader, AccordionItem, AccordionTrigger } from 'reka-ui'
import type { HTMLAttributes } from 'vue'
import { ChevronDown } from '@lucide/vue'
import { cn } from '@/lib/utils'

const props = withDefaults(
  defineProps<{
    value: string
    title?: string
    disabled?: boolean
    class?: HTMLAttributes['class']
  }>(),
  {
    disabled: false,
    class: '',
  }
)
</script>
