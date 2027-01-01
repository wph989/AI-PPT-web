<template>
  <div class="overflow-hidden rounded-xl bg-secondary/65">
    <div class="flex min-h-10 items-center gap-1 px-2 text-xs font-medium text-muted-foreground">
      <span class="mr-auto truncate pl-1">{{ language || (isEn ? 'Code' : '代码') }}</span>
      <button
        type="button"
        class="inline-flex min-h-7 shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2 hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring aria-pressed:bg-secondary aria-pressed:text-foreground"
        :aria-pressed="wrap"
        @click="wrap = !wrap"
      >
        <WrapText class="size-3.5" aria-hidden="true" />{{ isEn ? 'Wrap' : '自动换行' }}
      </button>
      <CopyButton :is-en="isEn" :text="text" :title="isEn ? 'Copy code' : '复制代码'" show-label />
    </div>
    <pre
      tabindex="0"
      :class="{ wrap }"
      :aria-label="isEn ? 'Code block' : '代码块'"
    ><code><span v-for="(run, n) in runs" :key="n" :class="run.style">{{ run.text }}</span></code></pre>
  </div>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { WrapText } from '@lucide/vue'
import { codeRuns, type CodeRun } from '@/modules/conversations/code'
import CopyButton from './CopyButton.vue'

const props = defineProps<{ language: string; text: string; streaming?: boolean; isEn: boolean }>()
const wrap = ref(false)
// 输出时只更新一个文本节点，收齐后再分词，避免每次增量都重绘整段高亮。
const runs = computed<CodeRun[]>(() =>
  props.streaming ? [{ text: props.text }] : codeRuns(props.text, props.language)
)
</script>
<style scoped>
pre {
  padding: 0.6em 1em 1em;
  line-height: 1.6;
  overflow: auto;
  white-space: pre;
  tab-size: 2;
  max-height: 55vh;
}
.wrap {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.comment {
  color: var(--muted-foreground);
}
.keyword {
  color: light-dark(#7635a0, #dab5fb);
}
.number {
  color: light-dark(#9b401b, #fcc291);
}
.string {
  color: light-dark(#086450, #82e6c4);
}
</style>
