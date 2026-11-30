<template>
  <section class="chunk-preview" aria-label="解析片段预览" :aria-busy="chunks.busy">
    <header>
      <h3 ref="heading" tabindex="-1">第 {{ version.version }} 版 · 解析片段</h3>
      <ElButton @click="emit('close')" native-type="button">关闭片段预览</ElButton>
    </header>
    <p v-if="chunks.error" class="error" role="alert">{{ chunks.error }}</p>
    <ElButton
      v-if="chunks.error"
      :disabled="chunks.busy"
      @click="chunks.reload()"
      native-type="button"
    >
      重新读取片段
    </ElButton>
    <p v-if="chunks.busy" role="status">正在读取当前版本的解析片段…</p>
    <p v-if="!chunks.busy && !chunks.error && !chunks.items.length" role="status">
      此版本暂无可读片段。
    </p>
    <article v-for="chunk in chunks.items" :key="chunk.id">
      <h4>{{ chunk.page ? `第 ${chunk.page} 页` : '无页码' }} · {{ chunk.section || '无章节' }}</h4>
      <p v-if="chunk.needsReview" class="design-notice">
        需要复核{{
          chunk.ocrConfidence !== null
            ? ` · OCR置信度 ${Math.round(chunk.ocrConfidence * 100)}%`
            : ''
        }}
      </p>
      <p class="chunk-text">{{ chunk.text }}</p>
      <small>版本 {{ chunk.versionId }} · 片段 {{ chunk.id }}</small>
    </article>
    <LoadMoreButton :disabled="chunks.busy || !chunks.nextCursor" @click="chunks.more()">
      加载更多解析片段
    </LoadMoreButton>
  </section>
</template>
<script setup lang="ts">
import { nextTick, onMounted, reactive, ref, watch } from 'vue'
import { ElButton } from 'element-plus'
import type { SourceVersion, SourceChunk, SourceChunkList } from '@aippt/protocol/types'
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
    failureText: '片段读取失败',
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
        throw new Error('片段回执与当前版本不一致。')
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
<style scoped>
.chunk-preview {
  margin-top: 24px;
  padding-top: 20px;
  border-top: 1px solid var(--ui-border);
}
header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
article {
  padding: 16px;
  margin: 16px 0;
  border: 1px solid var(--ui-border);
  border-radius: 8px;
  background: var(--ui-surface);
}
.chunk-text {
  padding: 12px 16px;
  border-left: 1px solid var(--ui-border);
  background: white;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
small {
  overflow-wrap: anywhere;
}
</style>
