<template>
  <div
    class="editor-side-header flex h-11 shrink-0 items-center justify-between border-b border-border bg-secondary px-2"
  >
    <div
      class="flex flex-1 min-w-0 items-center gap-0.5 rounded-lg border border-black/[0.04] bg-black/[0.05] p-[3px]"
      role="tablist"
      :aria-label="translate('工作室侧面板')"
    >
      <button
        v-for="tab in sideTabs"
        :key="tab"
        type="button"
        role="tab"
        :id="`side-tab-${tab}`"
        :aria-controls="`side-panel-${tab}`"
        :tabindex="modelValue === tab ? 0 : -1"
        :aria-selected="modelValue === tab"
        :class="
          cn(
            'flex-1 min-w-0 truncate rounded-sm px-2 py-1 text-xs font-medium transition-all duration-[180ms] ease-[var(--ease-apple)] cursor-pointer',
            modelValue === tab
              ? 'bg-card text-foreground shadow-[0_1px_3px_rgba(0,0,0,0.08)]'
              : 'text-muted-foreground hover:text-foreground'
          )
        "
        @keydown="tabKeydown($event, (index) => emit('update:modelValue', sideTabs[index]))"
        @click="emit('update:modelValue', tab)"
      >
        {{ tabLabels[tab] }}
      </button>
    </div>

    <div class="ml-1.5 flex shrink-0 items-center gap-0.5">
      <Button
        variant="ghost"
        size="icon-sm"
        class="expand-conversation text-muted-foreground hover:text-foreground"
        :aria-label="translate('全屏展开对话')"
        :title="translate('切换到对话主视图')"
        @click="emit('expand')"
      >
        <Maximize2 class="size-3.5" aria-hidden="true" />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        class="collapse-side-panel text-muted-foreground hover:text-foreground"
        :aria-label="translate('收起侧面板')"
        :title="translate('收起面板以扩大画布')"
        @click="emit('collapse')"
      >
        <X class="size-3.5" aria-hidden="true" />
      </Button>
    </div>
  </div>
</template>
<script setup lang="ts">
import { translate } from './messages'

import { Maximize2, X } from '@lucide/vue'
import Button from '@/components/ui/Button.vue'
import { cn } from '@/lib/utils'
import { tabKeydown } from '../shared/tab-keyboard'
import { sideTabs, type SideTab } from './use-editor-panel'

const tabLabels: Record<SideTab, string> = {
  get AI助手() {
    return translate('AI 协作')
  },
  get 资料() {
    return translate('资料与引用')
  },
  get 对象() {
    return translate('对象属性')
  },
}

defineProps<{ modelValue: SideTab }>()
const emit = defineEmits<{
  'update:modelValue': [SideTab]
  expand: []
  collapse: []
}>()
</script>
