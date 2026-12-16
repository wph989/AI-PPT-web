<template>
  <!-- 单实例挂载简报、大纲与资料面板；在工作室模式（折叠抽屉 / 资料页签）与展开模式之间仅通过 Teleport 移动节点，保留草稿与读取/错误状态。 -->
  <div
    :role="!editorOpen ? 'complementary' : undefined"
    :aria-label="!editorOpen ? translate('当前文稿') : undefined"
    :class="
      !editorOpen
        ? 'document-summary flex flex-col min-h-0 overflow-y-auto overscroll-contain border-t lg:border-t-0 lg:border-l border-border bg-secondary px-6 py-5 space-y-4 text-foreground'
        : undefined
    "
  >
    <div v-if="!editorOpen" class="flex items-center justify-between gap-2">
      <div>
        <h2 class="text-[17px] font-semibold tracking-[-0.01em] text-foreground">
          {{ translate('当前文稿') }}
        </h2>
        <p class="mt-0.5 text-[13px] text-muted-foreground tabular-nums">
          {{ translate('summary.pages', { count: model.slideOrder.length }) }} ·
          {{ editable ? translate('可编辑') : translate('生成期间只读') }}
        </p>
      </div>
      <div class="flex items-center gap-1.5">
        <Button
          v-if="canEditDocument"
          variant="outline"
          size="sm"
          :disabled="sendingLocked || !editable"
          @click="emit('changeTemplate', $event.currentTarget as HTMLElement)"
        >
          {{ translate('更换模板') }}
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          :disabled="loading"
          :aria-label="translate('刷新会话')"
          :title="translate('同步最新会话')"
          @click="emit('refresh')"
        >
          <AppIcon name="refresh" />
        </Button>
      </div>
    </div>

    <Tabs
      v-if="!editorOpen"
      v-model="activeTab"
      variant="pill"
      :aria-label="translate('文稿资料定位')"
      :items="[
        { value: 'brief', label: translate('简报与大纲') },
        { value: 'sources', label: translate('资料来源') },
        { value: 'pages', label: translate('页面概览') },
      ]"
    />

    <Teleport :to="editorOpen ? '#studio-brief-host' : null" :disabled="!editorOpen" defer>
      <div :class="editorOpen ? 'shrink-0 border-b border-border bg-secondary' : 'space-y-4'">
        <PageDraftPanel
          v-if="
            task?.capability === 'agent.execute' &&
            taskWorkspaceId !== undefined &&
            (task.progress.pageProgress || task.waitReason === 'frontend_conversion')
          "
          :key="task.id"
          :deck-id="deckId"
          :task="task"
          :workspace-id="taskWorkspaceId ?? undefined"
        />

        <div v-if="editorOpen" class="flex items-center justify-between gap-2 px-3 py-1.5">
          <button
            type="button"
            class="flex flex-1 min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 rounded-md px-1.5 py-1 text-left text-control font-medium text-foreground hover:bg-card transition-colors cursor-pointer"
            :aria-expanded="briefExpanded"
            aria-controls="studio-brief-drawer"
            @click="briefExpanded = !briefExpanded"
          >
            <ChevronDown
              v-if="briefExpanded"
              class="size-3.5 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <ChevronRight
              v-else
              class="size-3.5 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <span class="truncate">{{ translate('创作简报与大纲') }}</span>
            <small class="shrink-0 text-supporting font-normal text-muted-foreground tabular-nums">
              {{ translate('summary.pages', { count: model.slideOrder.length }) }} ·
              {{ editable ? translate('可编辑') : translate('生成只读') }}
            </small>
          </button>

          <div class="flex shrink-0 items-center gap-1">
            <Button
              v-if="canEditDocument"
              variant="link"
              size="sm"
              class="h-8"
              :disabled="sendingLocked || !editable"
              @click="emit('changeTemplate', $event.currentTarget as HTMLElement)"
            >
              {{ translate('更换模板') }}
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              :disabled="loading"
              :aria-label="translate('刷新会话')"
              :title="translate('同步最新会话')"
              @click="emit('refresh')"
            >
              <AppIcon name="refresh" />
            </Button>
          </div>
        </div>

        <div
          v-show="editorOpen ? briefExpanded : activeTab === 'brief'"
          :id="editorOpen ? 'studio-brief-drawer' : undefined"
          :class="
            editorOpen
              ? 'max-h-[45vh] overflow-y-auto border-t border-border/70 bg-card px-3.5 py-3'
              : 'pt-1'
          "
        >
          <BriefOutlinePanel
            :deck-id="deckId"
            :readonly="!editable"
            :revision="snapshot.deck.revision"
            @changed="emit('refresh')"
          />
        </div>
      </div>
    </Teleport>

    <div v-if="!editorOpen" v-show="activeTab === 'pages'" class="pt-1 space-y-2">
      <ol class="divide-y divide-border/70">
        <li v-for="(id, index) in model.slideOrder" :key="id" class="py-3 space-y-1">
          <strong class="text-xs font-semibold text-foreground">{{
            translate('summary.slide', { page: index + 1 })
          }}</strong>
          <p class="text-xs text-muted-foreground whitespace-pre-wrap break-words">
            {{ pageSummaries.get(id) || translate('当前页没有文本内容') }}
          </p>
        </li>
      </ol>
      <p v-if="!model.slideOrder.length" class="text-sm text-muted-foreground">
        {{ translate('正文尚无页面。') }}
      </p>
    </div>

    <div
      v-show="editorOpen || activeTab === 'sources'"
      :class="editorOpen ? 'studio-sources-flat flex flex-col gap-3' : 'pt-1 space-y-4'"
    >
      <div v-if="editorOpen" class="flex items-center justify-between gap-2">
        <h2 class="text-sm font-semibold text-foreground">{{ translate('资料与引用') }}</h2>
        <Button
          variant="ghost"
          size="icon-sm"
          :disabled="loading"
          :aria-label="translate('刷新资料')"
          :title="translate('同步最新资料')"
          @click="emit('refresh')"
        >
          <AppIcon name="refresh" />
        </Button>
      </div>
      <SourcePolicyPanel
        v-if="!knowledgePickerOpen"
        :deck-id="deckId"
        :image-target="imageTarget"
        @changed="emit('refresh')"
      />
      <section
        v-if="coverage.length"
        class="space-y-2 rounded-lg border border-border bg-card p-3"
        :aria-label="translate('sources.coverage')"
      >
        <h3 class="text-control font-semibold">{{ translate('sources.coverage') }}</h3>
        <p class="text-supporting text-muted-foreground">{{ translate('sources.coverageHint') }}</p>
        <ul class="max-h-48 overflow-y-auto space-y-1 text-supporting">
          <li v-for="page in coverage" :key="page.id" class="flex justify-between gap-3">
            <span>{{ translate('summary.slide', { page: page.number }) }}</span>
            <span>{{
              page.count
                ? translate('sources.count', { count: page.count })
                : translate('sources.none')
            }}</span>
          </li>
        </ul>
      </section>
      <CitationPanel
        v-if="sourcesShown"
        :deck-id="deckId"
        :revision="snapshot.deck.revision"
        :workspace-id="taskWorkspaceId ?? undefined"
      />
    </div>
  </div>
