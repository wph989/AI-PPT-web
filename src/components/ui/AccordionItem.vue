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
    <!-- 折叠后保留子组件，目录保存核对等流程需要在内容隐藏时恢复状态。 -->
    <AccordionContent
      force-mount
      :inert="!open || undefined"
      :aria-hidden="!open || undefined"
      class="studio-disclosure text-control"
    >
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
