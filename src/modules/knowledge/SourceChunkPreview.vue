<template>
  <section
    class="mt-4 space-y-3 border-t border-border pt-4"
    :aria-label="translate('knowledge.detail.chunkPreview')"
    :aria-busy="chunks.busy"
    @keydown.esc.stop="emit('close')"
  >
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-2">
        <h3
          ref="heading"
          tabindex="-1"
          class="text-[14px] font-semibold text-foreground focus:not(:focus-visible):outline-none"
        >
          {{ translate('knowledge.detail.chunkVersion', { version: version.version }) }}
        </h3>
        <Badge v-if="chunks.total !== null" tone="neutral" class="tabular-nums">
          {{ chunks.total }} {{ translate('片段') }}
        </Badge>
      </div>

      <div class="flex items-center gap-2">
        <div
          class="inline-flex items-center rounded-lg border border-border bg-secondary/60 p-0.5"
          role="group"
          :aria-label="translate('分块展示模式')"
        >
          <button
            type="button"
            :aria-pressed="displayMode === 'full'"
            :class="[
              'h-6 cursor-pointer rounded-md px-2 text-[11px] font-medium transition-colors',
              displayMode === 'full'
                ? 'bg-card text-foreground shadow-2xs'
                : 'text-muted-foreground hover:text-foreground',
            ]"
            @click="displayMode = 'full'"
          >
            {{ translate('全文') }}
          </button>
          <button
            type="button"
            :aria-pressed="displayMode === 'compact'"
            :class="[
              'h-6 cursor-pointer rounded-md px-2 text-[11px] font-medium transition-colors',
              displayMode === 'compact'
                ? 'bg-card text-foreground shadow-2xs'
                : 'text-muted-foreground hover:text-foreground',
            ]"
            @click="displayMode = 'compact'"
          >
            {{ translate('摘要') }}
          </button>
        </div>
        <Button variant="ghost" size="sm" @click="emit('close')">
          {{ translate('knowledge.detail.closeChunks') }}
        </Button>
      </div>
    </div>

    <form class="flex items-center gap-2" @submit.prevent="submitSearch">
      <div class="relative min-w-[200px] flex-1">
        <Search
          class="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          v-model="draftQuery"
          size="sm"
          clearable
          maxlength="200"
          class="pl-8"
          :disabled="chunks.busy"
          :aria-label="translate('搜索解析分块')"
          :placeholder="translate('搜索分块正文或章节标题…')"
          @clear="submitSearch"
        />
      </div>
      <Button variant="outline" size="sm" type="submit" :disabled="chunks.busy">
        {{ translate('查询') }}
      </Button>
    </form>

    <Alert v-if="chunks.error" tone="error" class="my-0">
      <div class="flex items-center justify-between gap-2">
        <span>{{ chunks.error }}</span>
        <Button variant="outline" size="sm" :disabled="chunks.busy" @click="chunks.load()">
          {{ translate('knowledge.detail.reloadChunks') }}
        </Button>
      </div>
    </Alert>

    <p v-if="chunks.busy" class="text-[13px] text-muted-foreground" role="status">
      {{ translate('knowledge.detail.loadingChunks') }}
    </p>
    <EmptyState
      v-else-if="!chunks.error && !chunks.items.length"
      :title="
        submittedQuery ? translate('没有匹配的分块内容') : translate('knowledge.detail.noChunks')
      "
      class="py-8"
    />

    <div v-else class="space-y-2.5">
      <article
        v-for="(chunk, idx) in chunks.items"
        :key="chunk.id"
        class="copy-host rounded-xl border border-border bg-card p-3.5 space-y-2 transition-colors hover:border-border-strong"
      >
        <div class="flex items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-1.5 min-w-0">
            <Badge tone="neutral" class="font-mono tabular-nums">
              #{{ chunks.pageIndex * chunks.limit + idx + 1 }}
            </Badge>
            <span class="text-[12px] font-medium text-foreground truncate">
              {{
                chunk.page
                  ? translate('knowledge.detail.documentPage', { page: chunk.page })
                  : translate('knowledge.detail.noPageNumber')
              }}
              ·
              {{ chunk.section || translate('knowledge.detail.noSection') }}
            </span>
            <Badge v-if="chunk.needsReview" tone="warning">
              {{ translate('需人工复核') }}
              <template v-if="chunk.ocrConfidence !== null">
                {{ Math.round(chunk.ocrConfidence * 100) }}%
              </template>
            </Badge>
          </div>
          <div class="flex shrink-0 items-center gap-1.5">
            <span class="font-mono text-[11px] text-muted-foreground tabular-nums">
              {{ chunk.text.length }} {{ translate('字') }}
            </span>
            <CopyButton :text="chunk.text" reveal-on-hover />
          </div>
        </div>

        <p
          :class="[
            'm-0 whitespace-pre-wrap break-words rounded-lg bg-secondary/45 px-3 py-2.5 text-[13px] leading-relaxed text-foreground',
            displayMode === 'compact' ? 'line-clamp-3' : '',
          ]"
        >
          {{ chunk.text }}
        </p>
      </article>
    </div>

    <CursorPager
      v-if="chunks.items.length || chunks.pageIndex > 0"
      id="sourcechunks-page-size"
      :page="chunks.pageIndex + 1"
      :count="chunks.items.length"
      :total="chunks.total"
      :size="chunks.limit"
      :has-next="!!chunks.nextCursor"
      :disabled="chunks.busy"
      @size="resizeChunks"
      @first="chunks.first()"
      @previous="chunks.previous()"
      @next="chunks.next()"
    />
  </section>
