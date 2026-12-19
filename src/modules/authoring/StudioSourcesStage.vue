<template>
  <section
    class="studio-sources-stage flex flex-1 min-w-0 min-h-0 overflow-hidden bg-[var(--editor-stage)]"
    :aria-label="translate('资料与引用')"
  >
    <!-- 左侧 192px 逐页引用覆盖导航 -->
    <aside
      class="flex w-[192px] shrink-0 flex-col min-h-0 border-r border-border bg-[var(--surface-panel)]"
      :aria-label="translate('sources.coverage')"
    >
      <div class="flex h-10 shrink-0 items-center justify-between border-b border-border px-3">
        <span class="text-xs font-semibold text-foreground">{{
          translate('sources.coverage')
        }}</span>
        <span class="text-[11px] text-muted-foreground tabular-nums">
          {{ coverage.length }}
        </span>
      </div>

      <div class="flex-1 min-h-0 overflow-y-auto p-2 space-y-1">
        <p v-if="!coverage.length" class="px-2 py-4 text-xs text-muted-foreground">
          {{ translate('正文尚无页面。') }}
        </p>
        <button
          v-for="page in coverage"
          :key="page.id"
          type="button"
          class="flex w-full items-center justify-between gap-2 rounded-lg border border-border/80 bg-card px-2.5 py-2 text-left transition-colors hover:border-[var(--status-brand-border)] hover:bg-secondary/60 cursor-pointer"
          @click="emit('selectSlide', page.id)"
        >
          <span class="text-xs font-medium text-foreground tabular-nums">
            {{ translate('summary.slide', { page: page.number }) }}
          </span>
          <Badge :tone="page.count ? 'brand' : 'neutral'" effect="soft">
            {{
              page.count
                ? translate('sources.count', { count: page.count })
                : translate('sources.none')
            }}
          </Badge>
        </button>
      </div>
    </aside>

    <!-- 中间知识库范围、配图替换与引用核验工作区 -->
    <div class="flex flex-1 min-w-0 min-h-0 flex-col">
      <div
        class="flex h-10 shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-4"
      >
        <div class="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
          <span class="font-semibold text-foreground">{{ translate('资料与引用') }}</span>
          <span>·</span>
          <span class="truncate">{{ translate('sources.coverageHint') }}</span>
        </div>

        <div class="flex shrink-0 items-center gap-1.5">
          <Button variant="secondary" size="xs" @click="emit('openCanvas')">
            <Layers class="size-3.5" aria-hidden="true" />
            <span>{{ translate('返回画布') }}</span>
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            :disabled="loading"
            :aria-label="translate('刷新资料')"
            :title="translate('同步最新资料')"
            @click="emit('refresh')"
          >
            <RefreshCw class="size-3.5" aria-hidden="true" />
          </Button>
        </div>
      </div>

      <div class="flex-1 min-h-0 overflow-y-auto overscroll-contain px-6 py-6">
        <div class="mx-auto w-full max-w-3xl space-y-6">
          <div class="rounded-xl border border-border bg-card p-5 [&>.mt-6]:mt-0">
            <SourcePolicyPanel
              v-if="!knowledgePickerOpen"
              :deck-id="deckId"
              :image-target="imageTarget"
              @changed="emit('refresh')"
            />
          </div>

          <div class="rounded-xl border border-border bg-card p-5 [&>.citation-panel]:my-0">
            <CitationPanel
              v-if="shown"
              :deck-id="deckId"
              :revision="snapshot.deck.revision"
              :workspace-id="taskWorkspaceId ?? undefined"
            />
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
<script setup lang="ts">
import { computed, defineAsyncComponent } from 'vue'
import { Layers, RefreshCw } from '@lucide/vue'
import type { WorkspaceSnapshot } from '@aippt/protocol/types'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import { translate } from './messages'
import { pageSourceCoverage } from './page-sources'

const SourcePolicyPanel = defineAsyncComponent(() => import('../knowledge/SourcePolicyPanel.vue'))
const CitationPanel = defineAsyncComponent(() => import('../knowledge/CitationPanel.vue'))

const props = defineProps<{
  deckId: string
  snapshot: WorkspaceSnapshot
  shown: boolean
  taskWorkspaceId: string | null | undefined
  loading: boolean
  knowledgePickerOpen: boolean
  imageTarget?: { slideId: string; elementId: string; altText: string }
}>()

const emit = defineEmits<{
  refresh: []
  openCanvas: []
  selectSlide: [slideId: string]
}>()

const coverage = computed(() => pageSourceCoverage(props.snapshot.documentModel))
</script>
