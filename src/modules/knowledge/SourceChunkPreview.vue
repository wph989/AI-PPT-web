<template>
  <section class="chunk-preview" aria-label="解析片段预览" :aria-busy="busy">
    <header>
      <h3 ref="heading" tabindex="-1">第 {{ version.version }} 版 · 解析片段</h3>
      <ElButton @click="emit('close')" native-type="button">关闭片段预览</ElButton>
    </header>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <ElButton v-if="error" :disabled="busy" @click="load()" native-type="button"
      >重新读取片段</ElButton
    >
    <p v-if="busy" role="status">正在读取当前版本的解析片段…</p>
    <p v-if="!busy && !error && !items.length" role="status">此版本暂无可读片段。</p>
    <article v-for="chunk in items" :key="chunk.id">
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
    <LoadMoreButton :disabled="busy || !cursor" @click="load(true)" native-type="button"
      >加载更多解析片段</LoadMoreButton
    >
  </section>
</template>
<script setup lang="ts">
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import { ElButton } from 'element-plus'

import { nextTick, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import type { SourceVersion, SourceChunk, SourceChunkList } from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
const props = defineProps<{
  sourceId: string
  version: SourceVersion
  workspaceId: string | null
}>()
const emit = defineEmits<{ close: [] }>()
const items = ref<SourceChunk[]>([]),
  cursor = ref<string | null>(null),
  busy = ref(false),
  error = ref(''),
  heading = ref<HTMLElement>()
let active = true,
  requestId = 0
async function load(append = false) {
  if (busy.value) return
  const request = ++requestId
  busy.value = true
  error.value = ''
  try {
    const params = new URLSearchParams({ limit: '20' })
    if (append && cursor.value) params.set('cursor', cursor.value)
    const result = await api.request<SourceChunkList>(
      `/source-documents/${props.sourceId}/versions/${props.version.id}/chunks?${params}`,
      {
        schema: 'SourceChunkList',
        ...(props.workspaceId ? { workspaceId: props.workspaceId } : {}),
      }
    )
    if (!active || request !== requestId) return
    if (result.data.items.some((chunk) => chunk.versionId !== props.version.id))
      throw new Error('片段回执与当前版本不一致。')
    items.value = append ? [...items.value, ...result.data.items] : result.data.items
    cursor.value = result.data.nextCursor
  } catch (failure) {
    if (!active || request !== requestId) return
    if (failure instanceof ApiError && [401, 403, 404].includes(failure.status)) {
      items.value = []
      cursor.value = null
    }
    error.value = failure instanceof Error ? failure.message : '片段读取失败'
  } finally {
    if (active && request === requestId) busy.value = false
  }
}
watch(
  () => props.version.id,
  async () => {
    requestId++
    // 旧请求已失效，必须同时释放它的加载锁；其finally不能再改写新请求的状态。
    busy.value = false
    items.value = []
    cursor.value = null
    await load()
    await nextTick()
    heading.value?.focus()
  }
)
onMounted(async () => {
  await load()
  await nextTick()
  heading.value?.focus()
})
onBeforeUnmount(() => {
  active = false
  requestId++
})
</script>
<style scoped>
.chunk-preview {
  margin-top: 24px;
  padding-top: 20px;
  border-top: 1px solid #dbe3f1;
}
header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
article {
  padding: 16px;
  margin: 16px 0;
  border: 1px solid #dbe3f1;
  border-radius: 8px;
  background: #f7f9fc;
}
.chunk-text {
  padding: 12px 16px;
  border-left: 1px solid #cedbf3;
  background: white;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
small {
  overflow-wrap: anywhere;
}
</style>