</template>
<script setup lang="ts">
import { translate } from './messages'

import { computed, defineAsyncComponent, ref } from 'vue'
import { ChevronDown, ChevronRight } from '@lucide/vue'
import type { Task, WorkspaceSnapshot } from '@aippt/protocol/types'
import Button from '@/components/ui/Button.vue'
import Tabs from '@/components/ui/Tabs.vue'
import AppIcon from '../ui/AppIcon.vue'
import BriefOutlinePanel from './BriefOutlinePanel.vue'
import { pageTexts } from './page-text'
import { pageSourceCoverage } from './page-sources'

const PageDraftPanel = defineAsyncComponent(() => import('./PageDraftPanel.vue'))
const SourcePolicyPanel = defineAsyncComponent(() => import('../knowledge/SourcePolicyPanel.vue'))
const CitationPanel = defineAsyncComponent(() => import('../knowledge/CitationPanel.vue'))

const props = defineProps<{
  deckId: string
  snapshot: WorkspaceSnapshot
  tab: string
  editorOpen: boolean
  sourcesShown: boolean
  task: Task | null
  taskWorkspaceId: string | null | undefined
  canEditDocument: boolean
  sendingLocked: boolean
  loading: boolean
  knowledgePickerOpen: boolean
  imageTarget?: { slideId: string; elementId: string; altText: string }
}>()
const emit = defineEmits<{
  'update:tab': [string]
  refresh: []
  changeTemplate: [trigger: HTMLElement]
}>()

const activeTab = computed({
  get: () => props.tab,
  set: (value: string) => emit('update:tab', value),
})
const model = computed(() => props.snapshot.documentModel)
const editable = computed(() => props.snapshot.writeControl.mode === 'editable')
const pageSummaries = computed(() => pageTexts(model.value))
const coverage = computed(() => pageSourceCoverage(model.value))

// 初稿尚无页面时默认展开简报与大纲方便快速调整，有页数时折叠为精简单行入口。
const briefExpanded = ref(props.snapshot.documentModel.slideOrder.length === 0)
</script>
