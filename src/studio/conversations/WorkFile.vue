<template>
  <div
    class="my-1 flex w-full max-w-md items-center gap-1 rounded-2xl border border-border bg-card p-2 text-foreground"
  >
    <button
      ref="trigger"
      type="button"
      class="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-xl p-1.5 text-left hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring"
      :aria-label="(isEn ? 'Preview ' : '预览 ') + file.name"
      @click="trigger && emit('open', { file, trigger })"
    >
      <span
        class="grid size-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300"
      >
        <component
          :is="file.format === 'csv' ? Sheet : FileText"
          class="size-5"
          aria-hidden="true"
        />
      </span>
      <span class="min-w-0">
        <span class="block truncate text-sm font-medium" :title="file.name">{{ file.name }}</span>
        <span class="mt-0.5 block text-xs text-muted-foreground"
          >{{ file.format === 'md' ? 'Markdown' : file.format.toUpperCase() }} ·
          {{ isEn ? 'Preview' : '预览' }}</span
        >
      </span>
    </button>
    <Button
      variant="ghost"
      size="icon-sm"
      :aria-label="downloadLabel"
      :title="downloadLabel"
      @click="downloadWorkFile(file)"
    >
      <Download class="size-4" aria-hidden="true" />
    </Button>
  </div>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import type { AgentGeneratedFile } from '@aippt/protocol/types'
import { Download, FileText, Sheet } from '@lucide/vue'
import { downloadWorkFile, type WorkFileView } from '@/modules/conversations/work-files'
import Button from '@/components/ui/Button.vue'
const props = defineProps<{ file: AgentGeneratedFile; isEn: boolean }>()
const emit = defineEmits<{ open: [view: WorkFileView] }>()
const trigger = ref<HTMLButtonElement>()
const downloadLabel = computed(() => (props.isEn ? 'Download ' : '下载 ') + props.file.name)
</script>