</template>

<script setup lang="ts">
import { nextTick, onMounted, reactive, ref, watch } from 'vue'
import { Search } from '@lucide/vue'
import type { SourceChunk, SourceChunkList, SourceVersion } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import CopyButton from '@/components/ui/CopyButton.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import Input from '@/components/ui/Input.vue'
import { api, isAccessDenied } from '../shared/api'
import { useCursorList } from '../shared/cursor-list'
import CursorPager from '../ui/CursorPager.vue'
import { translate } from './messages'

const props = defineProps<{
  sourceId: string
  version: SourceVersion
  workspaceId: string | null
}>()
const emit = defineEmits<{
  close: []
  failed: [failure: unknown]
}>()

const heading = ref<HTMLElement>()
const displayMode = ref<'full' | 'compact'>('full')
const draftQuery = ref('')
const submittedQuery = ref('')

const chunks = reactive(
  useCursorList<SourceChunk>({
    canRead: () => true,
    get failureText() {
      return translate('knowledge.detail.chunksReadFailed')
    },
    async read(cursor, limit) {
      const versionId = props.version.id
      const params = new URLSearchParams({ limit: String(limit) })
      if (submittedQuery.value) params.set('query', submittedQuery.value)
      if (cursor) params.set('cursor', cursor)
      try {
        const { data } = await api.request<SourceChunkList>(
          `/source-documents/${props.sourceId}/versions/${versionId}/chunks?${params}`,
          {
            schema: 'SourceChunkList',
            ...(props.workspaceId ? { workspaceId: props.workspaceId } : {}),
          }
        )
        if (data.items.some((chunk) => chunk.versionId !== versionId))
          throw new Error(translate('knowledge.detail.chunkReceiptMismatch'))
        return data
      } catch (failure) {
        if (isAccessDenied(failure)) {
          chunks.items = []
          chunks.nextCursor = null
        }
        emit('failed', failure)
        throw failure
      }
    },
  })
)

function submitSearch() {
  submittedQuery.value = draftQuery.value.trim()
  chunks.resetPage()
}

function resizeChunks(value: number) {
  chunks.limit = value
  chunks.resetPage()
}

async function show() {
  await chunks.load()
  await nextTick()
  heading.value?.focus()
}

watch(
  () => props.version.id,
  () => {
    draftQuery.value = ''
    submittedQuery.value = ''
    chunks.restart()
  }
)

onMounted(show)
</script>
