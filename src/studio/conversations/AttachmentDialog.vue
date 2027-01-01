<template>
  <Dialog :title="isEn ? 'Attach a file' : '添加附件'" show-close @dismiss="emit('close')">
    <div class="space-y-4 text-sm">
      <div v-if="!workspaceId">
        <button
          type="button"
          :disabled="!!busy"
          class="flex w-full cursor-pointer items-center gap-3 rounded-xl border border-dashed border-border p-4 text-left hover:bg-secondary/70 disabled:cursor-wait"
          @click="picker?.click()"
          @dragover.prevent
          @drop.prevent="upload($event.dataTransfer?.files)"
        >
          <Upload class="size-5 shrink-0" aria-hidden="true" />
          <span
            ><strong class="block font-medium">{{
              isEn ? 'Choose or drop a file' : '选择或拖入本地文件'
            }}</strong>
            <span class="mt-0.5 block text-xs text-muted-foreground">{{
              isEn
                ? 'Private · TXT, MD, CSV, PDF, DOCX, PPTX, PNG, JPEG or WebP · 16 MB each, up to 4 images'
                : '仅自己可见 · TXT、MD、CSV、PDF、DOCX、PPTX、PNG、JPEG、WebP，每个最多 16 MB，图片最多 4 张'
            }}</span></span
          >
        </button>
        <input
          ref="picker"
          type="file"
          accept=".txt,.md,.csv,.pdf,.docx,.pptx,.png,.jpg,.jpeg,.webp"
          class="hidden"
          multiple
          @change="upload(picker?.files)"
        />
      </div>
      <p v-else class="text-xs leading-5 text-muted-foreground">
        {{
          isEn
            ? 'Choose a file already shared in this workspace.'
            : '当前位于团队空间，可选择已共享的资料。个人文件请在个人空间上传。'
        }}
      </p>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h3 class="font-semibold">{{ isEn ? 'From knowledge base' : '从知识库选择' }}</h3>
        <Button v-if="selected" variant="ghost" size="sm" :disabled="!!busy" @click="open()"
          ><ArrowLeft class="size-4" />{{ isEn ? 'All libraries' : '全部知识库' }}</Button
        >
      </div>
      <label
        class="flex items-center gap-2 rounded-lg border border-border px-3 py-2 focus-within:border-ring"
      >
        <Search class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <input
          v-model="query"
          :maxlength="100"
          :placeholder="
            selected
              ? isEn
                ? 'Find a document'
                : '搜索资料'
              : isEn
                ? 'Find a library'
                : '搜索知识库'
          "
          :aria-label="isEn ? 'Search' : '搜索资料或知识库'"
          class="min-w-0 flex-1 bg-transparent outline-none"
        />
      </label>
      <div v-if="selected" class="truncate text-xs text-muted-foreground">{{ selected.name }}</div>
      <p v-if="error" role="alert" class="text-[13px] text-destructive">{{ error }}</p>
      <p v-if="busy" role="status" class="flex items-center gap-2 text-[13px]">
        <LoaderCircle class="size-4 motion-safe:animate-spin" />{{ busy }}
      </p>
      <div class="max-h-72 overflow-y-auto">
        <p v-if="loading" role="status" class="py-5 text-center text-muted-foreground">
          {{ isEn ? 'Loading…' : '正在读取…' }}
        </p>
        <template v-else>
          <button
            v-for="item in entries"
            :key="item.id"
            type="button"
            :disabled="!!busy || unavailable(item)"
            class="flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-lg px-2 text-left text-[13px] hover:bg-secondary disabled:cursor-default disabled:text-muted-foreground"
            @click="'title' in item ? choose(item) : open(item)"
          >
            <FileText v-if="'title' in item" class="size-4 shrink-0" aria-hidden="true" /><BookOpen
              v-else
              class="size-4 shrink-0"
              aria-hidden="true"
            />
            <span class="min-w-0 flex-1 truncate">{{
              'title' in item ? item.title : item.name
            }}</span>
            <span v-if="unavailable(item)" class="text-xs">{{
              isEn ? 'Unavailable' : '暂不可用'
            }}</span>
            <ChevronRight v-else-if="'name' in item" class="size-4 shrink-0" aria-hidden="true" />
            <Plus v-else class="size-4 shrink-0" aria-hidden="true" />
          </button>
          <p v-if="!entries.length && !error" class="py-6 text-center text-muted-foreground">
            {{ isEn ? 'No documents found' : '没有找到可选资料' }}
          </p>
          <Button
            v-if="nextCursor"
            class="w-full"
            size="sm"
            variant="ghost"
            @click="load(nextCursor)"
            >{{ isEn ? 'Load more' : '加载更多' }}</Button
          >
        </template>
      </div>
    </div>
  </Dialog>
