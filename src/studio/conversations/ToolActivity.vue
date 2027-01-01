<template>
  <div class="flex items-start gap-2 leading-5 text-muted-foreground [overflow-wrap:anywhere]">
    <component
      :is="icon"
      :class="[
        'mt-0.5 size-3.5 shrink-0',
        activity?.status === 'running' && 'motion-safe:animate-spin',
      ]"
      aria-hidden="true"
    />
    <div class="min-w-0 flex-1">
      <span>{{ activityLabel(activity, message.text, isEn) }}</span>
      <span
        v-if="activity?.durationMs !== undefined && activity.durationMs >= 1000"
        class="ml-1 tabular-nums"
        >· {{ duration }}</span
      >
      <ol
        v-if="sources.length"
        class="mt-1 space-y-0.5"
        :aria-label="isEn ? 'Web sources' : '网页来源'"
      >
        <li v-for="(source, index) in sources" :key="source.href">
          <a
            class="flex min-h-7 w-fit max-w-full items-center gap-2 rounded-md py-0.5 pr-1 text-muted-foreground! hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring"
            :href="source.href"
            target="_blank"
            rel="noopener noreferrer"
            :title="source.title + ' · ' + source.href"
          >
            <span class="w-4 shrink-0 text-center text-xs tabular-nums">{{ index + 1 }}</span>
            <span
              class="truncate font-medium text-foreground underline decoration-muted-foreground/50 underline-offset-4"
              >{{ source.title }}</span
            >
            <span class="max-w-48 shrink-0 truncate text-xs">{{ source.domain }}</span>
            <ArrowUpRight class="size-3.5 shrink-0" aria-hidden="true" />
          </a>
        </li>
      </ol>
      <div v-if="activity?.memory" class="mt-1 flex flex-wrap items-center gap-2">
        <span class="text-foreground">{{ activity.memory.content }}</span>
        <button
          v-if="saved !== undefined"
          type="button"
          class="cursor-pointer rounded px-1 text-xs underline-offset-4 hover:underline"
          @click="emit('remember', activity.memory)"
        >
          {{ saved ? (isEn ? 'Saved' : '已保存') : isEn ? 'Paused' : '已暂停' }}
        </button>
        <button
          v-else
          type="button"
          class="cursor-pointer rounded-md border border-border px-2 py-0.5 font-medium text-foreground hover:bg-secondary"
          @click="emit('remember', activity.memory)"
        >
          {{
            activity.memory.scope === 'user'
              ? isEn
                ? 'Review personal memory'
                : '确认个人记忆'
              : isEn
                ? 'Review project memory'
                : '确认项目记忆'
          }}
        </button>
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
import { activityLabel, webSources } from '@/modules/conversations/tool-labels'
import { computed } from 'vue'
import {
  LoaderCircle,
  Wrench,
  CircleCheck,
  CircleAlert,
  CircleStop,
  Brain,
  ArrowUpRight,
  Globe,
} from '@lucide/vue'
import type { Message } from '@aippt/protocol/types'
import type { MemorySuggestion } from '@/modules/conversations/options'
const props = withDefaults(defineProps<{ message: Message; isEn: boolean; saved?: boolean }>(), {
  saved: undefined,
})
const emit = defineEmits<{ remember: [value: MemorySuggestion] }>()
const activity = computed(() => props.message.activity)
const sources = computed(() => webSources(activity.value, props.message.text))
const icon = computed(() =>
  activity.value?.memory
    ? Brain
    : sources.value.length
      ? Globe
      : activity.value
        ? {
            running: LoaderCircle,
            completed: CircleCheck,
            failed: CircleAlert,
            stopped: CircleStop,
          }[activity.value.status]
        : Wrench
)
const duration = computed(() => {
  const ms = activity.value?.durationMs ?? 0
  return ms < 1000 ? ms + ' ms' : (ms / 1000).toFixed(1) + ' s'
})
</script>
