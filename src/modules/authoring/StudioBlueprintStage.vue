<template>
  <div
    class="studio-blueprint-stage flex flex-1 min-w-0 min-h-0 overflow-hidden bg-[var(--editor-stage)]"
  >
    <!-- 左侧 192px 导航栏：保持与画布缩略图一致的三栏视觉骨架 -->
    <aside
      class="flex w-[192px] shrink-0 flex-col min-h-0 border-r border-border bg-[var(--surface-panel)]"
      :aria-label="translate('页面概览')"
    >
      <div class="flex h-10 shrink-0 items-center justify-between border-b border-border px-3">
        <span class="text-xs font-semibold text-foreground">{{ translate('页面概览') }}</span>
        <span class="text-[11px] text-muted-foreground tabular-nums">
          {{ model.slideOrder.length }}
        </span>
      </div>

      <div class="flex-1 min-h-0 overflow-y-auto p-2 space-y-1">
        <p v-if="!model.slideOrder.length" class="px-2 py-4 text-xs text-muted-foreground">
          {{ translate('正文尚无页面。') }}
        </p>
        <button
          v-for="(id, index) in model.slideOrder"
          :key="id"
          type="button"
          class="w-full rounded-lg border border-border/80 bg-card px-2.5 py-2 text-left transition-colors hover:border-[var(--status-brand-border)] hover:bg-secondary/60 cursor-pointer"
          @click="emit('selectSlide', id)"
        >
          <span class="block text-[11px] font-semibold tabular-nums text-[var(--status-brand-fg)]">
            {{ translate('summary.slide', { page: index + 1 }) }}
          </span>
          <span class="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">
            {{ pageSummaries.get(id) || translate('当前页没有文本内容') }}
          </span>
        </button>
      </div>
    </aside>

    <!-- 中间简报与卡片式大纲主区 -->
    <div class="flex flex-1 min-w-0 min-h-0 flex-col">
      <div
        class="flex h-10 shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-4"
      >
        <div class="flex min-w-0 items-center gap-2 text-xs text-muted-foreground tabular-nums">
          <span class="font-semibold text-foreground">{{ translate('创作简报与大纲') }}</span>
          <span>·</span>
          <span>{{ translate('summary.pages', { count: model.slideOrder.length }) }}</span>
          <span>·</span>
          <span>{{
            !canEditDocument
              ? translate('只读视图')
              : editable
                ? translate('可编辑')
                : translate('生成期间只读')
          }}</span>
        </div>

        <div class="flex shrink-0 items-center gap-1.5">
          <Button
            v-if="canEditDocument"
            variant="outline"
            size="xs"
            :disabled="sendingLocked || !editable"
            @click="emit('changeTemplate', $event.currentTarget as HTMLElement)"
          >
            {{ translate('更换模板') }}
          </Button>
          <Button
            v-if="model.slideOrder.length"
            variant="secondary"
            size="xs"
            @click="emit('openCanvas')"
          >
            <Layers class="size-3.5" aria-hidden="true" />
            <span>{{ translate('进入幻灯片画布') }}</span>
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            :disabled="loading"
            :aria-label="translate('刷新会话')"
            :title="translate('同步最新会话')"
            @click="emit('refresh')"
          >
            <RefreshCw class="size-3.5" aria-hidden="true" />
          </Button>
        </div>
      </div>

      <div class="flex-1 min-h-0 overflow-y-auto overscroll-contain px-6 py-6">
        <div class="mx-auto w-full max-w-3xl space-y-6">
          <BriefOutlinePanel
            :deck-id="deckId"
            :readonly="!editable"
            :revision="snapshot.deck.revision"
            @changed="emit('refresh')"
          />

          <section
            v-if="model.slideOrder.length"
            class="rounded-xl border border-border bg-card p-5 space-y-3"
            :aria-label="translate('页面概览')"
          >
            <header class="flex items-center justify-between gap-2">
              <h3 class="text-sm font-semibold text-foreground">{{ translate('页面概览') }}</h3>
              <span class="text-xs text-muted-foreground tabular-nums">
                {{ translate('summary.pages', { count: model.slideOrder.length }) }}
              </span>
            </header>
            <ol class="divide-y divide-border/70 list-none p-0 m-0">
              <li
                v-for="(id, index) in model.slideOrder"
                :key="id"
                class="flex items-start justify-between gap-4 py-3 first:pt-1 last:pb-1"
              >
                <div class="min-w-0 space-y-1">
                  <strong class="block text-xs font-semibold text-foreground">
                    {{ translate('summary.slide', { page: index + 1 }) }}
                  </strong>
                  <p class="m-0 text-xs text-muted-foreground whitespace-pre-wrap break-words">
                    {{ pageSummaries.get(id) || translate('当前页没有文本内容') }}
                  </p>
                </div>
                <Button variant="ghost" size="xs" class="shrink-0" @click="emit('selectSlide', id)">
                  {{ translate('查看页面') }}
                </Button>
              </li>
            </ol>
          </section>
        </div>
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { Layers, RefreshCw } from '@lucide/vue'
import type { WorkspaceSnapshot } from '@aippt/protocol/types'
import Button from '@/components/ui/Button.vue'
import BriefOutlinePanel from './BriefOutlinePanel.vue'
import { translate } from './messages'
import { pageTexts } from './page-text'

const props = defineProps<{
  deckId: string
  snapshot: WorkspaceSnapshot
  canEditDocument: boolean
  sendingLocked: boolean
  loading: boolean
}>()

const emit = defineEmits<{
  refresh: []
  changeTemplate: [trigger: HTMLElement]
  openCanvas: []
  selectSlide: [slideId: string]
}>()

const model = computed(() => props.snapshot.documentModel)
const editable = computed(() => props.snapshot.writeControl.mode === 'editable')
const pageSummaries = computed(() => pageTexts(model.value))
</script>
