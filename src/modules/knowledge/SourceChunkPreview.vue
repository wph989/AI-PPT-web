<template>
  <section
    class="mt-6 space-y-4 border-t border-border pt-5"
    :aria-label="translate('knowledge.detail.chunkPreview')"
    :aria-busy="chunks.busy"
    @keydown.esc.stop="emit('close')"
  >
    <header class="flex items-center justify-between gap-4">
      <h3
        ref="heading"
        tabindex="-1"
        class="text-base font-semibold text-foreground focus:not(:focus-visible):outline-none focus-visible:outline-2 focus-visible:outline-ring focus-visible:rounded-sm"
      >
        {{ translate('knowledge.detail.chunkVersion', { version: version.version }) }}
      </h3>
      <Button variant="outline" size="sm" @click="emit('close')">{{
        translate('knowledge.detail.closeChunks')
      }}</Button>
    </header>
    <Alert v-if="chunks.error" tone="error">{{ chunks.error }}</Alert>
    <Button
      v-if="chunks.error"
      variant="outline"
      size="sm"
      :disabled="chunks.busy"
      @click="chunks.reload()"
    >
      {{ translate('knowledge.detail.reloadChunks') }}
    </Button>
    <p v-if="chunks.busy" class="text-sm text-muted-foreground" role="status">
      {{ translate('knowledge.detail.loadingChunks') }}
    </p>
    <p
      v-if="!chunks.busy && !chunks.error && !chunks.items.length"
      class="text-sm text-muted-foreground"
      role="status"
    >
      {{ translate('knowledge.detail.noChunks') }}
    </p>
    <article
      v-for="chunk in chunks.items"
      :key="chunk.id"
      class="copy-host space-y-2 rounded-xl border border-border bg-background/70 p-4"
    >
      <h4 class="flex items-center justify-between gap-2 text-sm font-semibold text-foreground">
        <span>
          {{
            chunk.page
              ? translate('knowledge.detail.documentPage', { page: chunk.page })
              : translate('knowledge.detail.noPageNumber')
          }}
          ·
          {{ chunk.section || translate('knowledge.detail.noSection') }}
        </span>
        <CopyButton :text="chunk.text" reveal-on-hover />
      </h4>
      <Alert v-if="chunk.needsReview" tone="warning">
        {{ translate('knowledge.detail.reviewRequired')
        }}{{
          chunk.ocrConfidence !== null
            ? translate('knowledge.detail.ocrConfidence', {
                percent: Math.round(chunk.ocrConfidence * 100),
              })
            : ''
        }}
      </Alert>
      <p
        class="whitespace-pre-wrap break-words rounded-lg border border-border bg-card px-4 py-3 text-sm leading-relaxed text-foreground"
      >
        {{ chunk.text }}
      </p>
      <small class="flex flex-wrap items-center gap-1.5 break-words text-xs text-muted-foreground">
        <span>
          {{ translate('knowledge.detail.version') }} {{ chunk.versionId }}
          {{ translate('· 片段') }}
          {{ chunk.id }}
        </span>
        <CopyButton :text="chunk.id" reveal-on-hover />
      </small>
    </article>
    <LoadMoreButton :disabled="chunks.busy || !chunks.nextCursor" @click="chunks.more()">
      {{ translate('knowledge.detail.moreChunks') }}
    </LoadMoreButton>
  </section>
</template>
<script setup lang="ts">
import { translate } from './messages'

import { nextTick, onMounted, reactive, ref, watch } from 'vue'
import type { SourceVersion, SourceChunk, SourceChunkList } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import CopyButton from '@/components/ui/CopyButton.vue'
import { api, isAccessDenied } from '../shared/api'
import { useAppendList } from '../shared/cursor-list'
import LoadMoreButton from '../ui/LoadMoreButton.vue'

// 一个确切原件版本的解析片段。片段属于确切版本：换版本时已读内容和在途读取一并作废。
const props = defineProps<{
  sourceId: string
  version: SourceVersion
  workspaceId: string | null
}>()
const emit = defineEmits<{
  close: []
  /** 片段读取失败；访问被收回时由资料工作区收起整份资料。 */
  failed: [failure: unknown]
}>()
const heading = ref<HTMLElement>()
const chunks = reactive(
  useAppendList<SourceChunk>({
    canRead: () => true,
    key: (chunk) => chunk.id,
    get failureText() {
      return translate('knowledge.detail.chunksReadFailed')
    },
    async read(cursor) {
      const versionId = props.version.id
      const params = new URLSearchParams({ limit: '20' })
      if (cursor) params.set('cursor', cursor)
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
    },
    onFailure(failure) {
      // 访问被收回后不继续显示已读到的片段。
      if (isAccessDenied(failure)) {
        chunks.items = []
        chunks.nextCursor = null
      }
      emit('failed', failure)
    },
  })
)
async function show() {
  await chunks.reload()
  await nextTick()
  heading.value?.focus()
}
watch(
  () => props.version.id,
  () => {
    chunks.clear()
    void show()
  }
)
onMounted(show)
</script>