</template>
<script setup lang="ts">
import { ref, onBeforeUnmount, watch } from 'vue'
import {
  Upload,
  Plus,
  FileText,
  BookOpen,
  ChevronRight,
  ArrowLeft,
  LoaderCircle,
  Search,
} from '@lucide/vue'
import type {
  KnowledgeBase,
  KnowledgeList,
  SourceList,
  SourceDocument,
} from '@aippt/protocol/types'
import Dialog from '@/components/ui/Dialog.vue'
import Button from '@/components/ui/Button.vue'
import { api } from '@/modules/shared/api'
import { attachDocument, uploadAttachment, isImageName } from '@/modules/conversations/files'
import type { ChatFile } from '@/modules/conversations/options'
const props = defineProps<{ workspaceId?: string; isEn: boolean; files: ChatFile[] }>()
const emit = defineEmits<{ add: [files: ChatFile[]]; close: [] }>()
const picker = ref<HTMLInputElement>()
const busy = ref('')
const loading = ref(false)
const error = ref('')
const selected = ref<KnowledgeBase>()
const query = ref('')
const entries = ref<(KnowledgeBase | SourceDocument)[]>([])
const nextCursor = ref<string | null>()
let request = 0
let disposed = false
let timer: number | undefined
function check() {
  if (disposed) throw new Error('已取消选择。')
}
function unavailable(item: KnowledgeBase | SourceDocument) {
  return (
    'title' in item &&
    (!item.currentVersionId || item.status !== 'available' || item.enabled === false)
  )
}
function open(kb?: KnowledgeBase) {
  selected.value = kb
  query.value = ''
  void load()
}
async function load(cursor?: string) {
  const id = ++request
  loading.value = true
  error.value = ''
  const params = new URLSearchParams({ limit: '30' })
  if (cursor) params.set('cursor', cursor)
  if (query.value.trim()) params.set('query', query.value.trim())
  try {
    const kb = selected.value
    const page = (
      await api.request<KnowledgeList | SourceList>(
        (kb ? `/knowledge-bases/${kb.id}/documents` : '/knowledge-bases') + '?' + params,
        {
          schema: kb ? 'SourceList' : 'KnowledgeList',
          workspaceId: props.workspaceId,
        }
      )
    ).data
    if (disposed || id !== request) return
    entries.value = cursor ? [...entries.value, ...page.items] : page.items
    nextCursor.value = page.nextCursor
  } catch (e) {
    if (id === request) error.value = e instanceof Error ? e.message : '读取失败。'
  } finally {
    if (id === request) loading.value = false
  }
}
async function collect(read: () => Promise<ChatFile[]>) {
  if (busy.value) return
  busy.value = props.isEn ? 'Preparing attachment…' : '正在准备附件…'
  error.value = ''
  try {
    const files = await read()
    check()
    if (files.some((item) => props.files.some((f) => f.assetId === item.assetId)))
      throw new Error('已添加该附件。')
    emit('add', files)
    emit('close')
  } catch (e) {
    if (!disposed) error.value = e instanceof Error ? e.message : '添加失败。'
  } finally {
    busy.value = ''
  }
}
function choose(doc: SourceDocument) {
  void collect(async () => [await attachDocument(doc, props.workspaceId)])
}
function upload(list?: FileList | File[] | null) {
  const chosen = Array.from(list ?? [])
  if (picker.value) picker.value.value = ''
  if (!chosen.length || props.workspaceId) return
  void collect(async () => {
    if (
      chosen.filter((item) => isImageName(item.name)).length +
        props.files.filter((item) => isImageName(item.filename)).length >
      4
    )
      throw new Error(
        props.isEn ? 'Attach up to 4 images per message.' : '一条消息最多添加 4 张图片。'
      )
    if (chosen.length + props.files.length > 20) throw new Error('单条消息最多添加 20 个附件。')
    const result = []
    for (const [index, file] of chosen.entries()) {
      busy.value =
        (props.isEn ? 'Uploading ' : '正在上传 ') +
        (index + 1) +
        '/' +
        chosen.length +
        ' · ' +
        file.name
      result.push(await uploadAttachment(file, check))
    }
    return result
  })
}
watch(query, () => {
  window.clearTimeout(timer)
  timer = window.setTimeout(() => void load(), 240)
})
onBeforeUnmount(() => {
  disposed = true
  window.clearTimeout(timer)
})
defineExpose({ upload })
void load()
</script>
