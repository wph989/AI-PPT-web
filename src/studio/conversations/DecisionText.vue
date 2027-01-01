<template>
  <div v-if="plan" class="plan text-[14px] leading-6 [overflow-wrap:anywhere]">
    <p class="mb-2 text-muted-foreground">{{ plan.title }}</p>
    <ol class="plan-pages">
      <li v-for="(page, index) in plan.pages" :key="index" class="flex gap-2">
        <span
          class="shrink-0 text-xs leading-6 text-muted-foreground tabular-nums"
          aria-hidden="true"
        >
          {{ String(index + 1).padStart(2, '0') }}
        </span>
        <div>
          <span class="font-medium">{{ page.title }}</span>
          <template v-if="expanded">
            <span class="text-xs text-muted-foreground">{{ page.layout }}</span>
            <p class="mt-1 whitespace-pre-wrap text-muted-foreground">{{ page.body }}</p>
          </template>
        </div>
      </li>
    </ol>
    <button
      type="button"
      class="mt-2 inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-md text-[13px] font-medium text-blue-800 hover:underline focus-visible:outline-2 focus-visible:outline-ring dark:text-blue-200"
      :aria-expanded="expanded"
      @click="toggle"
    >
      <ChevronDown class="size-4" :class="{ 'rotate-180': expanded }" aria-hidden="true" />
      {{
        expanded
          ? isEn
            ? 'Hide slide text'
            : '收起逐页正文'
          : isEn
            ? 'Show slide text'
            : '查看逐页正文'
      }}
    </button>
  </div>
  <slot v-else>
    <p class="whitespace-pre-wrap [overflow-wrap:anywhere]">{{ text }}</p>
  </slot>
</template>
<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { ChevronDown } from '@lucide/vue'
const props = defineProps<{ text: string; isEn: boolean }>()
const emit = defineEmits<{ expand: [] }>()
const expanded = ref(false)
const plan = computed(() => {
  // 只有完整匹配服务端提案格式的消息才折叠，普通编号问题必须逐字展示。
  const [title, ...sections] = props.text.split('\n\n')
  const count = title?.match(/ · 共 (\d+) 页$/u)?.[1]
  if (!count || sections.length !== Number(count) || sections.length < 3) return
  const pages = []
  for (const [index, section] of sections.entries()) {
    const [heading, ...body] = section.split('\n')
    const match = heading?.match(
      /^(\d+)\. (.+)(（(?:居中封面|插画封面|图文分栏|突出重点|要点简报|时间轴|左右对照|三栏要点|要点卡片|纯文字|收束页)）)$/u
    )
    if (!match || Number(match[1]) !== index + 1) return
    pages.push({ title: match[2], layout: match[3], body: body.join('\n') })
  }
  return { title, pages }
})
function toggle(event: MouseEvent) {
  const button = event.currentTarget as HTMLElement
  if (!expanded.value) emit('expand')
  expanded.value = !expanded.value
  if (!expanded.value) void nextTick(() => button.scrollIntoView({ block: 'nearest' }))
}
</script>
<style scoped>
.plan {
  container-type: inline-size;
}
.plan-pages {
  display: grid;
  gap: 6px 20px;
}
@container (min-width: 560px) {
  .plan-pages:has(+ button[aria-expanded='false']) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
